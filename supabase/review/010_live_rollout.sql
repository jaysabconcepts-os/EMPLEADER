-- EMPLEADER live rollout, explicitly authorized by the user.
-- Generated from the two reviewed migrations; apply THIS entire file ONCE.
-- Validated in isolated PostgreSQL WASM using the audited schema and synthetic records.
-- No external providers, paid services, invitations or outbound messages are activated.
-- Existing records and legacy policies are retained. Take an available backup first.
-- If any statement fails before COMMIT, the transaction cannot commit partial changes.
begin;
set local em.reviewed = 'yes';
set local lock_timeout = '5s';
set local statement_timeout = '60s';
set local idle_in_transaction_session_timeout = '60s';

-- Source: supabase/review/001_member_access.sql
-- REVIEWED SOURCE: not applied live. Schema audit and isolated PostgreSQL tests completed.
-- Live rollout authorization received; use generated 010_live_rollout.sql for atomic application.
-- Column types, relationships, roles and policies were reviewed from full audit export 11. Does not delete records.
-- Explicit reviewer opt-in: run SET em.reviewed = 'yes' in the same SQL editor session.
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


-- Source: supabase/review/002_messaging.sql
-- REVIEWED SOURCE: not applied live. Local PostgreSQL integration tests passed.
-- Live rollout authorization received; use generated 010_live_rollout.sql for atomic application.
do $$ begin
 if current_setting('em.reviewed',true) is distinct from 'yes' then raise exception 'Review required; SET em.reviewed = yes only after approval'; end if;
end $$;
create table public.em_messages (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces(id),
 created_by uuid not null references auth.users(id), subject text not null default '' check(length(subject)<=200),
 body text not null check(length(body) between 1 and 10000), channels text[] not null,
 recipient_type text not null check(recipient_type in ('individual','community','workspace')),
 recipient_ids uuid[] not null default '{}',
 status text not null check(status in ('draft','scheduled','published','delivery_unavailable')),
 scheduled_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(cardinality(channels)>0 and channels<@array['in_app','email','sms','whatsapp']::text[])
);
create index em_messages_workspace on public.em_messages(workspace_id,created_at desc);
create table public.em_conversations (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces(id),
 community_id uuid not null references public.communities(id), member_id uuid not null unique references public.members(id),
 updated_at timestamptz not null default now()
);
create table public.em_message_recipients (
 message_id uuid not null references public.em_messages(id), member_id uuid not null references public.members(id),
 conversation_id uuid not null references public.em_conversations(id), inbox boolean not null default false,
 primary key(message_id,member_id)
);
create table public.em_deliveries (
 id uuid primary key default gen_random_uuid(), message_id uuid not null references public.em_messages(id),
 member_id uuid not null references public.members(id), channel text not null check(channel in ('in_app','email','sms','whatsapp')),
 destination text not null, status text not null check(status in ('inbox_available','unavailable','consent_required','opted_out','invalid_destination','pending','delivered','failed')),
 attempts integer not null default 0 check(attempts>=0), provider_message_id text,
 last_error text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(message_id,channel,destination)
);
create table public.em_channel_consent (
 member_id uuid not null references public.members(id), channel text not null check(channel in ('email','sms','whatsapp')),
 destination text not null, opted_in boolean not null default false, evidence text not null,
 updated_at timestamptz not null default now(), primary key(member_id,channel)
);
create table public.em_replies (
 id uuid primary key default gen_random_uuid(), conversation_id uuid not null references public.em_conversations(id),
 sender_id uuid not null references auth.users(id), is_leader boolean not null,
 body text not null check(length(trim(body)) between 1 and 10000), created_at timestamptz not null default now()
);
create table public.em_conversation_reads (
 conversation_id uuid not null references public.em_conversations(id), user_id uuid not null references auth.users(id),
 last_read timestamptz not null default now(), primary key(conversation_id,user_id)
);
create table public.em_message_templates (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces(id),
 name text not null check(length(name) between 1 and 100), subject text not null default '',
 body text not null check(length(body) between 1 and 10000), created_by uuid not null references auth.users(id), created_at timestamptz not null default now()
);
create table public.em_messaging_audit (
 id uuid primary key default gen_random_uuid(), workspace_id uuid not null references public.workspaces(id),
 actor_id uuid not null references auth.users(id), message_id uuid references public.em_messages(id),
 action text not null, created_at timestamptz not null default now()
);

create function em_private.inbox_enabled(m uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.em_member_access a join public.em_community_settings s on s.community_id=a.community_id and s.workspace_id=a.workspace_id
 join public.members r on r.id=a.member_id and r.workspace_id=a.workspace_id and r.community_id=a.community_id
 join public.communities c on c.id=a.community_id and c.workspace_id=a.workspace_id and c.member_portal_enabled
 where a.member_id=m and a.status='granted' and a.user_id is not null and s.mode='invitation' and a.view_announcements and s.view_announcements)
$$;
create function em_private.destination(channel text,email text,phone text) returns text language sql immutable set search_path='' as $$
 select case when channel='email' and trim(email)~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then lower(trim(email))
 when channel in ('sms','whatsapp') and regexp_replace(phone,'[ ()-]','','g')~'^\+[1-9][0-9]{7,14}$' then regexp_replace(phone,'[ ()-]','','g') else null end
$$;
create function public.em_save_message(p_workspace uuid,p_message uuid,p_subject text,p_body text,p_channels text[],p_recipient_type text,p_recipients uuid[],p_action text,p_scheduled_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare mid uuid; m record; ch text; dest text; cid uuid; state text; can_inbox boolean; count_inbox integer:=0; old public.em_messages;
begin
 if not em_private.admin(p_workspace) then raise exception 'Workspace administrator permission required'; end if;
 if p_action is null or p_action not in ('draft','send','schedule') or p_recipient_type is null or p_recipient_type not in ('individual','community','workspace') then raise exception 'Invalid action or recipients'; end if;
 if p_body is null or length(trim(p_body)) not between 1 and 10000 or length(coalesce(p_subject,''))>200 then raise exception 'Invalid message length'; end if;
 if p_channels is null or cardinality(p_channels)=0 or not p_channels<@array['in_app','email','sms','whatsapp']::text[] or array_position(p_channels,null) is not null then raise exception 'Invalid channels'; end if;
 if 'email'=any(p_channels) and nullif(trim(p_subject),'') is null then raise exception 'Email requires a subject'; end if;
 if p_recipient_type<>'workspace' and coalesce(cardinality(p_recipients),0)=0 then raise exception 'Choose recipients'; end if;
 if array_position(p_recipients,null) is not null then raise exception 'Invalid recipient'; end if;
 if p_recipient_type='individual' and cardinality(p_recipients)<>1 then raise exception 'Choose one individual'; end if;
 if p_recipient_type='individual' and exists(select 1 from unnest(p_recipients) x where not exists(select 1 from public.members where id=x and workspace_id=p_workspace)) then raise exception 'Invalid workspace recipient'; end if;
 if p_recipient_type='community' and exists(select 1 from unnest(p_recipients) x where not exists(select 1 from public.communities where id=x and workspace_id=p_workspace)) then raise exception 'Invalid workspace community'; end if;
 if p_action='schedule' and (p_scheduled_at is null or p_scheduled_at<=now()) then raise exception 'Choose a future date'; end if;
 if p_message is not null then
   select * into strict old from public.em_messages where id=p_message and workspace_id=p_workspace for update;
   if old.status<>'draft' then raise exception 'This message has already been submitted; create a new message'; end if;
   mid:=old.id;
 end if;
 state:=case p_action when 'draft' then 'draft' when 'schedule' then 'scheduled' else 'delivery_unavailable' end;
 if mid is null then
   insert into public.em_messages(workspace_id,created_by,subject,body,channels,recipient_type,recipient_ids,status,scheduled_at)
   values(p_workspace,auth.uid(),coalesce(p_subject,''),trim(p_body),p_channels,p_recipient_type,coalesce(p_recipients,'{}'),state,p_scheduled_at) returning id into mid;
 else
   update public.em_messages set subject=coalesce(p_subject,''),body=trim(p_body),channels=p_channels,recipient_type=p_recipient_type,
   recipient_ids=coalesce(p_recipients,'{}'),status=state,scheduled_at=p_scheduled_at,updated_at=now() where id=mid;
 end if;
 if p_action='send' then
   for m in select r.* from public.members r where r.workspace_id=p_workspace and
     (p_recipient_type='workspace' or (p_recipient_type='individual' and r.id=any(p_recipients)) or (p_recipient_type='community' and r.community_id=any(p_recipients))) order by r.id loop
     -- Locks serialize recipient snapshot and access changes for each member.
     perform 1 from public.members where id=m.id for update;
     insert into public.em_conversations(workspace_id,community_id,member_id) values(p_workspace,m.community_id,m.id)
       on conflict(member_id) do update set updated_at=now() returning id into cid;
     can_inbox:='in_app'=any(p_channels) and em_private.inbox_enabled(m.id);
     insert into public.em_message_recipients(message_id,member_id,conversation_id,inbox) values(mid,m.id,cid,can_inbox);
     if can_inbox then count_inbox:=count_inbox+1; end if;
     foreach ch in array p_channels loop
       if ch='in_app' then
         if not can_inbox then continue; end if;
         select user_id::text into dest from public.em_member_access where member_id=m.id;
         state:='inbox_available';
       else
         dest:=em_private.destination(ch,m.email,m.phone);
         state:=case when dest is null then 'invalid_destination'
           when not exists(select 1 from public.em_channel_consent s where s.member_id=m.id and s.channel=ch and s.destination=dest and s.opted_in) then 'consent_required'
           -- A single opt-out at this destination suppresses the channel across duplicate records.
           when exists(select 1 from public.em_channel_consent s join public.members r on r.id=s.member_id where r.workspace_id=p_workspace and s.channel=ch and s.destination=dest and not s.opted_in) then 'opted_out'
           else 'unavailable' end;
         dest:=coalesce(dest,'invalid:'||m.id::text);
       end if;
       insert into public.em_deliveries(message_id,member_id,channel,destination,status) values(mid,m.id,ch,dest,state)
         on conflict(message_id,channel,destination) do update set status=case
           when excluded.status='opted_out' or public.em_deliveries.status='opted_out' then 'opted_out' else public.em_deliveries.status end;
     end loop;
   end loop;
   update public.em_messages set status=case when count_inbox>0 then 'published' else 'delivery_unavailable' end where id=mid;
 end if;
 insert into public.em_messaging_audit(workspace_id,actor_id,message_id,action) values(p_workspace,auth.uid(),mid,p_action);
 return jsonb_build_object('id',mid,'notice',case p_action when 'draft' then 'Draft saved.' when 'schedule' then 'Schedule saved. Delivery worker is not configured; this message will not send automatically.' else format('%s eligible member inboxes updated. External delivery is unavailable; no SMS, email or WhatsApp was sent.',count_inbox) end);
end $$;

create function public.em_reply(p_conversation uuid,p_body text) returns void language plpgsql security definer set search_path='' as $$
declare c public.em_conversations; leader boolean; begin
 select * into strict c from public.em_conversations where id=p_conversation;
 -- Same lock order as access revocation: after this transaction commits, fresh requests re-check permissions.
 perform 1 from public.members where id=c.member_id for update;
 leader:=em_private.manager(c.workspace_id,c.community_id);
 if not em_private.inbox_enabled(c.member_id) then raise exception 'Member inbox is unavailable'; end if;
 if not leader and not em_private.allowed(c.member_id,'can_reply') then raise exception 'Replies are not permitted'; end if;
 if nullif(trim(p_body),'') is null or length(p_body)>10000 then raise exception 'Invalid reply'; end if;
 insert into public.em_replies(conversation_id,sender_id,is_leader,body) values(c.id,auth.uid(),leader,trim(p_body));
 update public.em_conversations set updated_at=now() where id=c.id;
 insert into public.em_messaging_audit(workspace_id,actor_id,action) values(c.workspace_id,auth.uid(),case when leader then 'leader_reply' else 'member_reply' end);
end $$;
create function public.em_mark_conversation_read(p_conversation uuid) returns void language plpgsql security definer set search_path='' as $$
declare c public.em_conversations; begin
 select * into strict c from public.em_conversations where id=p_conversation;
 if not em_private.manager(c.workspace_id,c.community_id) and not em_private.allowed(c.member_id,'view_announcements') then raise exception 'Not authorized'; end if;
 insert into public.em_conversation_reads(conversation_id,user_id) values(c.id,auth.uid())
 on conflict(conversation_id,user_id) do update set last_read=now();
end $$;
-- Internal message projection. Caller-facing RPCs below always filter by community authority.
create function em_private.thread_rows() returns table(id uuid,conversation_id uuid,subject text,body text,is_leader boolean,sender_id uuid,created_at timestamptz)
 language sql stable security definer set search_path='' as $$
 select m.id,r.conversation_id,m.subject,m.body,true,m.created_by,m.created_at from public.em_message_recipients r
 join public.em_messages m on m.id=r.message_id where r.inbox and m.status='published'
 union all select r.id,r.conversation_id,''::text,r.body,r.is_leader,r.sender_id,r.created_at from public.em_replies r
$$;
create function public.em_messaging_overview(p_workspace uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; begin
 if not em_private.admin(p_workspace) then raise exception 'Workspace administrator permission required'; end if;
 select jsonb_build_object(
 'messages',coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at desc) from (select * from public.em_messages where workspace_id=p_workspace order by created_at desc limit 100) m),'[]'::jsonb),
 'conversations',coalesce((select jsonb_agg(to_jsonb(x) order by x.updated_at desc) from (
 select c.id,r.full_name member_name,c.updated_at,
 (select t.body from em_private.thread_rows() t where t.conversation_id=c.id order by t.created_at desc limit 1) preview,
 (select count(*) from em_private.thread_rows() t where t.conversation_id=c.id and t.sender_id<>auth.uid() and t.created_at>coalesce(rd.last_read,'epoch'::timestamptz)) unread
 from public.em_conversations c join public.members r on r.id=c.member_id
 left join public.em_conversation_reads rd on rd.conversation_id=c.id and rd.user_id=auth.uid()
 where c.workspace_id=p_workspace order by c.updated_at desc limit 100) x),'[]'::jsonb),
 'threads',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from (select t.* from em_private.thread_rows() t join public.em_conversations c on c.id=t.conversation_id where c.workspace_id=p_workspace order by t.created_at desc limit 500) x),'[]'::jsonb),
 'deliveries',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select d.id,d.channel,d.status,d.created_at,r.full_name member_name
 from public.em_deliveries d join public.em_messages m on m.id=d.message_id join public.members r on r.id=d.member_id where m.workspace_id=p_workspace order by d.created_at desc limit 200) x),'[]'::jsonb)
 ) into result; return result;
end $$;
create function public.em_member_portal() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 return jsonb_build_object(
 'communities',coalesce((select jsonb_agg(to_jsonb(x)) from (select distinct c.id,c.name,c.description,em_private.allowed(a.member_id,'can_reply') can_reply
 from public.em_member_access a join public.communities c on c.id=a.community_id where em_private.allowed(a.member_id,'view_info')) x),'[]'::jsonb),
 'conversations',coalesce((select jsonb_agg(to_jsonb(x) order by x.updated_at desc) from (select c.id,case when em_private.allowed(c.member_id,'view_info') then cm.name else 'Community conversation' end community_name,c.updated_at,em_private.allowed(c.member_id,'can_reply') can_reply,
 (select t.body from em_private.thread_rows() t where t.conversation_id=c.id order by t.created_at desc limit 1) preview,
 (select count(*) from em_private.thread_rows() t where t.conversation_id=c.id and t.sender_id<>auth.uid() and t.created_at>coalesce(rd.last_read,'epoch'::timestamptz)) unread
 from public.em_conversations c join public.communities cm on cm.id=c.community_id left join public.em_conversation_reads rd on rd.conversation_id=c.id and rd.user_id=auth.uid()
 where em_private.allowed(c.member_id,'view_announcements') order by c.updated_at desc limit 100) x),'[]'::jsonb),
 'activities',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select l.id,l.action,l.created_at from public.em_access_audit l where em_private.allowed(l.member_id,'view_activities') order by l.created_at desc limit 50) x),'[]'::jsonb),
 'threads',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from (select t.id,t.conversation_id,t.subject,t.body,t.is_leader,t.created_at
 from em_private.thread_rows() t join public.em_conversations c on c.id=t.conversation_id where em_private.allowed(c.member_id,'view_announcements') order by t.created_at desc limit 500) x),'[]'::jsonb)
 );
end $$;

-- Keyset pagination keeps full conversation history available without unbounded client reads.
create function public.em_conversation_thread(p_conversation uuid,p_before_time timestamptz default null,p_before_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c public.em_conversations; items jsonb; cursor_row jsonb; more boolean;
begin
 select * into strict c from public.em_conversations where id=p_conversation;
 if not em_private.manager(c.workspace_id,c.community_id) and not em_private.allowed(c.member_id,'view_announcements') then raise exception 'Not authorized'; end if;
 with batch as (
   select t.id,t.conversation_id,t.subject,t.body,t.is_leader,t.created_at from em_private.thread_rows() t
   where t.conversation_id=c.id and (p_before_time is null or (t.created_at,t.id)<(p_before_time,p_before_id))
   order by t.created_at desc,t.id desc limit 51
 ), visible as (select * from batch order by created_at desc,id desc limit 50)
 select coalesce((select jsonb_agg(to_jsonb(v) order by v.created_at,v.id) from visible v),'[]'::jsonb),
   (select to_jsonb(v) from visible v order by v.created_at,v.id limit 1),
   (select count(*)>50 from batch) into items,cursor_row,more;
 return jsonb_build_object('items',items,'cursor',cursor_row,'has_more',more);
end $$;

-- Access audit is separate to preserve the existing activity_logs schema.
create function public.em_feature_activity(p_workspace uuid,p_community uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not em_private.admin(p_workspace) then raise exception 'Not authorized'; end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
 select id,workspace_id,community_id,actor_id,'member_access'::text entity_type,member_id entity_id,action,created_at from public.em_access_audit
 where workspace_id=p_workspace and (p_community is null or community_id=p_community)
 union all select id,workspace_id,null::uuid,actor_id,'message'::text,message_id,action,created_at from public.em_messaging_audit
 where workspace_id=p_workspace and p_community is null order by created_at desc limit 100) x),'[]'::jsonb);
end $$;

-- RLS applies even when tables are requested directly through PostgREST.
do $$ declare t text; begin
 foreach t in array array['em_messages','em_conversations','em_message_recipients','em_deliveries','em_channel_consent','em_replies','em_conversation_reads','em_message_templates','em_messaging_audit'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon, authenticated',t);
 end loop;
end $$;
-- Use RPCs for reads as well: direct tables expose neither member destinations nor inbox history.
revoke all on all functions in schema em_private from public;
-- Private helpers used by RLS are executable but their schema is NOT an exposed API schema.
grant execute on function em_private.admin(uuid),em_private.manager(uuid,uuid),em_private.allowed(uuid,text) to authenticated;
do $$ declare r record; begin
 for r in select p.oid::regprocedure f from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'
 and p.proname in ('em_save_message','em_reply','em_mark_conversation_read','em_messaging_overview','em_member_portal','em_feature_activity','em_conversation_thread') loop
 execute format('revoke all on function %s from public, anon',r.f);
 execute format('grant execute on function %s to authenticated',r.f);
 end loop;
end $$;


-- Abort rather than committing a partially prepared feature schema.
do $$ begin
 if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='public' and c.relname in ('em_community_settings','em_member_access','em_invitations','em_access_audit','em_messages','em_conversations','em_message_recipients','em_deliveries','em_channel_consent','em_replies','em_conversation_reads','em_message_templates','em_messaging_audit') and c.relkind='r' and c.relrowsecurity)<>13 then
   raise exception 'Expected 13 new feature tables with RLS enabled';
 end if;
end $$;
commit;

-- Final result contains readiness metadata only, never member records or tokens.
select
 (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('em_community_settings','em_member_access','em_invitations','em_access_audit','em_messages','em_conversations','em_message_recipients','em_deliveries','em_channel_consent','em_replies','em_conversation_reads','em_message_templates','em_messaging_audit') and c.relkind='r') as feature_tables,
 (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('em_community_settings','em_member_access','em_invitations','em_access_audit','em_messages','em_conversations','em_message_recipients','em_deliveries','em_channel_consent','em_replies','em_conversation_reads','em_message_templates','em_messaging_audit') and c.relkind='r' and c.relrowsecurity) as feature_tables_with_rls,
 to_regprocedure('public.em_accept_invitation(text)') is not null as member_access_rpc_ready,
 to_regprocedure('public.em_messaging_overview(uuid)') is not null as messaging_rpc_ready;
