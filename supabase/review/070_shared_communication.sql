-- Apply once after 050/060. Independent of deferred external-delivery migration 040.
-- Existing inboxes and private replies are preserved.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
create table public.em_shared_messages (
 id uuid primary key default gen_random_uuid(),
 community_id uuid not null references public.communities(id),
 group_id uuid references public.groups(id),
 parent_id uuid references public.em_shared_messages(id),
 sender_id uuid not null references auth.users(id),
 is_leader boolean not null,
 subject text not null default '' check(length(subject)<=200),
 body text not null check(length(trim(body)) between 1 and 10000),
 legacy_message_id uuid references public.em_messages(id),
 created_at timestamptz not null default now()
);
create unique index em_shared_legacy_community on public.em_shared_messages(legacy_message_id) where group_id is null and legacy_message_id is not null;
create unique index em_shared_legacy_group on public.em_shared_messages(legacy_message_id,group_id) where group_id is not null and legacy_message_id is not null;
create index em_shared_channel_history on public.em_shared_messages(community_id,group_id,created_at desc,id desc);
create table public.em_shared_reads (
 user_id uuid not null references auth.users(id),
 community_id uuid not null references public.communities(id),
 group_id uuid references public.groups(id),
 channel_key text generated always as (coalesce(group_id::text,'community')) stored,
 last_read timestamptz not null,
 primary key(user_id,community_id,channel_key)
);
alter table public.em_shared_messages enable row level security;
alter table public.em_shared_reads enable row level security;
revoke all on public.em_shared_messages,public.em_shared_reads from public,anon,authenticated;

create function em_private.shared_allowed(c uuid,g uuid,reply boolean default false) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.communities where id=c)
 and (g is null or exists(select 1 from public.groups where id=g and community_id=c and archived_at is null))
 and (em_private.manage_community(c) or exists(
 select 1 from public.em_member_access a join public.members m on m.id=a.member_id
 join auth.users u on u.id=a.user_id and u.email_confirmed_at is not null
 where a.community_id=c and m.community_id=c and a.workspace_id=m.workspace_id and a.user_id=auth.uid()
 and em_private.allowed(m.id,case when reply then 'can_reply' else 'view_announcements' end)
 and (g is null or exists(select 1 from public.group_members gm where gm.member_id=m.id and gm.group_id=g and gm.workspace_id=m.workspace_id))))
$$;
revoke all on function em_private.shared_allowed(uuid,uuid,boolean) from public,anon,authenticated;

-- Protect scope even for future privileged imports. No cross-channel replies.
create function em_private.validate_shared_message() returns trigger language plpgsql set search_path='' as $$
begin
 if new.group_id is not null and not exists(select 1 from public.groups g where g.id=new.group_id and g.community_id=new.community_id) then raise exception 'Group does not belong to this community'; end if;
 if new.parent_id is not null and not exists(select 1 from public.em_shared_messages p where p.id=new.parent_id and p.parent_id is null and p.community_id=new.community_id and p.group_id is not distinct from new.group_id) then raise exception 'Reply must belong to a post in the same channel'; end if;
 if tg_op='UPDATE' and (new.community_id,new.group_id,new.parent_id,new.sender_id) is distinct from (old.community_id,old.group_id,old.parent_id,old.sender_id) then raise exception 'Message scope cannot be changed'; end if;
 return new;
end $$;
revoke all on function em_private.validate_shared_message() from public,anon,authenticated;
create trigger em_validate_shared_message before insert or update on public.em_shared_messages for each row execute function em_private.validate_shared_message();

-- Only published, explicitly scoped broadcasts become shared history. Private
-- member audiences, drafts, failed sends and all old inbox replies stay private.
insert into public.em_shared_messages(community_id,sender_id,is_leader,subject,body,legacy_message_id,created_at)
 select community_id,created_by,true,subject,body,id,created_at from public.em_messages
 where status='published' and community_id is not null and audience_type='community' and length(trim(body)) between 1 and 10000;
insert into public.em_shared_messages(community_id,group_id,sender_id,is_leader,subject,body,legacy_message_id,created_at)
 select m.community_id,g.id,m.created_by,true,m.subject,m.body,m.id,m.created_at
 from public.em_messages m join public.groups g on g.community_id=m.community_id and g.id=any(m.audience_ids)
 where m.status='published' and m.audience_type='groups' and length(trim(m.body)) between 1 and 10000;

create function public.em_shared_channels(p_community uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; begin
 if not em_private.shared_allowed(p_community,null,false) then raise exception 'Not authorized'; end if;
 select jsonb_build_object('community',jsonb_build_object('id',c.id,'name',c.name,
 'can_post',em_private.manage_community(c.id),'can_reply',em_private.shared_allowed(c.id,null,true),
 'preview',(select body from public.em_shared_messages where community_id=c.id and group_id is null order by created_at desc,id desc limit 1),
 'updated_at',(select max(created_at) from public.em_shared_messages where community_id=c.id and group_id is null),
 'unread',(select count(*) from public.em_shared_messages m where m.community_id=c.id and m.group_id is null and m.sender_id<>auth.uid() and m.created_at>coalesce((select last_read from public.em_shared_reads where user_id=auth.uid() and community_id=c.id and group_id is null),'epoch'::timestamptz))),
 'groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,
 'can_post',em_private.manage_community(c.id),'can_reply',em_private.shared_allowed(c.id,g.id,true),
 'preview',(select body from public.em_shared_messages where community_id=c.id and group_id=g.id order by created_at desc,id desc limit 1),
 'updated_at',(select max(created_at) from public.em_shared_messages where community_id=c.id and group_id=g.id),
 'unread',(select count(*) from public.em_shared_messages m where m.community_id=c.id and m.group_id=g.id and m.sender_id<>auth.uid() and m.created_at>coalesce((select last_read from public.em_shared_reads where user_id=auth.uid() and community_id=c.id and group_id=g.id),'epoch'::timestamptz))) order by g.name,g.id)
 from public.groups g where g.community_id=c.id and g.archived_at is null and em_private.shared_allowed(c.id,g.id,false)),'[]'::jsonb)) into result
 from public.communities c where c.id=p_community;
 return result;
end $$;

create function public.em_shared_thread(p_community uuid,p_group uuid default null,p_before_time timestamptz default null,p_before_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare items jsonb; more boolean; begin
 if not em_private.shared_allowed(p_community,p_group,false) then raise exception 'Not authorized'; end if;
 if (p_before_time is null)<>(p_before_id is null) then raise exception 'Invalid history cursor'; end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at,x.id),'[]'::jsonb) into items from (
 select m.id,m.parent_id,m.subject,m.body,m.created_at,m.is_leader,m.sender_id=auth.uid() as own,
 case when m.is_leader then c.name else coalesce(nullif(p.display_name,''),'Member') end as sender_name,
 parent.subject as parent_subject,left(parent.body,120) as parent_preview
 from public.em_shared_messages m join public.communities c on c.id=m.community_id
 left join public.em_profiles p on p.user_id=m.sender_id left join public.em_shared_messages parent on parent.id=m.parent_id
 where m.community_id=p_community and m.group_id is not distinct from p_group
 and (p_before_time is null or (m.created_at,m.id)<(p_before_time,p_before_id)) order by m.created_at desc,m.id desc limit 41) x;
 more:=jsonb_array_length(items)>40;
 if more then items:=items-0; end if;
 return jsonb_build_object('items',items,'has_more',more,'cursor',case when jsonb_array_length(items)>0 then jsonb_build_object('created_at',items->0->>'created_at','id',items->0->>'id') else null end,
 'can_post',em_private.manage_community(p_community),'can_reply',em_private.shared_allowed(p_community,p_group,true),'as_of',now());
end $$;

create function public.em_shared_post(p_community uuid,p_group uuid,p_subject text,p_body text,p_parent uuid default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare mid uuid; manager boolean; begin
 if auth.uid() is null then raise exception 'Not authorized'; end if;
 perform 1 from public.communities where id=p_community for update;
 -- Serialize member revocation/archive against member replies.
 perform m.id from public.members m join public.em_member_access a on a.member_id=m.id where m.community_id=p_community and a.user_id=auth.uid() order by m.id for update of m,a;
 manager:=em_private.manage_community(p_community);
 if not em_private.shared_allowed(p_community,p_group,false) or (p_parent is null and not manager) or (p_parent is not null and not em_private.shared_allowed(p_community,p_group,true)) then raise exception 'Not authorized'; end if;
 if p_body is null or length(trim(p_body)) not between 1 and 10000 or length(coalesce(p_subject,''))>200 then raise exception 'Enter a message of 1 to 10000 characters and a subject up to 200 characters'; end if;
 if p_parent is not null and not exists(select 1 from public.em_shared_messages where id=p_parent and parent_id is null and community_id=p_community and group_id is not distinct from p_group) then raise exception 'Reply must belong to this channel'; end if;
 insert into public.em_shared_messages(community_id,group_id,parent_id,sender_id,is_leader,subject,body)
 values(p_community,p_group,p_parent,auth.uid(),manager,case when p_parent is null then coalesce(trim(p_subject),'') else '' end,trim(p_body)) returning id into mid;
 return mid;
end $$;

-- Activity announcements follow the same shared/private audience boundaries.
create or replace function public.em_announce_activity(p_kind text,p_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare c uuid; title text; body text; audience text; ids uuid[]; state text; g uuid; mid uuid; posted uuid[]:='{}'; begin
 if p_kind='event' then
 select community_id,e.title,description||E'\nWhen: '||starts_at::text||E'\nLocation: '||location,e.audience,audience_ids,status into strict c,title,body,audience,ids,state from public.em_events e where id=p_id;
 elsif p_kind='poll' then
 select community_id,question,'A new community poll is ready. Open Activities to vote.',p.audience,audience_ids,status into strict c,title,body,audience,ids,state from public.em_polls p where id=p_id;
 else raise exception 'Invalid activity type'; end if;
 if not em_private.manage_community(c) or state<>'published' then raise exception 'Publish an authorized activity first'; end if;
 if audience='members' then return public.em_community_message(c,title,body,audience,ids,'send'); end if;
 if not em_private.validate_audience(c,audience,ids) then raise exception 'Invalid activity audience'; end if;
 if audience='community' then
 mid:=public.em_shared_post(c,null,title,body,null); posted:=array_append(posted,mid);
 elsif audience='groups' then
 for g in select id from public.groups where community_id=c and id=any(ids) and archived_at is null order by id loop
  mid:=public.em_shared_post(c,g,title,body,null); posted:=array_append(posted,mid);
 end loop;
 else raise exception 'Invalid activity audience'; end if;
 if cardinality(posted)=0 then raise exception 'No active channels match this audience'; end if;
 return jsonb_build_object('id',posted[1],'ids',posted,'notice','Announcement posted to the shared channel.');
end $$;

create function public.em_shared_mark_read(p_community uuid,p_group uuid,p_seen_at timestamptz) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not em_private.shared_allowed(p_community,p_group,false) then raise exception 'Not authorized'; end if;
 if p_seen_at is null then raise exception 'Read timestamp required'; end if;
 insert into public.em_shared_reads(user_id,community_id,group_id,last_read) values(auth.uid(),p_community,p_group,least(p_seen_at,now()))
 on conflict(user_id,community_id,channel_key) do update set last_read=greatest(public.em_shared_reads.last_read,excluded.last_read);
end $$;
revoke all on function public.em_shared_channels(uuid),public.em_shared_thread(uuid,uuid,timestamptz,uuid),public.em_shared_post(uuid,uuid,text,text,uuid),public.em_shared_mark_read(uuid,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.em_shared_channels(uuid),public.em_shared_thread(uuid,uuid,timestamptz,uuid),public.em_shared_post(uuid,uuid,text,text,uuid),public.em_shared_mark_read(uuid,uuid,timestamptz) to authenticated;
commit;
