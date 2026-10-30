-- REVIEWED SOURCE: not applied live. Schema audit and isolated PostgreSQL tests completed.
-- Live rollout authorization received; use generated 010_live_rollout.sql for atomic application.
-- Column types, relationships, roles and policies were reviewed from full audit export 11. Does not delete records.
-- Explicit reviewer opt-in: run SET em.reviewed = 'yes' in the same SQL editor session.
begin;
do $$ begin
  if current_setting('em.reviewed', true) is distinct from 'yes' then
    raise exception 'Review the schema, RLS, and test results first; then SET em.reviewed = yes';
  end if;
  if to_regprocedure('public.em_is_workspace_admin(uuid)') is null then
    raise exception 'Existing em_is_workspace_admin(uuid) function must be inspected and present';
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public'
      and table_name in ('workspaces','communities','members') and column_name='id' and udt_name<>'uuid')
    or (select count(*) from information_schema.columns where table_schema='public'
      and table_name in ('workspaces','communities','members') and column_name='id')<>3 then
    raise exception 'This draft expects UUID primary keys; adapt after inspecting the schema';
  end if;
end $$;
create schema if not exists em_private;
revoke all on schema em_private from public;
create extension if not exists pgcrypto with schema extensions;
do $$ begin
 if to_regprocedure('extensions.gen_random_bytes(integer)') is null or to_regprocedure('extensions.digest(text,text)') is null then
   raise exception 'Review pgcrypto extension schema; this draft expects crypto functions in extensions';
 end if;
end $$;

create table public.em_community_settings (
  community_id uuid primary key references public.communities(id),
  workspace_id uuid not null references public.workspaces(id),
  mode text not null default 'managed' check(mode in ('managed','invitation')),
  view_info boolean not null default true,
  view_announcements boolean not null default true,
  view_activities boolean not null default false,
  can_reply boolean not null default false,
  updated_at timestamptz not null default now()
);
-- Reuse the existing portal switch when initializing settings; do not enable any portal.
insert into public.em_community_settings(community_id,workspace_id,mode)
 select id,workspace_id,case when member_portal_enabled then 'invitation' else 'managed' end
 from public.communities;

create table public.em_member_access (
  member_id uuid primary key references public.members(id),
  workspace_id uuid not null references public.workspaces(id),
  community_id uuid not null references public.communities(id),
  user_id uuid references auth.users(id),
  status text not null default 'none' check(status in ('none','granted','revoked')),
  view_info boolean not null default true,
  view_announcements boolean not null default true,
  view_activities boolean not null default false,
  can_reply boolean not null default false,
  updated_at timestamptz not null default now()
);
create index em_member_access_user on public.em_member_access(user_id,community_id);
create table public.em_invitations (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id),
  workspace_id uuid not null references public.workspaces(id),
  community_id uuid not null references public.communities(id),
  email text not null,
  token_hash text not null unique,
  status text not null default 'pending' check(status in ('pending','accepted','cancelled')),
  expires_at timestamptz not null default now()+interval '48 hours',
  created_by uuid not null references auth.users(id),
  accepted_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);
create unique index em_one_pending_invitation on public.em_invitations(member_id) where status='pending';
create table public.em_access_audit (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id),
  community_id uuid not null references public.communities(id),
  member_id uuid references public.members(id),
  actor_id uuid not null references auth.users(id),
  action text not null,
  created_at timestamptz not null default now()
);

-- These helpers never rely on editable user_metadata. Existing role semantics are preserved.
create function em_private.admin(w uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and public.em_is_workspace_admin(w) is true
$$;
create function em_private.manager(w uuid,c uuid) returns boolean language sql stable security definer set search_path='' as $$
 select em_private.admin(w) or exists(select 1 from public.community_access a
   where a.workspace_id=w and a.community_id=c and a.user_id=auth.uid() and a.role='leader')
$$;
create function em_private.allowed(m uuid,permission text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.em_member_access a join public.em_community_settings s on s.community_id=a.community_id and s.workspace_id=a.workspace_id
  join public.members r on r.id=a.member_id and r.workspace_id=a.workspace_id and r.community_id=a.community_id
  join public.communities c on c.id=a.community_id and c.workspace_id=a.workspace_id and c.member_portal_enabled
  where a.member_id=m and a.user_id=auth.uid() and a.status='granted' and s.mode='invitation'
  and case permission when 'view_info' then a.view_info and s.view_info
    when 'view_announcements' then a.view_announcements and s.view_announcements
    when 'view_activities' then a.view_activities and s.view_activities
    when 'can_reply' then a.view_announcements and s.view_announcements and a.can_reply and s.can_reply
    else false end)
$$;
create function public.em_has_member_identity() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.em_member_access where user_id=auth.uid())
$$;
create function public.em_get_community_settings(p_community uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare w uuid; enabled boolean; result jsonb;
begin
 select workspace_id,member_portal_enabled into strict w,enabled from public.communities where id=p_community;
 if not em_private.manager(w,p_community) then raise exception 'Not authorized'; end if;
 select to_jsonb(s) into result from public.em_community_settings s where community_id=p_community;
 if result is not null then return result || jsonb_build_object('mode',case when enabled then coalesce(result->>'mode','invitation') else 'managed' end); end if;
 return jsonb_build_object('mode',case when enabled then 'invitation' else 'managed' end,'view_info',true,'view_announcements',true,'view_activities',false,'can_reply',false);
end $$;
create function public.em_set_community_settings(p_workspace uuid,p_community uuid,p_settings jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
 if not em_private.manager(p_workspace,p_community) or not exists(select 1 from public.communities where id=p_community and workspace_id=p_workspace) then raise exception 'Not authorized'; end if;
 insert into public.em_community_settings(community_id,workspace_id,mode,view_info,view_announcements,view_activities,can_reply)
 values(p_community,p_workspace,p_settings->>'mode',coalesce((p_settings->>'view_info')::boolean,false),coalesce((p_settings->>'view_announcements')::boolean,false),coalesce((p_settings->>'view_activities')::boolean,false),coalesce((p_settings->>'can_reply')::boolean,false))
 on conflict(community_id) do update set mode=excluded.mode,view_info=excluded.view_info,view_announcements=excluded.view_announcements,view_activities=excluded.view_activities,can_reply=excluded.can_reply,updated_at=now();
 update public.communities set member_portal_enabled=(p_settings->>'mode'='invitation') where id=p_community and workspace_id=p_workspace;
 insert into public.em_access_audit(workspace_id,community_id,actor_id,action) values(p_workspace,p_community,auth.uid(),'community_permissions_changed');
end $$;
create function public.em_get_member_access(p_member uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.members; a public.em_member_access; i public.em_invitations; state text;
begin
 select * into strict m from public.members where id=p_member;
 if not em_private.manager(m.workspace_id,m.community_id) then raise exception 'Not authorized'; end if;
 select * into a from public.em_member_access where member_id=p_member;
 select * into i from public.em_invitations where member_id=p_member and status='pending';
 state:=case when i.id is not null then case when i.expires_at>now() then 'pending' else 'expired' end else coalesce(a.status,'none') end;
 return jsonb_build_object('status',state,'expires_at',i.expires_at,'permissions',jsonb_build_object('view_info',coalesce(a.view_info,true),'view_announcements',coalesce(a.view_announcements,true),'view_activities',coalesce(a.view_activities,false),'can_reply',coalesce(a.can_reply,false)));
end $$;
create function public.em_change_member_access(p_member uuid,p_action text,p_permissions jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.members; token text;
begin
 -- Always lock member first: serializes invite, accept, cancel and revoke races.
 select * into strict m from public.members where id=p_member for update;
 if not em_private.manager(m.workspace_id,m.community_id) then raise exception 'Not authorized'; end if;
 if p_action is null or p_action not in ('invite','cancel','revoke','permissions') then raise exception 'Unsupported action'; end if;
 insert into public.em_member_access(member_id,workspace_id,community_id) values(m.id,m.workspace_id,m.community_id) on conflict do nothing;
 if p_action='invite' then
   if not exists(select 1 from public.em_community_settings s join public.communities c on c.id=s.community_id and c.workspace_id=s.workspace_id where s.community_id=m.community_id and s.mode='invitation' and c.member_portal_enabled) then raise exception 'Enable invitation-based access in community settings first'; end if;
   if nullif(trim(m.email),'') is null then raise exception 'An email address is required'; end if;
   if exists(select 1 from public.em_member_access where member_id=m.id and status='granted') then raise exception 'Access is already granted'; end if;
   update public.em_invitations set status='cancelled' where member_id=m.id and status='pending';
   token:=encode(extensions.gen_random_bytes(32),'hex');
   insert into public.em_invitations(member_id,workspace_id,community_id,email,token_hash,created_by)
    values(m.id,m.workspace_id,m.community_id,lower(trim(m.email)),encode(extensions.digest(token,'sha256'),'hex'),auth.uid());
 elsif p_action='cancel' then
   update public.em_invitations set status='cancelled' where member_id=m.id and status='pending';
 elsif p_action='revoke' then
   update public.em_member_access set status='revoked',updated_at=now() where member_id=m.id;
   update public.em_invitations set status='cancelled' where member_id=m.id and status='pending';
 end if;
 if p_action in ('permissions','invite') then
   update public.em_member_access set view_info=coalesce((p_permissions->>'view_info')::boolean,false),
    view_announcements=coalesce((p_permissions->>'view_announcements')::boolean,false),
    view_activities=coalesce((p_permissions->>'view_activities')::boolean,false),
    can_reply=coalesce((p_permissions->>'can_reply')::boolean,false),updated_at=now() where member_id=m.id;
 end if;
 insert into public.em_access_audit(workspace_id,community_id,member_id,actor_id,action) values(m.workspace_id,m.community_id,m.id,auth.uid(),p_action);
 return jsonb_build_object('token',token,'notice',case p_action when 'invite' then 'Invitation created. Share the secure link privately; external delivery is not configured.' when 'revoke' then 'Community access revoked. Member records are preserved.' when 'cancel' then 'Pending invitation cancelled.' else 'Member permissions saved.' end);
end $$;
create function public.em_accept_invitation(p_token text) returns void language plpgsql security definer set search_path='' as $$
declare i public.em_invitations; m public.members; uid uuid:=auth.uid(); email text; mid uuid;
begin
 if uid is null or p_token is null or p_token !~ '^[a-f0-9]{64}$' then raise exception 'Invalid invitation'; end if;
 select member_id into mid from public.em_invitations where token_hash=encode(extensions.digest(p_token,'sha256'),'hex');
 if mid is null then raise exception 'Invitation is invalid or expired'; end if;
 select * into strict m from public.members where id=mid for update;
 select * into strict i from public.em_invitations where token_hash=encode(extensions.digest(p_token,'sha256'),'hex') for update;
 select lower(trim(u.email)) into email from auth.users u where u.id=uid and u.email_confirmed_at is not null;
 if i.status<>'pending' or i.expires_at<=now() or email is null or email<>i.email or lower(trim(m.email))<>i.email
   or m.community_id<>i.community_id or m.workspace_id<>i.workspace_id then raise exception 'Invitation is invalid, expired, or does not match your verified email'; end if;
 if not exists(select 1 from public.em_community_settings s join public.communities c on c.id=s.community_id and c.workspace_id=s.workspace_id where s.community_id=i.community_id and s.workspace_id=i.workspace_id and s.mode='invitation' and c.member_portal_enabled) then raise exception 'Member access is disabled'; end if;
 if exists(select 1 from public.em_member_access where member_id=i.member_id and user_id is not null and user_id<>uid) then raise exception 'Member record is already linked to another account'; end if;
 update public.em_member_access set user_id=uid,status='granted',updated_at=now() where member_id=i.member_id;
 update public.em_invitations set status='accepted',accepted_at=now(),accepted_by=uid where id=i.id;
 insert into public.em_access_audit(workspace_id,community_id,member_id,actor_id,action) values(i.workspace_id,i.community_id,i.member_id,uid,'invitation_accepted');
end $$;

create function public.em_community_member_access(p_community uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare w uuid;
begin
 select workspace_id into strict w from public.communities where id=p_community;
 if not em_private.manager(w,p_community) then raise exception 'Not authorized'; end if;
 return coalesce((select jsonb_object_agg(m.id::text,case when i.id is not null then case when i.expires_at>now() then 'pending' else 'expired' end else coalesce(a.status,'none') end)
 from public.members m left join public.em_member_access a on a.member_id=m.id
 left join public.em_invitations i on i.member_id=m.id and i.status='pending'
 where m.community_id=p_community and m.workspace_id=w),'{}'::jsonb);
end $$;

-- New tables are read-only to leaders via RLS; every write goes through checked RPCs.
do $$ declare t text; begin
 foreach t in array array['em_community_settings','em_member_access','em_invitations','em_access_audit'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from anon, authenticated',t);
   if t<>'em_invitations' then
     execute format('grant select on public.%I to authenticated',t);
     execute format('create policy leader_read on public.%I for select to authenticated using (em_private.manager(workspace_id,community_id))',t);
   end if;
 end loop;
end $$;
-- Never expose token hashes through the API. Only the creating leader receives the raw token once.
-- Reviewed against the supplied full schema audit (export 11): preserve ALL legacy RLS.
-- Existing policies allow owner/admin writes and community-leader reads. Adding blanket
-- restrictive policies would revoke legitimate reads on workspaces, own assignments,
-- shared role definitions, group memberships and appointments. No legacy policy changes
-- or new member grants on legacy tables are needed: connected reads use narrow RPCs.
-- Re-run the audit before staging application to detect policy drift.
revoke all on all functions in schema em_private from public;
grant usage on schema em_private to authenticated;
grant execute on function em_private.admin(uuid),em_private.manager(uuid,uuid),em_private.allowed(uuid,text) to authenticated;
do $$ declare r record; begin
 for r in select p.oid::regprocedure f from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'
 and p.proname in ('em_has_member_identity','em_get_community_settings','em_set_community_settings','em_get_member_access','em_change_member_access','em_accept_invitation','em_community_member_access') loop
   execute format('revoke all on function %s from public, anon',r.f);
   execute format('grant execute on function %s to authenticated',r.f);
 end loop;
end $$;
commit;
