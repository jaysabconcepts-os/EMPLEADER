-- REVIEWED SOURCE: not applied live. Local PostgreSQL integration tests passed.
-- Live rollout authorization received; use generated 010_live_rollout.sql for atomic application.
begin;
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
commit;
