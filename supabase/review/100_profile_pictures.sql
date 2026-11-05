-- Apply once after 090. Own-account picture writes; message reads retain existing checks.
begin;
set local lock_timeout='5s';
create table public.em_profile_pictures (
 user_id uuid primary key references auth.users(id) on delete cascade,
 image text not null check(length(image)<=2097200),
 check(image ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$'),
 check(octet_length(decode(split_part(image,',',2),'base64'))<=1572864)
);
alter table public.em_profile_pictures enable row level security;
revoke all on public.em_profile_pictures from public,anon,authenticated;
create function public.em_set_profile_picture(p_image text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Not authorized'; end if;
 if p_image is null then delete from public.em_profile_pictures where user_id=auth.uid();
 else insert into public.em_profile_pictures values(auth.uid(),p_image) on conflict(user_id) do update set image=excluded.image; end if;
end $$;
revoke all on function public.em_set_profile_picture(text) from public,anon,authenticated;
grant execute on function public.em_set_profile_picture(text) to authenticated;

create or replace function public.em_account_context() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('version',2,'profile',jsonb_build_object('image',(select image from public.em_profile_pictures where user_id=auth.uid()),'email',u.email,'name',coalesce(nullif(p.display_name,''),nullif(u.raw_user_meta_data->>'full_name',''),split_part(u.email,'@',1))),
 'communities',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
 select c.id,c.workspace_id,c.name,c.description,c.member_portal_enabled,c.created_at,m.role from public.communities c join public.em_community_memberships m on m.community_id=c.id where m.user_id=auth.uid()
 union all
 select c.id,c.workspace_id,case when bool_or(em_private.allowed(a.member_id,'view_info')) then c.name else 'Your community' end,
 case when bool_or(em_private.allowed(a.member_id,'view_info')) then c.description else null end,c.member_portal_enabled,c.created_at,'member'::text
 from public.communities c join public.em_member_access a on a.community_id=c.id where a.user_id=auth.uid() and not exists(select 1 from public.em_community_memberships m where m.community_id=c.id and m.user_id=auth.uid())
 and (em_private.allowed(a.member_id,'view_info') or em_private.allowed(a.member_id,'view_announcements') or em_private.allowed(a.member_id,'view_activities')) group by c.id
 ) x),'[]'::jsonb)) from auth.users u left join public.em_profiles p on p.user_id=u.id where u.id=auth.uid()
$$;

create or replace function public.em_shared_thread(p_community uuid,p_group uuid default null,p_before_time timestamptz default null,p_before_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare items jsonb; more boolean; begin
 if not em_private.shared_allowed(p_community,p_group,false) then raise exception 'Not authorized'; end if;
 if (p_before_time is null)<>(p_before_id is null) then raise exception 'Invalid history cursor'; end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at,x.id),'[]'::jsonb) into items from (
 select (select image from public.em_profile_pictures where user_id=m.sender_id) as sender_image,m.id,m.parent_id,m.subject,m.body,m.created_at,m.is_leader,m.sender_id=auth.uid() as own,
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

create or replace function public.em_conversation_thread(p_conversation uuid,p_before_time timestamptz default null,p_before_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c public.em_conversations; items jsonb; cursor_row jsonb; more boolean;
begin
 select * into strict c from public.em_conversations where id=p_conversation;
 if not em_private.manager(c.workspace_id,c.community_id) and not em_private.allowed(c.member_id,'view_announcements') then raise exception 'Not authorized'; end if;
 with batch as (
   select t.id,t.conversation_id,t.subject,t.body,t.is_leader,t.created_at,
   (select image from public.em_profile_pictures where user_id=t.sender_id) as sender_image,
   coalesce((select nullif(display_name,'') from public.em_profiles where user_id=t.sender_id),'Member') as sender_name from em_private.thread_rows() t
   where t.conversation_id=c.id and (p_before_time is null or (t.created_at,t.id)<(p_before_time,p_before_id))
   order by t.created_at desc,t.id desc limit 51
 ), visible as (select * from batch order by created_at desc,id desc limit 50)
 select coalesce((select jsonb_agg(to_jsonb(v) order by v.created_at,v.id) from visible v),'[]'::jsonb),
   (select to_jsonb(v) from visible v order by v.created_at,v.id limit 1),
   (select count(*)>50 from batch) into items,cursor_row,more;
 return jsonb_build_object('items',items,'cursor',cursor_row,'has_more',more);
end $$;

create or replace function public.em_community_inbox(p_community uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare manager boolean:=em_private.manage_community(p_community); begin
 if not manager and not em_private.in_audience(p_community,'community','{}','view_announcements') then raise exception 'Not authorized'; end if;
 return jsonb_build_object('conversations',coalesce((select jsonb_agg(to_jsonb(x) order by x.updated_at desc) from (
 select (select pic.image from public.em_member_access a join auth.users u on u.id=a.user_id and u.email_confirmed_at is not null join public.em_profile_pictures pic on pic.user_id=a.user_id where a.member_id=c.member_id and a.status='granted') as member_image,c.id,case when manager then m.full_name else 'Community team' end member_name,c.updated_at,
 (manager or em_private.allowed(c.member_id,'can_reply')) can_reply,
 (select t.body from em_private.thread_rows() t where t.conversation_id=c.id order by t.created_at desc limit 1) preview,
 (select count(*) from em_private.thread_rows() t where t.conversation_id=c.id and t.sender_id<>auth.uid() and t.created_at>coalesce(rd.last_read,'epoch'::timestamptz)) unread
 from public.em_conversations c join public.members m on m.id=c.member_id left join public.em_conversation_reads rd on rd.conversation_id=c.id and rd.user_id=auth.uid()
 where c.community_id=p_community and (manager or em_private.allowed(c.member_id,'view_announcements')) order by c.updated_at desc limit 100) x),'[]'::jsonb),
 'messages',case when manager then coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select m.id,m.subject,m.body,m.status,m.created_at,m.community_id,m.scheduled_at,m.audience_type,m.audience_ids from public.em_messages m where m.community_id=p_community or exists(select 1 from public.em_message_recipients r join public.members t on t.id=r.member_id where r.message_id=m.id and t.community_id=p_community) or (m.recipient_type='community' and p_community=any(m.recipient_ids)) or (m.recipient_type='workspace' and public.em_is_workspace_owner(m.workspace_id) and exists(select 1 from public.communities c where c.id=p_community and c.workspace_id=m.workspace_id)) order by m.created_at desc limit 100) x),'[]'::jsonb) else '[]'::jsonb end);
end $$;
notify pgrst,'reload schema';
commit;
