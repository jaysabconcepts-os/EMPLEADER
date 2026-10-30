-- Community platform upgrade. Apply ONCE after 010; do not rerun old migrations.
-- Additive compatibility: workspace IDs remain internal to preserve all records.
-- No records are deleted and no external delivery is enabled.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
set local idle_in_transaction_session_timeout='60s';
alter table public.members add column archived_at timestamptz;
alter table public.groups add column archived_at timestamptz;
alter table public.em_member_access alter column view_activities set default true;
create index em_active_members_community on public.members(community_id,id) where archived_at is null;
create index em_active_groups_community on public.groups(community_id,id) where archived_at is null;
create table public.em_profiles (
 user_id uuid primary key references auth.users(id), display_name text not null default '', updated_at timestamptz not null default now()
);
create table public.em_community_memberships (
 community_id uuid not null references public.communities(id), user_id uuid not null references auth.users(id),
 role text not null check(role in ('owner','administrator')), created_at timestamptz not null default now(), primary key(community_id,user_id)
);
create index em_memberships_user on public.em_community_memberships(user_id,community_id);
-- Preserve actual community ownership, account administrators and assigned leaders.
insert into public.em_community_memberships(community_id,user_id,role) select id,owner_id,'owner' from public.communities;
insert into public.em_community_memberships(community_id,user_id,role)
 select c.id,w.created_by,'administrator' from public.communities c join public.workspaces w on w.id=c.workspace_id on conflict do nothing;
insert into public.em_community_memberships(community_id,user_id,role)
 select c.id,m.user_id,'administrator' from public.communities c join public.workspace_members m on m.workspace_id=c.workspace_id where m.role in ('owner','admin') on conflict do nothing;
insert into public.em_community_memberships(community_id,user_id,role)
 select community_id,user_id,'administrator' from public.community_access where role='leader' on conflict do nothing;
create table public.em_administrator_invitations (
 id uuid primary key default gen_random_uuid(), community_id uuid not null references public.communities(id), email text not null,
 token_hash text not null unique, status text not null default 'pending' check(status in ('pending','accepted','cancelled')),
 expires_at timestamptz not null default now()+interval '48 hours', created_by uuid not null references auth.users(id), accepted_by uuid references auth.users(id), created_at timestamptz not null default now()
);
create unique index em_admin_pending_email on public.em_administrator_invitations(community_id,email) where status='pending';
create index em_admin_invites_community on public.em_administrator_invitations(community_id);
create function em_private.community_role(c uuid) returns text language sql stable security definer set search_path='' as $$
 select role from public.em_community_memberships where community_id=c and user_id=auth.uid()
$$;
create function em_private.manage_community(c uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(em_private.community_role(c) in ('owner','administrator'),false)
$$;
create or replace function em_private.manager(w uuid,c uuid) returns boolean language sql stable security definer set search_path='' as $$
 select em_private.manage_community(c) and exists(select 1 from public.communities where id=c and workspace_id=w)
$$;
-- Legacy workspace administrators are now represented by scoped memberships.
-- Remove their old account-wide helper authority so revocation cannot be bypassed
-- through a legacy policy or RPC. Account owners retain existing ownership.
create or replace function public.em_is_workspace_admin(p_workspace_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.em_is_workspace_owner(p_workspace_id) or (
 exists(select 1 from public.communities c where c.workspace_id=p_workspace_id and em_private.manage_community(c.id))
 and not exists(select 1 from public.communities c where c.workspace_id=p_workspace_id and not em_private.manage_community(c.id)))
$$;
-- Legacy authorization helpers still support historical clients; new community
-- administrators receive scoped policies rather than account-wide memberships.
do $$ declare t text; expr text; begin
 foreach t in array array['communities','members','groups','group_members','leadership_appointments','activity_logs'] loop
 expr:=case t when 'communities' then 'em_private.manage_community(id)'
 when 'group_members' then 'exists(select 1 from public.groups g where g.id=group_id and g.workspace_id=group_members.workspace_id and em_private.manage_community(g.community_id))'
 when 'leadership_appointments' then 'exists(select 1 from public.members m where m.id=member_id and m.workspace_id=leadership_appointments.workspace_id and em_private.manage_community(m.community_id))'
 else 'em_private.manage_community(community_id)' end;
 execute format('create policy em_platform_read on public.%I for select to authenticated using (%s)',t,expr);
 if t in ('members','groups','group_members') then
 execute format('create policy em_platform_write on public.%I for all to authenticated using (%s) with check (%s)',t,expr,expr);
 end if;
 end loop;
end $$;
-- Members must belong to the same community as their group. Both IDs already
-- have workspace foreign keys; this trigger adds the missing community rule.
create function em_private.validate_group_member() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.groups g join public.members m on m.id=new.member_id where g.id=new.group_id and g.workspace_id=new.workspace_id and m.workspace_id=new.workspace_id and g.community_id=m.community_id and g.archived_at is null and m.archived_at is null) then raise exception 'Member and group must belong to the same community'; end if;
 return new;
end $$;
create trigger em_platform_group_scope before insert or update on public.group_members for each row execute function em_private.validate_group_member();
-- IDs carrying history are never silently rehomed into a different community.
create function em_private.preserve_record_scope() returns trigger language plpgsql set search_path='' as $$
begin
 if (old.workspace_id,old.community_id) is distinct from (new.workspace_id,new.community_id) then
 raise exception 'Community relationships cannot be reassigned. Archive the record and create a new one in the intended community.';
 end if;
 return new;
end $$;
create trigger em_platform_member_scope before update of workspace_id,community_id on public.members for each row execute function em_private.preserve_record_scope();
create trigger em_platform_group_scope_fixed before update of workspace_id,community_id on public.groups for each row execute function em_private.preserve_record_scope();
-- The existing group-leader sync trigger expects this role even for ordinary
-- memberships. Seed only missing definitions, never replace custom roles.
insert into public.leadership_roles(workspace_id,name,scope,level,permissions,is_system)
 select w.id,'Group Leader','group',4,'{}'::text[],true from public.workspaces w
 where not exists(select 1 from public.leadership_roles r where r.workspace_id=w.id and lower(r.name)='group leader' and r.scope='group');
create policy em_platform_roles_read on public.leadership_roles for select to authenticated using (exists(select 1 from public.communities c where c.workspace_id=leadership_roles.workspace_id and em_private.manage_community(c.id)));

create function public.em_account_context() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('version',2,'profile',jsonb_build_object('email',u.email,'name',coalesce(nullif(p.display_name,''),nullif(u.raw_user_meta_data->>'full_name',''),split_part(u.email,'@',1))),
 'communities',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
 select c.id,c.workspace_id,c.name,c.description,c.member_portal_enabled,c.created_at,m.role from public.communities c join public.em_community_memberships m on m.community_id=c.id where m.user_id=auth.uid()
 union all
 select c.id,c.workspace_id,case when bool_or(em_private.allowed(a.member_id,'view_info')) then c.name else 'Your community' end,
 case when bool_or(em_private.allowed(a.member_id,'view_info')) then c.description else null end,c.member_portal_enabled,c.created_at,'member'::text
 from public.communities c join public.em_member_access a on a.community_id=c.id where a.user_id=auth.uid() and not exists(select 1 from public.em_community_memberships m where m.community_id=c.id and m.user_id=auth.uid())
 and (em_private.allowed(a.member_id,'view_info') or em_private.allowed(a.member_id,'view_announcements') or em_private.allowed(a.member_id,'view_activities')) group by c.id
 ) x),'[]'::jsonb)) from auth.users u left join public.em_profiles p on p.user_id=u.id where u.id=auth.uid()
$$;

create function public.em_save_profile(p_name text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_name is null or length(trim(p_name)) not between 1 and 100 then raise exception 'Enter a display name (1 to 100 characters)'; end if;
 insert into public.em_profiles(user_id,display_name) values(auth.uid(),trim(p_name)) on conflict(user_id) do update set display_name=excluded.display_name,updated_at=now();
end $$;
create function public.em_create_community(p_name text,p_description text,p_portal boolean) returns uuid language plpgsql security definer set search_path='' as $$
declare w uuid; c uuid; begin
 if auth.uid() is null or length(trim(p_name)) not between 1 and 100 or length(coalesce(p_description,''))>2000 then raise exception 'Invalid community'; end if;
 -- Serialize first-community account creation, preserving existing account containers.
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 select id into w from public.workspaces where created_by=auth.uid() order by created_at,id limit 1;
 if w is null then insert into public.workspaces(name,created_by) values('Account',auth.uid()) returning id into w; end if;
 insert into public.communities(workspace_id,owner_id,name,description,member_portal_enabled) values(w,auth.uid(),trim(p_name),coalesce(p_description,''),coalesce(p_portal,false)) returning id into c;
 insert into public.em_community_memberships values(c,auth.uid(),'owner',now());
 insert into public.em_community_settings(community_id,workspace_id,mode,view_activities) values(c,w,case when p_portal then 'invitation' else 'managed' end,true);
 insert into public.leadership_roles(workspace_id,name,scope,level,permissions,is_system)
 select w,'Group Leader','group',4,'{}'::text[],true where not exists(select 1 from public.leadership_roles where workspace_id=w and lower(name)='group leader' and scope='group');
 return c;
end $$;
create function public.em_update_community(p_community uuid,p_name text,p_description text,p_portal boolean) returns void language plpgsql security definer set search_path='' as $$
declare w uuid; begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 if length(trim(p_name)) not between 1 and 100 or p_name is null or length(coalesce(p_description,''))>2000 or p_portal is null then raise exception 'Invalid community'; end if;
 update public.communities set name=trim(p_name),description=coalesce(p_description,''),member_portal_enabled=p_portal where id=p_community returning workspace_id into w;
 insert into public.em_community_settings(community_id,workspace_id,mode) values(p_community,w,case when p_portal then 'invitation' else 'managed' end)
 on conflict(community_id) do update set mode=excluded.mode,updated_at=now();
end $$;
create function public.em_admin_overview(p_community uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if em_private.community_role(p_community) is distinct from 'owner' then raise exception 'Owner permission required'; end if;
 return jsonb_build_object('administrators',coalesce((select jsonb_agg(jsonb_build_object('user_id',m.user_id,'email',u.email,'role',m.role)) from public.em_community_memberships m join auth.users u on u.id=m.user_id where m.community_id=p_community),'[]'::jsonb),
 'invitations',coalesce((select jsonb_agg(jsonb_build_object('id',id,'email',email,'expires_at',expires_at)) from public.em_administrator_invitations where community_id=p_community and status='pending'),'[]'::jsonb));
end $$;
create function public.em_admin_invite(p_community uuid,p_email text) returns text language plpgsql security definer set search_path='' as $$
declare token text; begin
 if em_private.community_role(p_community) is distinct from 'owner' then raise exception 'Owner permission required'; end if;
 if p_email is null or trim(p_email)!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Enter a valid email'; end if;
 perform 1 from public.communities where id=p_community for update;
 update public.em_administrator_invitations set status='cancelled' where community_id=p_community and email=lower(trim(p_email)) and status='pending';
 token:=encode(extensions.gen_random_bytes(32),'hex');
 insert into public.em_administrator_invitations(community_id,email,token_hash,created_by) values(p_community,lower(trim(p_email)),encode(extensions.digest(token,'sha256'),'hex'),auth.uid());
 return token;
end $$;
create function public.em_accept_admin_invitation(p_token text) returns void language plpgsql security definer set search_path='' as $$
declare i public.em_administrator_invitations; email text; c uuid; begin
 if auth.uid() is null or p_token is null or p_token!~'^[a-f0-9]{64}$' then raise exception 'Invalid invitation'; end if;
 select community_id into strict c from public.em_administrator_invitations where token_hash=encode(extensions.digest(p_token,'sha256'),'hex');
 perform 1 from public.communities where id=c for update;
 select * into strict i from public.em_administrator_invitations where token_hash=encode(extensions.digest(p_token,'sha256'),'hex') for update;
 select lower(trim(u.email)) into email from auth.users u where id=auth.uid() and email_confirmed_at is not null;
 if i.status<>'pending' or i.expires_at<=now() or email is null or email<>i.email then raise exception 'Invitation expired or does not match your verified email'; end if;
 insert into public.em_community_memberships(community_id,user_id,role) values(i.community_id,auth.uid(),'administrator') on conflict do nothing;
 update public.em_administrator_invitations set status='accepted',accepted_by=auth.uid() where id=i.id;
end $$;
create function public.em_revoke_administrator(p_community uuid,p_user uuid default null,p_invitation uuid default null) returns void language plpgsql security definer set search_path='' as $$
begin
 if em_private.community_role(p_community) is distinct from 'owner' then raise exception 'Owner permission required'; end if;
 perform 1 from public.communities where id=p_community for update;
 if p_user is not null then
 -- No user data is removed: revocation removes only this authority relationship.
 delete from public.em_community_memberships where community_id=p_community and user_id=p_user and role='administrator';
 -- Legacy leader read assignments must not outlive explicit revocation.
 delete from public.community_access where community_id=p_community and user_id=p_user;
 end if;
 if p_invitation is not null then update public.em_administrator_invitations set status='cancelled' where id=p_invitation and community_id=p_community and status='pending'; end if;
end $$;
CREATE OR REPLACE FUNCTION public.em_get_member_access(p_member uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.members; a public.em_member_access; i public.em_invitations; state text;
begin
 select * into strict m from public.members where id=p_member;
 if not em_private.manager(m.workspace_id,m.community_id) then raise exception 'Not authorized'; end if;
 select * into a from public.em_member_access where member_id=p_member;
 select * into i from public.em_invitations where member_id=p_member and status='pending';
 state:=case when i.id is not null then case when i.expires_at>now() then 'pending' else 'expired' end else coalesce(a.status,'none') end;
 return jsonb_build_object('status',state,'expires_at',i.expires_at,'permissions',jsonb_build_object('view_info',coalesce(a.view_info,true),'view_announcements',coalesce(a.view_announcements,true),'view_activities',coalesce(a.view_activities,true),'can_reply',coalesce(a.can_reply,false)));
end $function$
;
create function public.em_import_members(p_community uuid,p_rows jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb; w uuid; inserted integer:=0; skipped integer:=0; begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 500 then raise exception 'Import 1 to 500 rows at a time'; end if;
 select workspace_id into strict w from public.communities where id=p_community;
 perform 1 from public.communities where id=p_community for update;
 for r in select value from jsonb_array_elements(p_rows) loop
 if r->>'full_name' is null or length(trim(r->>'full_name')) not between 1 and 200 then raise exception 'Every row needs a name (maximum 200 characters)'; end if;
 if nullif(trim(r->>'email'),'') is not null and trim(r->>'email')!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Invalid email in import'; end if;
 if nullif(trim(r->>'email'),'') is not null and exists(select 1 from public.members where community_id=p_community and lower(trim(email))=lower(trim(r->>'email'))) then skipped:=skipped+1; continue; end if;
 insert into public.members(workspace_id,community_id,full_name,email,phone,date_joined,date_of_birth)
 values(w,p_community,trim(r->>'full_name'),nullif(trim(r->>'email'),''),nullif(trim(r->>'phone'),''),nullif(r->>'date_joined','')::date,nullif(r->>'date_of_birth','')::date); inserted:=inserted+1;
 end loop;
 return jsonb_build_object('inserted',inserted,'skipped',skipped);
end $$;

CREATE OR REPLACE FUNCTION em_private.inbox_enabled(m uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.em_member_access a join public.em_community_settings s on s.community_id=a.community_id and s.workspace_id=a.workspace_id
 join public.members r on r.id=a.member_id and r.archived_at is null and r.workspace_id=a.workspace_id and r.community_id=a.community_id
 join public.communities c on c.id=a.community_id and c.workspace_id=a.workspace_id and c.member_portal_enabled
 where a.member_id=m and a.status='granted' and a.user_id is not null and s.mode='invitation' and a.view_announcements and s.view_announcements)
$function$
;
CREATE OR REPLACE FUNCTION em_private.allowed(m uuid, permission text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.em_member_access a join public.em_community_settings s on s.community_id=a.community_id and s.workspace_id=a.workspace_id
  join public.members r on r.id=a.member_id and r.archived_at is null and r.workspace_id=a.workspace_id and r.community_id=a.community_id
  join public.communities c on c.id=a.community_id and c.workspace_id=a.workspace_id and c.member_portal_enabled
  where a.member_id=m and a.user_id=auth.uid() and a.status='granted' and s.mode='invitation'
  and case permission when 'view_info' then a.view_info and s.view_info
    when 'view_announcements' then a.view_announcements and s.view_announcements
    when 'view_activities' then a.view_activities and s.view_activities
    when 'can_reply' then a.view_announcements and s.view_announcements and a.can_reply and s.can_reply
    else false end)
$function$
;
create function public.em_archive_member(p_member uuid) returns void language plpgsql security definer set search_path='' as $$
declare m public.members; begin
 select * into strict m from public.members where id=p_member for update;
 if not em_private.manage_community(m.community_id) then raise exception 'Not authorized'; end if;
 update public.members set archived_at=now() where id=m.id;
 update public.em_member_access set status='revoked',updated_at=now() where member_id=m.id;
 update public.em_invitations set status='cancelled' where member_id=m.id and status='pending';
end $$;
create function public.em_archive_group(p_group uuid) returns void language plpgsql security definer set search_path='' as $$
declare c uuid; begin
 select community_id into strict c from public.groups where id=p_group for update;
 if not em_private.manage_community(c) then raise exception 'Not authorized'; end if;
 update public.groups set archived_at=now() where id=p_group;
end $$;
-- Activities and audiences.
create table public.em_events (
 id uuid primary key default gen_random_uuid(), community_id uuid not null references public.communities(id), title text not null check(length(trim(title)) between 1 and 200), description text not null default '',
 starts_at timestamptz not null, ends_at timestamptz, location text not null default '', location_type text not null default 'physical' check(location_type in ('physical','online')),
 audience text not null default 'community' check(audience in ('community','groups','members')), audience_ids uuid[] not null default '{}',
 status text not null default 'draft' check(status in ('draft','published','cancelled')), created_by uuid not null references auth.users(id), created_at timestamptz not null default now(), check(ends_at is null or ends_at>=starts_at)
);
create index em_events_community_date on public.em_events(community_id,starts_at);
create table public.em_event_rsvps (
 event_id uuid not null references public.em_events(id), user_id uuid not null references auth.users(id), response text not null check(response in ('going','maybe','not_going')), updated_at timestamptz not null default now(), primary key(event_id,user_id)
);
create table public.em_polls (
 id uuid primary key default gen_random_uuid(), community_id uuid not null references public.communities(id), question text not null check(length(trim(question)) between 1 and 500),
 status text not null default 'draft' check(status in ('draft','published','closed')), closes_at timestamptz, anonymous boolean not null default false,
 audience text not null default 'community' check(audience in ('community','groups','members')), audience_ids uuid[] not null default '{}', created_by uuid not null references auth.users(id), created_at timestamptz not null default now()
);
create index em_polls_community on public.em_polls(community_id,created_at desc);
create table public.em_poll_options (
 id uuid primary key default gen_random_uuid(), poll_id uuid not null references public.em_polls(id), label text not null check(length(trim(label)) between 1 and 300), position integer not null, unique(poll_id,id), unique(poll_id,position)
);
create table public.em_poll_votes (
 poll_id uuid not null references public.em_polls(id), user_id uuid not null references auth.users(id), option_id uuid not null, created_at timestamptz not null default now(), primary key(poll_id,user_id), foreign key(poll_id,option_id) references public.em_poll_options(poll_id,id)
);
create index em_votes_option on public.em_poll_votes(poll_id,option_id);
create function em_private.validate_audience(c uuid,a text,ids uuid[]) returns boolean language sql stable security definer set search_path='' as $$
 select a is not null and ids is not null and array_position(ids,null) is null and case a when 'community' then cardinality(ids)=0
 when 'members' then cardinality(ids)>0 and not exists(select 1 from unnest(ids) i where not exists(select 1 from public.members where id=i and community_id=c and archived_at is null))
 when 'groups' then cardinality(ids)>0 and not exists(select 1 from unnest(ids) i where not exists(select 1 from public.groups where id=i and community_id=c and archived_at is null)) else false end
$$;
create function em_private.in_audience(c uuid,a text,ids uuid[],permission text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.em_member_access m where m.community_id=c and m.user_id=auth.uid() and em_private.allowed(m.member_id,permission)
 and (a='community' or (a='members' and m.member_id=any(ids)) or (a='groups' and exists(select 1 from public.group_members g join public.groups gr on gr.id=g.group_id and gr.archived_at is null where g.member_id=m.member_id and g.group_id=any(ids)))))
$$;
create function public.em_save_event(p_community uuid,p_event uuid,p_data jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare eid uuid; begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 if p_data is null or jsonb_typeof(p_data) is distinct from 'object' then raise exception 'Invalid activity'; end if;
 if not em_private.validate_audience(p_community,p_data->>'audience',array(select jsonb_array_elements_text(coalesce(p_data->'audience_ids','[]'))::uuid)) then raise exception 'Invalid audience'; end if;
 if p_data->>'status' is null or p_data->>'status' not in ('draft','published','cancelled') then raise exception 'Invalid status'; end if;
 if p_event is null then
 insert into public.em_events(community_id,title,description,starts_at,ends_at,location,location_type,audience,audience_ids,status,created_by)
 values(p_community,p_data->>'title',coalesce(p_data->>'description',''),(p_data->>'starts_at')::timestamptz,nullif(p_data->>'ends_at','')::timestamptz,coalesce(p_data->>'location',''),p_data->>'location_type',p_data->>'audience',array(select jsonb_array_elements_text(p_data->'audience_ids')::uuid),p_data->>'status',auth.uid()) returning id into eid;
 else
 select id into strict eid from public.em_events where id=p_event and community_id=p_community for update;
 update public.em_events set title=p_data->>'title',description=coalesce(p_data->>'description',''),starts_at=(p_data->>'starts_at')::timestamptz,ends_at=nullif(p_data->>'ends_at','')::timestamptz,location=coalesce(p_data->>'location',''),location_type=p_data->>'location_type',audience=p_data->>'audience',audience_ids=array(select jsonb_array_elements_text(p_data->'audience_ids')::uuid),status=p_data->>'status' where id=eid;
 end if;
 insert into public.activity_logs(workspace_id,community_id,actor_id,entity_type,entity_id,action) select workspace_id,p_community,auth.uid(),'event',eid,'event_'||(p_data->>'status') from public.communities where id=p_community;
 return eid;
end $$;
create function public.em_save_poll(p_community uuid,p_poll uuid,p_data jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare pid uuid; option text; pos integer:=0; begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 if p_data is null or jsonb_typeof(p_data) is distinct from 'object' then raise exception 'Invalid activity'; end if;
 if not em_private.validate_audience(p_community,p_data->>'audience',array(select jsonb_array_elements_text(coalesce(p_data->'audience_ids','[]'))::uuid)) then raise exception 'Invalid audience'; end if;
 if p_poll is null then
 if jsonb_typeof(p_data->'options') is distinct from 'array' or jsonb_array_length(p_data->'options') not between 2 and 10 then raise exception 'Provide 2 to 10 options'; end if;
 if (select count(distinct lower(trim(value))) from jsonb_array_elements_text(p_data->'options'))<>jsonb_array_length(p_data->'options') then raise exception 'Options must be distinct'; end if;
 insert into public.em_polls(community_id,question,status,closes_at,anonymous,audience,audience_ids,created_by) values(p_community,p_data->>'question','draft',nullif(p_data->>'closes_at','')::timestamptz,coalesce((p_data->>'anonymous')::boolean,false),p_data->>'audience',array(select jsonb_array_elements_text(p_data->'audience_ids')::uuid),auth.uid()) returning id into pid;
 for option in select jsonb_array_elements_text(p_data->'options') loop
 insert into public.em_poll_options(poll_id,label,position) values(pid,trim(option),pos);pos:=pos+1;
 end loop;
 else
 select id into strict pid from public.em_polls where id=p_poll and community_id=p_community for update;
 end if;
 if p_data->>'status' is null or p_data->>'status' not in ('draft','published','closed') then raise exception 'Invalid poll status'; end if;
 -- Question/options/audience are immutable after creation: votes retain meaning.
 update public.em_polls set status=p_data->>'status' where id=pid;
 insert into public.activity_logs(workspace_id,community_id,actor_id,entity_type,entity_id,action) select workspace_id,p_community,auth.uid(),'poll',pid,'poll_'||(p_data->>'status') from public.communities where id=p_community;
 return pid;
end $$;
create function public.em_rsvp(p_event uuid,p_response text) returns void language plpgsql security definer set search_path='' as $$
declare e public.em_events; begin
 perform 1 from public.members m join public.em_member_access a on a.member_id=m.id where a.user_id=auth.uid() and m.community_id=(select community_id from public.em_events where id=p_event) order by m.id for update of m;
 select * into strict e from public.em_events where id=p_event for update;
 if e.status<>'published' or e.starts_at<=now() or not em_private.in_audience(e.community_id,e.audience,e.audience_ids,'view_activities') then raise exception 'Event is unavailable for RSVP'; end if;
 insert into public.em_event_rsvps values(e.id,auth.uid(),p_response,now()) on conflict(event_id,user_id) do update set response=excluded.response,updated_at=now();
end $$;
create function public.em_vote(p_poll uuid,p_option uuid) returns void language plpgsql security definer set search_path='' as $$
declare p public.em_polls; begin
 perform 1 from public.members m join public.em_member_access a on a.member_id=m.id where a.user_id=auth.uid() and m.community_id=(select community_id from public.em_polls where id=p_poll) order by m.id for update of m;
 select * into strict p from public.em_polls where id=p_poll for update;
 if p.status<>'published' or (p.closes_at is not null and p.closes_at<=now()) or not em_private.in_audience(p.community_id,p.audience,p.audience_ids,'view_activities') then raise exception 'Poll is unavailable for voting'; end if;
 insert into public.em_poll_votes(poll_id,user_id,option_id) values(p.id,auth.uid(),p_option);
 exception when unique_violation then raise exception 'You have already voted';
end $$;
create function public.em_activities(p_community uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare manager boolean:=em_private.manage_community(p_community); begin
 if not manager and not em_private.in_audience(p_community,'community','{}','view_activities') then raise exception 'Not authorized'; end if;
 return jsonb_build_object('events',coalesce((select jsonb_agg(to_jsonb(x) order by x.starts_at) from (
 select e.*,(select response from public.em_event_rsvps where event_id=e.id and user_id=auth.uid()) my_response,
 jsonb_build_object('going',(select count(*) from public.em_event_rsvps where event_id=e.id and response='going'),'maybe',(select count(*) from public.em_event_rsvps where event_id=e.id and response='maybe'),'not_going',(select count(*) from public.em_event_rsvps where event_id=e.id and response='not_going')) rsvps
 from public.em_events e where e.community_id=p_community and (manager or (e.status in ('published','cancelled') and em_private.in_audience(e.community_id,e.audience,e.audience_ids,'view_activities'))) order by e.starts_at desc limit 100) x),'[]'::jsonb),
 'polls',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
 select p.*,(select option_id from public.em_poll_votes where poll_id=p.id and user_id=auth.uid()) my_vote,
 (select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'label',o.label,'votes',(select count(*) from public.em_poll_votes v where v.poll_id=p.id and v.option_id=o.id)) order by o.position),'[]'::jsonb) from public.em_poll_options o where o.poll_id=p.id) options
 from public.em_polls p where p.community_id=p_community and (manager or (p.status in ('published','closed') and em_private.in_audience(p.community_id,p.audience,p.audience_ids,'view_activities'))) order by p.created_at desc limit 100) x),'[]'::jsonb));
end $$;

-- Scoped inbox delivery reuses the existing message/conversation records.
alter table public.em_messages add column community_id uuid references public.communities(id);
alter table public.em_messages add column audience_type text check(audience_type in ('community','groups','members'));
alter table public.em_messages add column audience_ids uuid[];
-- Backfill only unambiguous legacy scopes. Multi-community/account drafts stay
-- intact and can be copied into a chosen community after audience review.
update public.em_messages m set community_id=c.id,audience_type='community',audience_ids='{}'::uuid[]
 from public.communities c where m.recipient_type='community' and cardinality(m.recipient_ids)=1 and c.id=m.recipient_ids[1] and c.workspace_id=m.workspace_id;
update public.em_messages m set community_id=r.community_id,audience_type='members',audience_ids=m.recipient_ids
 from public.members r where m.recipient_type='individual' and cardinality(m.recipient_ids)=1 and r.id=m.recipient_ids[1] and r.workspace_id=m.workspace_id;
create index em_messages_community on public.em_messages(community_id,created_at desc);
create index em_thread_recipients_conversation on public.em_message_recipients(conversation_id);
create index em_thread_replies_conversation on public.em_replies(conversation_id,created_at,id);
create function public.em_community_message(p_community uuid,p_subject text,p_body text,p_audience text,p_ids uuid[],p_action text,p_message uuid default null,p_scheduled_at timestamptz default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare w uuid; mid uuid; m record; cid uuid; eligible boolean; total integer:=0; delivered integer:=0; old public.em_messages; begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 if not em_private.validate_audience(p_community,p_audience,p_ids) or p_action is null or p_action not in ('draft','send','schedule') or p_body is null or length(trim(p_body)) not between 1 and 10000 or length(coalesce(p_subject,''))>200 then raise exception 'Invalid message'; end if;
 if p_action='schedule' and (p_scheduled_at is null or p_scheduled_at<=now()) then raise exception 'Choose a future schedule date'; end if;
 select workspace_id into strict w from public.communities where id=p_community;
 if p_message is not null then
 select * into strict old from public.em_messages where id=p_message and community_id=p_community for update;
 if old.status<>'draft' then raise exception 'Message was already submitted'; end if; mid:=old.id;
 update public.em_messages set subject=coalesce(p_subject,''),body=trim(p_body),audience_type=p_audience,audience_ids=p_ids,updated_at=now() where id=mid;
 else
 insert into public.em_messages(workspace_id,community_id,created_by,subject,body,channels,recipient_type,recipient_ids,audience_type,audience_ids,status)
 values(w,p_community,auth.uid(),coalesce(p_subject,''),trim(p_body),array['in_app'],'community',array[p_community],p_audience,p_ids,'draft') returning id into mid;
 end if;
 if p_action='schedule' then update public.em_messages set status='scheduled',scheduled_at=p_scheduled_at where id=mid; end if;
 if p_action='send' then
 for m in select r.* from public.members r where r.community_id=p_community and r.archived_at is null and r.workspace_id=w and (p_audience='community' or (p_audience='members' and r.id=any(p_ids)) or (p_audience='groups' and exists(select 1 from public.group_members gm where gm.member_id=r.id and gm.group_id=any(p_ids)))) order by r.id loop
 perform 1 from public.members where id=m.id for update; total:=total+1;
 insert into public.em_conversations(workspace_id,community_id,member_id) values(w,p_community,m.id) on conflict(member_id) do update set updated_at=now() returning id into cid;
 eligible:=em_private.inbox_enabled(m.id);
 insert into public.em_message_recipients(message_id,member_id,conversation_id,inbox) values(mid,m.id,cid,eligible);
 if eligible then
 delivered:=delivered+1;
 insert into public.em_deliveries(message_id,member_id,channel,destination,status) select mid,m.id,'in_app',user_id::text,'inbox_available' from public.em_member_access where member_id=m.id on conflict do nothing;
 end if;
 end loop;
 update public.em_messages set status=case when delivered>0 then 'published' else 'delivery_unavailable' end where id=mid;
 end if;
 insert into public.em_messaging_audit(workspace_id,actor_id,message_id,action) values(w,auth.uid(),mid,p_action);
 return jsonb_build_object('id',mid,'notice',case when p_action='draft' then 'Draft saved.' when p_action='schedule' then 'Schedule saved. Automatic delivery is not configured; this will not send automatically.' else format('%s of %s selected member inboxes received the message. No external messages were sent.',delivered,total) end);
end $$;
create function public.em_community_inbox(p_community uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare manager boolean:=em_private.manage_community(p_community); begin
 if not manager and not em_private.in_audience(p_community,'community','{}','view_announcements') then raise exception 'Not authorized'; end if;
 return jsonb_build_object('conversations',coalesce((select jsonb_agg(to_jsonb(x) order by x.updated_at desc) from (
 select c.id,case when manager then m.full_name else 'Community team' end member_name,c.updated_at,
 (manager or em_private.allowed(c.member_id,'can_reply')) can_reply,
 (select t.body from em_private.thread_rows() t where t.conversation_id=c.id order by t.created_at desc limit 1) preview,
 (select count(*) from em_private.thread_rows() t where t.conversation_id=c.id and t.sender_id<>auth.uid() and t.created_at>coalesce(rd.last_read,'epoch'::timestamptz)) unread
 from public.em_conversations c join public.members m on m.id=c.member_id left join public.em_conversation_reads rd on rd.conversation_id=c.id and rd.user_id=auth.uid()
 where c.community_id=p_community and (manager or em_private.allowed(c.member_id,'view_announcements')) order by c.updated_at desc limit 100) x),'[]'::jsonb),
 'messages',case when manager then coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select m.id,m.subject,m.body,m.status,m.created_at,m.community_id,m.scheduled_at,m.audience_type,m.audience_ids from public.em_messages m where m.community_id=p_community or exists(select 1 from public.em_message_recipients r join public.members t on t.id=r.member_id where r.message_id=m.id and t.community_id=p_community) or (m.recipient_type='community' and p_community=any(m.recipient_ids)) or (m.recipient_type='workspace' and public.em_is_workspace_owner(m.workspace_id) and exists(select 1 from public.communities c where c.id=p_community and c.workspace_id=m.workspace_id)) order by m.created_at desc limit 100) x),'[]'::jsonb) else '[]'::jsonb end);
end $$;
create function public.em_announce_activity(p_kind text,p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare c uuid; title text; body text; audience text; ids uuid[]; state text; begin
 if p_kind='event' then
 select community_id,e.title,description||E'\nWhen: '||starts_at::text||E'\nLocation: '||location,e.audience,audience_ids,status into strict c,title,body,audience,ids,state from public.em_events e where id=p_id;
 elsif p_kind='poll' then
 select community_id,question,'A new community poll is ready. Open Activities to vote.',p.audience,audience_ids,status into strict c,title,body,audience,ids,state from public.em_polls p where id=p_id;
 else raise exception 'Invalid activity type'; end if;
 if not em_private.manage_community(c) or state<>'published' then raise exception 'Publish an authorized activity first'; end if;
 return public.em_community_message(c,title,body,audience,ids,'send');
end $$;
create function public.em_community_summary(p_community uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 return jsonb_build_object('members',(select count(*) from public.members where community_id=p_community and archived_at is null),'groups',(select count(*) from public.groups where community_id=p_community and archived_at is null),
 'activities',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select id,action,created_at from public.activity_logs where community_id=p_community union all select id,action,created_at from public.em_access_audit where community_id=p_community order by created_at desc limit 15) x),'[]'::jsonb));
end $$;

-- Private data is accessible only through checked RPCs. Anonymous access is denied.
-- Client roles need row operations, not table-maintenance/trigger privileges.
revoke all on all tables in schema public from anon;
revoke truncate,references,trigger on all tables in schema public from authenticated;
do $$ declare t text; r record; begin
 foreach t in array array['em_profiles','em_community_memberships','em_administrator_invitations','em_events','em_event_rsvps','em_polls','em_poll_options','em_poll_votes'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon,authenticated',t);
 end loop;
 for r in select p.oid::regprocedure f from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('em_account_context','em_save_profile','em_create_community','em_update_community','em_admin_overview','em_admin_invite','em_accept_admin_invitation','em_revoke_administrator','em_import_members','em_archive_member','em_archive_group','em_save_event','em_save_poll','em_rsvp','em_vote','em_activities','em_community_message','em_community_inbox','em_announce_activity','em_community_summary') loop
 execute format('revoke all on function %s from public,anon',r.f);execute format('grant execute on function %s to authenticated',r.f);
 end loop;
end $$;
revoke all on all functions in schema em_private from public;
grant execute on function em_private.community_role(uuid),em_private.manage_community(uuid),em_private.admin(uuid),em_private.manager(uuid,uuid),em_private.allowed(uuid,text) to authenticated;
grant execute on function em_private.in_audience(uuid,text,uuid[],text) to authenticated;
create policy em_profile_self on public.em_profiles for select to authenticated using(user_id=auth.uid());
create policy em_membership_self on public.em_community_memberships for select to authenticated using(user_id=auth.uid());
create policy em_event_read on public.em_events for select to authenticated using(em_private.manage_community(community_id) or (status in ('published','cancelled') and em_private.in_audience(community_id,audience,audience_ids,'view_activities')));
create policy em_poll_read on public.em_polls for select to authenticated using(em_private.manage_community(community_id) or (status in ('published','closed') and em_private.in_audience(community_id,audience,audience_ids,'view_activities')));
create policy em_option_read on public.em_poll_options for select to authenticated using(exists(select 1 from public.em_polls p where p.id=poll_id));
create policy em_rsvp_self on public.em_event_rsvps for select to authenticated using(user_id=auth.uid() and exists(select 1 from public.em_events e where e.id=event_id));
grant select on public.em_profiles,public.em_community_memberships,public.em_events,public.em_polls,public.em_poll_options,public.em_event_rsvps to authenticated;
-- No direct writes or voter-identity reads are granted to client roles.
notify pgrst,'reload schema';
commit;
