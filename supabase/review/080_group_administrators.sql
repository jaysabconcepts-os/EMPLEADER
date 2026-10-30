-- Apply once after 070. No automatic elevation of legacy Group Leader labels.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
create table public.em_group_administrators (
 membership_id uuid primary key references public.group_members(id) on delete cascade,
 granted_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
alter table public.em_group_administrators enable row level security;
revoke all on public.em_group_administrators from public,anon,authenticated;

create function em_private.group_admin(c uuid,g uuid) returns boolean language sql stable security definer set search_path='' as $$
 select g is not null and exists(select 1 from public.em_group_administrators admin
 join public.group_members gm on gm.id=admin.membership_id
 join public.groups grp on grp.id=gm.group_id and grp.community_id=c and grp.workspace_id=gm.workspace_id and grp.archived_at is null
 join public.members m on m.id=gm.member_id and m.community_id=c and m.workspace_id=gm.workspace_id and m.archived_at is null
 join public.em_member_access a on a.member_id=m.id and a.community_id=c and a.workspace_id=m.workspace_id
 join auth.users u on u.id=a.user_id and u.email_confirmed_at is not null
 where gm.group_id=g and a.user_id=auth.uid() and a.status='granted' and em_private.allowed(m.id,'view_announcements'))
$$;
create function em_private.shared_can_post(c uuid,g uuid) returns boolean language sql stable security definer set search_path='' as $$
 select em_private.manage_community(c) or em_private.group_admin(c,g)
$$;
revoke all on function em_private.group_admin(uuid,uuid),em_private.shared_can_post(uuid,uuid) from public,anon,authenticated;

create function public.em_group_admins(p_group uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c uuid; begin
 select community_id into strict c from public.groups where id=p_group and archived_at is null;
 if not em_private.manage_community(c) then raise exception 'Not authorized'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('member_id',m.id,'name',m.full_name,
 'assigned',exists(select 1 from public.em_group_administrators admin where admin.membership_id=gm.id),
 'message_access',coalesce(em_private.inbox_enabled(m.id) and u.email_confirmed_at is not null,false),
 'can_assign',coalesce(a.status='granted' and u.email_confirmed_at is not null,false)) order by m.full_name,m.id)
 from public.group_members gm join public.members m on m.id=gm.member_id and m.archived_at is null and m.community_id=c
 left join public.em_member_access a on a.member_id=m.id left join auth.users u on u.id=a.user_id
 where gm.group_id=p_group),'[]'::jsonb);
end $$;
create function public.em_set_group_admin(p_group uuid,p_member uuid,p_enabled boolean) returns void language plpgsql security definer set search_path='' as $$
declare c uuid; w uuid; membership uuid; begin
 select community_id,workspace_id into strict c,w from public.groups where id=p_group and archived_at is null;
 perform 1 from public.communities where id=c for update;
 if not em_private.manage_community(c) then raise exception 'Not authorized'; end if;
 if p_enabled is null then raise exception 'Choose grant or revoke'; end if;
 perform 1 from public.members where id=p_member and community_id=c and archived_at is null for update;
 select gm.id into membership from public.group_members gm join public.members m on m.id=gm.member_id and m.community_id=c and m.workspace_id=w and m.archived_at is null where gm.group_id=p_group and gm.member_id=p_member and gm.workspace_id=w for update of gm;
 if membership is null then raise exception 'Choose a current member of this group'; end if;
 if p_enabled then
  if not exists(select 1 from public.em_member_access a join auth.users u on u.id=a.user_id and u.email_confirmed_at is not null where a.member_id=p_member and a.community_id=c and a.workspace_id=w and a.status='granted') then raise exception 'Member needs a verified linked account with granted portal access'; end if;
  insert into public.em_group_administrators(membership_id,granted_by) values(membership,auth.uid()) on conflict do nothing;
 else delete from public.em_group_administrators where membership_id=membership; end if;
 insert into public.em_access_audit(workspace_id,community_id,member_id,actor_id,action) values(w,c,p_member,auth.uid(),case when p_enabled then 'group_admin_granted:' else 'group_admin_revoked:' end || p_group::text);
end $$;
revoke all on function public.em_group_admins(uuid),public.em_set_group_admin(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.em_group_admins(uuid),public.em_set_group_admin(uuid,uuid,boolean) to authenticated;

create or replace function em_private.shared_allowed(c uuid,g uuid,reply boolean default false) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.communities where id=c)
 and (g is null or exists(select 1 from public.groups where id=g and community_id=c and archived_at is null))
 and (em_private.manage_community(c) or em_private.group_admin(c,g) or exists(
 select 1 from public.em_member_access a join public.members m on m.id=a.member_id
 join auth.users u on u.id=a.user_id and u.email_confirmed_at is not null
 where a.community_id=c and m.community_id=c and a.workspace_id=m.workspace_id and a.user_id=auth.uid()
 and em_private.allowed(m.id,case when reply then 'can_reply' else 'view_announcements' end)
 and (g is null or exists(select 1 from public.group_members gm where gm.member_id=m.id and gm.group_id=g and gm.workspace_id=m.workspace_id))))
$$;

create or replace function public.em_shared_channels(p_community uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; begin
 if not em_private.shared_allowed(p_community,null,false) then raise exception 'Not authorized'; end if;
 select jsonb_build_object('community',jsonb_build_object('id',c.id,'name',c.name,
 'can_post',em_private.manage_community(c.id),'can_reply',em_private.shared_allowed(c.id,null,true),
 'preview',(select body from public.em_shared_messages where community_id=c.id and group_id is null order by created_at desc,id desc limit 1),
 'updated_at',(select max(created_at) from public.em_shared_messages where community_id=c.id and group_id is null),
 'unread',(select count(*) from public.em_shared_messages m where m.community_id=c.id and m.group_id is null and m.sender_id<>auth.uid() and m.created_at>coalesce((select last_read from public.em_shared_reads where user_id=auth.uid() and community_id=c.id and group_id is null),'epoch'::timestamptz))),
 'groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,
 'can_post',em_private.shared_can_post(c.id,g.id),'group_admin',em_private.group_admin(c.id,g.id),'can_reply',em_private.shared_allowed(c.id,g.id,true),
 'preview',(select body from public.em_shared_messages where community_id=c.id and group_id=g.id order by created_at desc,id desc limit 1),
 'updated_at',(select max(created_at) from public.em_shared_messages where community_id=c.id and group_id=g.id),
 'unread',(select count(*) from public.em_shared_messages m where m.community_id=c.id and m.group_id=g.id and m.sender_id<>auth.uid() and m.created_at>coalesce((select last_read from public.em_shared_reads where user_id=auth.uid() and community_id=c.id and group_id=g.id),'epoch'::timestamptz))) order by g.name,g.id)
 from public.groups g where g.community_id=c.id and g.archived_at is null and em_private.shared_allowed(c.id,g.id,false)),'[]'::jsonb)) into result
 from public.communities c where c.id=p_community;
 return result;
end $$;

create or replace function public.em_shared_thread(p_community uuid,p_group uuid default null,p_before_time timestamptz default null,p_before_id uuid default null) returns jsonb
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
 'can_post',em_private.shared_can_post(p_community,p_group),'can_reply',em_private.shared_allowed(p_community,p_group,true),'as_of',now());
end $$;

create or replace function public.em_shared_post(p_community uuid,p_group uuid,p_subject text,p_body text,p_parent uuid default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare mid uuid; manager boolean; begin
 if auth.uid() is null then raise exception 'Not authorized'; end if;
 perform 1 from public.communities where id=p_community for update;
 -- Serialize member revocation/archive against member replies.
 perform m.id from public.members m join public.em_member_access a on a.member_id=m.id where m.community_id=p_community and a.user_id=auth.uid() order by m.id for update of m,a;
 perform gm.id from public.group_members gm join public.em_member_access a on a.member_id=gm.member_id where gm.group_id=p_group and a.user_id=auth.uid() order by gm.id for update of gm;
 manager:=em_private.shared_can_post(p_community,p_group);
 if not em_private.shared_allowed(p_community,p_group,false) or (p_parent is null and not manager) or (p_parent is not null and not em_private.shared_allowed(p_community,p_group,true)) then raise exception 'Not authorized'; end if;
 if p_body is null or length(trim(p_body)) not between 1 and 10000 or length(coalesce(p_subject,''))>200 then raise exception 'Enter a message of 1 to 10000 characters and a subject up to 200 characters'; end if;
 if p_parent is not null and not exists(select 1 from public.em_shared_messages where id=p_parent and parent_id is null and community_id=p_community and group_id is not distinct from p_group) then raise exception 'Reply must belong to this channel'; end if;
 insert into public.em_shared_messages(community_id,group_id,parent_id,sender_id,is_leader,subject,body)
 values(p_community,p_group,p_parent,auth.uid(),manager,case when p_parent is null then coalesce(trim(p_subject),'') else '' end,trim(p_body)) returning id into mid;
 return mid;
end $$;
commit;
