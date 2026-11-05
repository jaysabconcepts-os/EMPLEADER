-- Additive production support. Existing content is retained; no records deleted.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
alter table public.em_shared_messages add column archived_at timestamptz;
alter table public.em_shared_messages add column updated_at timestamptz;
alter table public.em_events add column archived_at timestamptz;
alter table public.em_polls add column archived_at timestamptz;
alter table public.em_messages add column archived_at timestamptz;
alter table public.em_activity_notifications add column archived_at timestamptz;
alter table public.em_followups add column archived_at timestamptz;
create index em_live_shared_history on public.em_shared_messages(community_id,group_id,created_at desc,id desc) where archived_at is null;
create table public.em_post_revisions (
 id uuid primary key default gen_random_uuid(),post_id uuid not null references public.em_shared_messages(id),
 actor_id uuid not null references auth.users(id),subject text not null,body text not null,
 action text not null check(action in ('edit','archive')),created_at timestamptz not null default now()
);
alter table public.em_post_revisions enable row level security;
revoke all on public.em_post_revisions from public,anon,authenticated;


create or replace function public.em_shared_channels(p_community uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; begin
 if not em_private.shared_allowed(p_community,null,false) then raise exception 'Not authorized'; end if;
 select jsonb_build_object('community',jsonb_build_object('id',c.id,'name',c.name,
 'can_post',em_private.manage_community(c.id),'can_reply',em_private.shared_allowed(c.id,null,true),
 'preview',(select body from public.em_shared_messages where archived_at is null and community_id=c.id and group_id is null order by created_at desc,id desc limit 1),
 'updated_at',(select max(created_at) from public.em_shared_messages where archived_at is null and community_id=c.id and group_id is null),
 'unread',(select count(*) from public.em_shared_messages m where m.archived_at is null and m.community_id=c.id and m.group_id is null and m.sender_id<>auth.uid() and m.created_at>coalesce((select last_read from public.em_shared_reads where user_id=auth.uid() and community_id=c.id and group_id is null),'epoch'::timestamptz))),
 'groups',coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,
 'can_post',em_private.shared_can_post(c.id,g.id),'group_admin',em_private.group_admin(c.id,g.id),'can_reply',em_private.shared_allowed(c.id,g.id,true),
 'preview',(select body from public.em_shared_messages where archived_at is null and community_id=c.id and group_id=g.id order by created_at desc,id desc limit 1),
 'updated_at',(select max(created_at) from public.em_shared_messages where archived_at is null and community_id=c.id and group_id=g.id),
 'unread',(select count(*) from public.em_shared_messages m where m.archived_at is null and m.community_id=c.id and m.group_id=g.id and m.sender_id<>auth.uid() and m.created_at>coalesce((select last_read from public.em_shared_reads where user_id=auth.uid() and community_id=c.id and group_id=g.id),'epoch'::timestamptz))) order by g.name,g.id)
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
 select (select image from public.em_profile_pictures where user_id=m.sender_id) as sender_image,m.id,m.parent_id,m.updated_at,((m.sender_id=auth.uid() and em_private.shared_allowed(p_community,p_group,true)) or em_private.shared_can_post(p_community,p_group)) and m.legacy_message_id is null as can_edit,m.subject,m.body,m.created_at,m.is_leader,m.sender_id=auth.uid() as own,
 coalesce(nullif(p.display_name,''),(select a_m.full_name from public.members a_m join public.em_member_access a on a.member_id=a_m.id where a.user_id=m.sender_id and a.community_id=m.community_id and a_m.archived_at is null order by a_m.id limit 1),case when m.is_leader then c.name else 'Member' end) as sender_name,
 parent.subject as parent_subject,left(parent.body,120) as parent_preview
 from public.em_shared_messages m join public.communities c on c.id=m.community_id
 left join public.em_profiles p on p.user_id=m.sender_id left join public.em_shared_messages parent on parent.id=m.parent_id and parent.archived_at is null
 where m.archived_at is null and m.community_id=p_community and m.group_id is not distinct from p_group
 and (p_before_time is null or (m.created_at,m.id)<(p_before_time,p_before_id)) order by m.created_at desc,m.id desc limit 41) x;
 more:=jsonb_array_length(items)>40;
 if more then items:=items-0; end if;
 return jsonb_build_object('items',items,'has_more',more,'cursor',case when jsonb_array_length(items)>0 then jsonb_build_object('created_at',items->0->>'created_at','id',items->0->>'id') else null end,
 'can_post',em_private.shared_can_post(p_community,p_group),'can_reply',em_private.shared_allowed(p_community,p_group,true),'as_of',now(),'archived_ids',coalesce((select jsonb_agg(id) from public.em_shared_messages where community_id=p_community and group_id is not distinct from p_group and archived_at is not null),'[]'::jsonb));
end $$;

create or replace function em_private.thread_rows() returns table(id uuid,conversation_id uuid,subject text,body text,is_leader boolean,sender_id uuid,created_at timestamptz)
 language sql stable security definer set search_path='' as $$
 select m.id,r.conversation_id,m.subject,m.body,true,m.created_by,m.created_at from public.em_message_recipients r
 join public.em_messages m on m.id=r.message_id where r.inbox and m.status='published' and m.archived_at is null
 union all select r.id,r.conversation_id,''::text,r.body,r.is_leader,r.sender_id,r.created_at from public.em_replies r join public.em_conversations c on c.id=r.conversation_id join public.members member on member.id=c.member_id where member.archived_at is null
$$;

create or replace function public.em_community_inbox(p_community uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare manager boolean:=em_private.manage_community(p_community); begin
 if not manager and not em_private.in_audience(p_community,'community','{}','view_announcements') then raise exception 'Not authorized'; end if;
 return jsonb_build_object('conversations',coalesce((select jsonb_agg(to_jsonb(x) order by x.updated_at desc) from (
 select (select pic.image from public.em_member_access a join auth.users u on u.id=a.user_id and u.email_confirmed_at is not null join public.em_profile_pictures pic on pic.user_id=a.user_id where a.member_id=c.member_id and a.status='granted') as member_image,c.id,case when manager then m.full_name else 'Community team' end member_name,c.updated_at,
 (manager or em_private.allowed(c.member_id,'can_reply')) can_reply,
 (select t.body from em_private.thread_rows() t where t.conversation_id=c.id order by t.created_at desc limit 1) preview,
 (select count(*) from em_private.thread_rows() t where t.conversation_id=c.id and t.sender_id<>auth.uid() and t.created_at>coalesce(rd.last_read,'epoch'::timestamptz)) unread
 from public.em_conversations c join public.members m on m.id=c.member_id left join public.em_conversation_reads rd on rd.conversation_id=c.id and rd.user_id=auth.uid()
 where m.archived_at is null and c.community_id=p_community and (manager or em_private.allowed(c.member_id,'view_announcements')) order by c.updated_at desc limit 100) x),'[]'::jsonb),
 'messages',case when manager then coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select m.id,m.subject,m.body,m.status,m.created_at,m.community_id,m.scheduled_at,m.audience_type,m.audience_ids from public.em_messages m where m.archived_at is null and (m.community_id=p_community or exists(select 1 from public.em_message_recipients r join public.members t on t.id=r.member_id where r.message_id=m.id and t.community_id=p_community) or (m.recipient_type='community' and p_community=any(m.recipient_ids)) or (m.recipient_type='workspace' and public.em_is_workspace_owner(m.workspace_id) and exists(select 1 from public.communities c where c.id=p_community and c.workspace_id=m.workspace_id))) order by m.created_at desc limit 100) x),'[]'::jsonb) else '[]'::jsonb end);
end $$;

create or replace function public.em_conversation_thread(p_conversation uuid,p_before_time timestamptz default null,p_before_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c public.em_conversations; items jsonb; cursor_row jsonb; more boolean;
begin
 select * into strict c from public.em_conversations where id=p_conversation and exists(select 1 from public.members m where m.id=em_conversations.member_id and m.archived_at is null);
 if not em_private.manager(c.workspace_id,c.community_id) and not em_private.allowed(c.member_id,'view_announcements') then raise exception 'Not authorized'; end if;
 with batch as (
   select t.id,t.conversation_id,t.subject,t.body,t.is_leader,t.created_at,
   (select image from public.em_profile_pictures where user_id=t.sender_id) as sender_image,
   coalesce((select nullif(display_name,'') from public.em_profiles where user_id=t.sender_id),(select m.full_name from public.members m join public.em_member_access a on a.member_id=m.id where m.id=c.member_id and m.archived_at is null and a.user_id=t.sender_id),case when t.is_leader then (select name from public.communities where id=c.community_id) else 'Member' end) as sender_name from em_private.thread_rows() t
   where t.conversation_id=c.id and (p_before_time is null or (t.created_at,t.id)<(p_before_time,p_before_id))
   order by t.created_at desc,t.id desc limit 51
 ), visible as (select * from batch order by created_at desc,id desc limit 50)
 select coalesce((select jsonb_agg(to_jsonb(v) order by v.created_at,v.id) from visible v),'[]'::jsonb),
   (select to_jsonb(v) from visible v order by v.created_at,v.id limit 1),
   (select count(*)>50 from batch) into items,cursor_row,more;
 return jsonb_build_object('items',items,'cursor',cursor_row,'has_more',more);
end $$;

create or replace function public.em_activities(p_community uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare manager boolean:=em_private.manage_community(p_community); begin
 if not manager and not em_private.in_audience(p_community,'community','{}','view_activities') then raise exception 'Not authorized'; end if;
 return jsonb_build_object('events',coalesce((select jsonb_agg(to_jsonb(x) order by x.starts_at) from (
 select e.*,(select response from public.em_event_rsvps where event_id=e.id and user_id=auth.uid()) my_response,
 jsonb_build_object('going',(select count(*) from public.em_event_rsvps where event_id=e.id and response='going'),'maybe',(select count(*) from public.em_event_rsvps where event_id=e.id and response='maybe'),'not_going',(select count(*) from public.em_event_rsvps where event_id=e.id and response='not_going')) rsvps
 from public.em_events e where e.archived_at is null and e.community_id=p_community and (manager or (e.status in ('published','cancelled') and em_private.in_audience(e.community_id,e.audience,e.audience_ids,'view_activities'))) order by e.starts_at desc limit 100) x),'[]'::jsonb),
 'polls',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
 select p.*,(select option_id from public.em_poll_votes where poll_id=p.id and user_id=auth.uid()) my_vote,
 (select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'label',o.label,'votes',(select count(*) from public.em_poll_votes v where v.poll_id=p.id and v.option_id=o.id)) order by o.position),'[]'::jsonb) from public.em_poll_options o where o.poll_id=p.id) options
 from public.em_polls p where p.archived_at is null and p.community_id=p_community and (manager or (p.status in ('published','closed') and em_private.in_audience(p.community_id,p.audience,p.audience_ids,'view_activities'))) order by p.created_at desc limit 100) x),'[]'::jsonb));
end $$;

create or replace function public.em_rsvp(p_event uuid,p_response text) returns void language plpgsql security definer set search_path='' as $$
declare e public.em_events; begin
 perform 1 from public.members m join public.em_member_access a on a.member_id=m.id where a.user_id=auth.uid() and m.community_id=(select community_id from public.em_events where id=p_event) order by m.id for update of m;
 select * into strict e from public.em_events where id=p_event for update;
 if e.archived_at is not null or e.status<>'published' or e.starts_at<=now() or not em_private.in_audience(e.community_id,e.audience,e.audience_ids,'view_activities') then raise exception 'Event is unavailable for RSVP'; end if;
 insert into public.em_event_rsvps values(e.id,auth.uid(),p_response,now()) on conflict(event_id,user_id) do update set response=excluded.response,updated_at=now();
end $$;

create or replace function public.em_vote(p_poll uuid,p_option uuid) returns void language plpgsql security definer set search_path='' as $$
declare p public.em_polls; begin
 perform 1 from public.members m join public.em_member_access a on a.member_id=m.id where a.user_id=auth.uid() and m.community_id=(select community_id from public.em_polls where id=p_poll) order by m.id for update of m;
 select * into strict p from public.em_polls where id=p_poll for update;
 if p.archived_at is not null or p.status<>'published' or (p.closes_at is not null and p.closes_at<=now()) or not em_private.in_audience(p.community_id,p.audience,p.audience_ids,'view_activities') then raise exception 'Poll is unavailable for voting'; end if;
 insert into public.em_poll_votes(poll_id,user_id,option_id) values(p.id,auth.uid(),p_option);
 exception when unique_violation then raise exception 'You have already voted';
end $$;

create or replace function public.em_community_summary(p_community uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 return jsonb_build_object('members',(select count(*) from public.members where community_id=p_community and archived_at is null),'groups',(select count(*) from public.groups where community_id=p_community and archived_at is null),
 'activities',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select id,action,created_at from public.activity_logs l where community_id=p_community and not exists(select 1 from public.em_demo_members d where d.member_id=l.entity_id) and not exists(select 1 from public.em_demo_objects d where d.record_id=l.entity_id) union all select id,action,created_at from public.em_access_audit where community_id=p_community order by created_at desc limit 15) x),'[]'::jsonb));
end $$;

create or replace function public.em_activity_hub(p_community uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare settings jsonb; today date; tz text; begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 select to_jsonb(s),s.timezone into settings,tz from public.em_birthday_settings s where community_id=p_community;
 today:=(now() at time zone coalesce(tz,'Africa/Accra'))::date;
 return jsonb_build_object('today',today,'settings',settings,
 'notifications',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select n.*,r.read_at from public.em_activity_notifications n left join public.em_notification_reads r on r.notification_id=n.id and r.user_id=auth.uid()
 where n.archived_at is null and n.community_id=p_community and not (n.category=any(coalesce((select disabled from public.em_notification_preferences where community_id=p_community and user_id=auth.uid()),'{}'))) order by n.created_at desc limit 200) x),'[]'::jsonb),
 'unread_count',(select count(*) from public.em_activity_notifications n where n.archived_at is null and n.community_id=p_community and not exists(select 1 from public.em_notification_reads r where r.notification_id=n.id and r.user_id=auth.uid()) and not(n.category=any(coalesce((select disabled from public.em_notification_preferences where community_id=p_community and user_id=auth.uid()),'{}')))),
 'disabled',coalesce((select to_jsonb(disabled) from public.em_notification_preferences where community_id=p_community and user_id=auth.uid()),'[]'::jsonb),
 'birthdays',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'full_name',m.full_name,'month',b.month,'day',b.day,'opted_in',b.opted_in,'private',b.private,
 'birthday',em_private.birthday_date(extract(year from today)::int,b.month,b.day,coalesce(settings->>'leap_policy','feb28')),'status',coalesce(d.status,'not_sent')) order by b.month,b.day,m.full_name)
 from public.members m join public.em_member_birthdays b on b.member_id=m.id left join public.em_birthday_deliveries d on d.member_id=m.id and d.community_id=m.community_id and d.birthday_year=extract(year from today)::int where m.community_id=p_community and m.archived_at is null),'[]'::jsonb),
 'history',coalesce((select jsonb_agg(to_jsonb(x) order by x.updated_at desc) from (select d.*,m.full_name from public.em_birthday_deliveries d join public.members m on m.id=d.member_id where m.archived_at is null and d.community_id=p_community order by d.updated_at desc limit 200) x),'[]'::jsonb),
 'members',coalesce((select jsonb_agg(jsonb_build_object('id',id,'full_name',full_name)) from public.members where community_id=p_community and archived_at is null),'[]'::jsonb),
 'groups',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name)) from public.groups where community_id=p_community and archived_at is null),'[]'::jsonb),
 'followups',coalesce((select jsonb_agg(to_jsonb(f)) from public.em_followups f where f.archived_at is null and community_id=p_community and exists(select 1 from public.members m where m.id=f.member_id and m.archived_at is null)),'[]'::jsonb),
 'poll_votes',(select count(*) from public.em_poll_votes v join public.em_polls p on p.id=v.poll_id where p.archived_at is null and p.community_id=p_community and v.created_at>=now()-interval '7 days'),
 'weekly_greetings',(select count(*) from public.em_birthday_deliveries where community_id=p_community and status='inbox_available' and updated_at>=now()-interval '7 days'),
 'event_rsvps',(select count(*) from public.em_event_rsvps r join public.em_events e on e.id=r.event_id where e.archived_at is null and e.community_id=p_community and r.updated_at>=now()-interval '7 days'));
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
 if p_parent is not null and not exists(select 1 from public.em_shared_messages where archived_at is null and id=p_parent and parent_id is null and community_id=p_community and group_id is not distinct from p_group) then raise exception 'Reply must belong to this channel'; end if;
 insert into public.em_shared_messages(community_id,group_id,parent_id,sender_id,is_leader,subject,body)
 values(p_community,p_group,p_parent,auth.uid(),manager,case when p_parent is null then coalesce(trim(p_subject),'') else '' end,trim(p_body)) returning id into mid;
 return mid;
end $$;

create or replace function public.em_run_activity_jobs() returns void language plpgsql security definer set search_path='' as $$
declare s record; recipient record; activity record; prior_count integer; current_count integer; d date; local_now timestamp; msg uuid; body text; n integer; begin
 -- Global transaction lock prevents overlapping scheduler invocations. Each send is a subtransaction.
 if not pg_try_advisory_xact_lock(110110110) then return; end if;
 for s in select bs.*,c.name from public.em_birthday_settings bs join public.communities c on c.id=bs.community_id loop
 local_now:=now() at time zone s.timezone; d:=local_now::date;
 select count(*) into n from public.em_member_birthdays b join public.members m on m.id=b.member_id where m.community_id=s.community_id and m.archived_at is null and em_private.birthday_date(extract(year from d)::int,b.month,b.day,s.leap_policy)=d;
 if n>0 then perform em_private.activity_alert(s.community_id,'birthdays','birthdays:'||d,n||' birthdays today','Review birthdays and greeting status.','birthdays'); end if;
 select count(*) into n from public.em_member_birthdays b join public.members m on m.id=b.member_id where m.community_id=s.community_id and m.archived_at is null and exists(select 1 from generate_series(d+1,d+7,interval '1 day') dt where em_private.birthday_date(extract(year from dt)::int,b.month,b.day,s.leap_policy)=dt::date);
 if n>0 then perform em_private.activity_alert(s.community_id,'birthdays','upcoming:'||date_trunc('week',d::timestamp)::date,n||' upcoming birthdays','Birthdays in the next seven days.','birthdays'); end if;
 if s.enabled and local_now::time>=s.send_time then
 for recipient in select m.id,m.full_name from public.em_member_birthdays b join public.members m on m.id=b.member_id where m.community_id=s.community_id and m.archived_at is null and b.opted_in and em_private.birthday_date(extract(year from d)::int,b.month,b.day,s.leap_policy)=d for update of b,m loop
 insert into public.em_birthday_deliveries(community_id,member_id,birthday_year,status) values(s.community_id,recipient.id,extract(year from d)::int,'pending') on conflict do nothing;
 if exists(select 1 from public.em_birthday_deliveries where community_id=s.community_id and member_id=recipient.id and birthday_year=extract(year from d)::int and status in ('pending','failed','unavailable') and attempts<3 and (attempts=0 or updated_at<now()-interval '1 hour')) then
 begin
 body:=replace(replace(replace(s.template,'{first_name}',split_part(recipient.full_name,' ',1)),'{full_name}',recipient.full_name),'{community_name}',s.name);
 msg:=em_private.birthday_publish(s.community_id,recipient.id,s.configured_by,body);
 update public.em_birthday_deliveries set status='inbox_available',message_id=msg,attempts=attempts+1,error=null,updated_at=now() where community_id=s.community_id and member_id=recipient.id and birthday_year=extract(year from d)::int;
 exception when others then
 update public.em_birthday_deliveries set status=case when not em_private.inbox_enabled(recipient.id) then 'unavailable' else 'failed' end,attempts=attempts+1,error=sqlerrm,updated_at=now() where community_id=s.community_id and member_id=recipient.id and birthday_year=extract(year from d)::int;
 end;
 end if;
 end loop;
 select count(*) into n from public.em_birthday_deliveries where community_id=s.community_id and birthday_year=extract(year from d)::int and updated_at::date=now()::date and status='inbox_available';
 if n>0 then perform em_private.activity_alert(s.community_id,'birthdays','greetings:'||d,'Birthday greetings available in inboxes','See delivery history for confirmed inbox publication.','birthdays'); end if;
 if exists(select 1 from public.em_birthday_deliveries where community_id=s.community_id and birthday_year=extract(year from d)::int and status in ('failed','unavailable') and updated_at::date=now()::date) then perform em_private.activity_alert(s.community_id,'birthdays','greeting-failure:'||d,'Birthday greeting needs attention','Review unavailable inboxes or failed publications.','birthdays'); end if;
 end if;
 -- Event and poll alerts are grouped by activity and condition, not each interaction.
 for activity in select id,title from public.em_events where archived_at is null and community_id=s.community_id and status='published' and starts_at>=now() and starts_at<now()+interval '24 hours' loop
 perform em_private.activity_alert(s.community_id,'events','event-reminder:'||activity.id,'Event within 24 hours: '||activity.title,'Review event details and RSVPs.','events');
 end loop;
 for activity in select id,question,status,closes_at from public.em_polls where archived_at is null and community_id=s.community_id and (status='closed' or (status='published' and closes_at<now()+interval '24 hours')) loop
 if activity.status='closed' or activity.closes_at<=now() then
 perform em_private.activity_alert(s.community_id,'polls','poll-result:'||activity.id,'Poll results available','Review results: '||activity.question,'polls');
 else perform em_private.activity_alert(s.community_id,'polls','poll-deadline:'||activity.id,'Poll closes within 24 hours',activity.question,'polls'); end if;
 end loop;
 -- A decrease requires at least five prior participants and a >=30% decrease.
 select count(distinct user_id) into prior_count from em_private.qualifying_activity where community_id=s.community_id and created_at>=now()-interval '14 days' and created_at<now()-interval '7 days';
 select count(distinct user_id) into current_count from em_private.qualifying_activity where community_id=s.community_id and created_at>=now()-interval '7 days';
 if s.tracked_since<=now()-interval '14 days' and prior_count>=5 and current_count<=prior_count*0.7 then
 perform em_private.activity_alert(s.community_id,'engagement','engagement-decrease-open','Recorded participation decreased','Last 7 days: '||current_count||' participants; preceding 7 days: '||prior_count||'.','insights');
 else delete from public.em_activity_notifications where community_id=s.community_id and dedupe_key='engagement-decrease-open'; end if;
 select count(*) into n from public.members m join public.em_member_access a on a.member_id=m.id and a.community_id=m.community_id
 where m.community_id=s.community_id and em_private.activity_trackable(m.id) and greatest(s.tracked_since,a.updated_at)<=now()-interval '30 days'
 and not exists(select 1 from em_private.qualifying_activity q where q.community_id=s.community_id and q.user_id=a.user_id and q.created_at>=now()-interval '30 days')
 and not exists(select 1 from public.em_followups f where f.community_id=s.community_id and f.member_id=m.id and (f.archived_at is not null or f.status in ('completed','dismissed') or f.snoozed_until>d));
 if n>0 then perform em_private.activity_alert(s.community_id,'engagement','followup-open','Members may benefit from a follow-up','Review members with sufficient tracking coverage and no participation in 30 days.','followups');
 else delete from public.em_activity_notifications where community_id=s.community_id and dedupe_key='followup-open'; end if;
 select count(distinct a.user_id) into n from public.em_member_access a join public.members m on m.id=a.member_id
 where a.community_id=s.community_id and em_private.activity_trackable(m.id) and greatest(s.tracked_since,a.updated_at)<=now()-interval '31 days'
 and exists(select 1 from em_private.qualifying_activity q where q.community_id=s.community_id and q.user_id=a.user_id and q.created_at>=now()-interval '1 day')
 and not exists(select 1 from em_private.qualifying_activity q where q.community_id=s.community_id and q.user_id=a.user_id and q.created_at>=now()-interval '31 days' and q.created_at<now()-interval '1 day');
 if n>0 then perform em_private.activity_alert(s.community_id,'engagement','returning:'||d,n||' previously inactive members participated','Recorded participation resumed after at least 30 days.','engagement'); end if;
 if extract(isodow from d)=1 then perform em_private.activity_alert(s.community_id,'weekly','weekly:'||d,'Your weekly activity summary is available','Review participation, birthdays and follow-ups.','insights'); end if;
 end loop;
end $$;

-- Posts reuse shared communication storage and the existing participation permission.
create function public.em_post_feed(p_community uuid,p_group uuid default null,p_before_time timestamptz default null,p_before_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; begin
 result:=public.em_shared_thread(p_community,p_group,p_before_time,p_before_id);
 return result||jsonb_build_object('can_post',em_private.shared_allowed(p_community,p_group,true));
end $$;
create function public.em_publish_post(p_community uuid,p_group uuid,p_subject text,p_body text,p_parent uuid default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare result uuid; begin
 perform 1 from public.communities where id=p_community for update;
 perform m.id from public.members m join public.em_member_access a on a.member_id=m.id where m.community_id=p_community and a.user_id=auth.uid() order by m.id for update of m,a;
 if auth.uid() is null or not em_private.shared_allowed(p_community,p_group,true) then raise exception 'Not authorized to post in this community'; end if;
 if p_body is null or length(trim(p_body)) not between 1 and 10000 or length(coalesce(p_subject,''))>200 then raise exception 'Enter a post of 1 to 10000 characters and a title up to 200 characters'; end if;
 if p_parent is not null and not exists(select 1 from public.em_shared_messages where id=p_parent and parent_id is null and archived_at is null and community_id=p_community and group_id is not distinct from p_group) then raise exception 'Choose a visible post in this community'; end if;
 insert into public.em_shared_messages(community_id,group_id,parent_id,sender_id,is_leader,subject,body)
 values(p_community,p_group,p_parent,auth.uid(),em_private.shared_can_post(p_community,p_group),case when p_parent is null then trim(coalesce(p_subject,'')) else '' end,trim(p_body)) returning id into result;
 return result;
end $$;
create function public.em_edit_post(p_post uuid,p_subject text,p_body text) returns void language plpgsql security definer set search_path='' as $$
declare m public.em_shared_messages; begin
 select * into strict m from public.em_shared_messages where id=p_post and archived_at is null for update;
 if not em_private.shared_allowed(m.community_id,m.group_id,false) or not ((m.sender_id=auth.uid() and em_private.shared_allowed(m.community_id,m.group_id,true)) or em_private.shared_can_post(m.community_id,m.group_id)) or m.legacy_message_id is not null then raise exception 'Not authorized to edit this post'; end if;
 if p_body is null or length(trim(p_body)) not between 1 and 10000 or length(coalesce(p_subject,''))>200 then raise exception 'Enter valid post text'; end if;
 insert into public.em_post_revisions(post_id,actor_id,subject,body,action) values(m.id,auth.uid(),m.subject,m.body,'edit');
 update public.em_shared_messages set subject=case when m.parent_id is null then trim(coalesce(p_subject,'')) else '' end,body=trim(p_body),updated_at=now() where id=m.id;
end $$;
create function public.em_archive_post(p_post uuid) returns void language plpgsql security definer set search_path='' as $$
declare m public.em_shared_messages; begin
 select * into strict m from public.em_shared_messages where id=p_post and archived_at is null for update;
 if not em_private.shared_allowed(m.community_id,m.group_id,false) or not ((m.sender_id=auth.uid() and em_private.shared_allowed(m.community_id,m.group_id,true)) or em_private.shared_can_post(m.community_id,m.group_id)) or m.legacy_message_id is not null then raise exception 'Not authorized to remove this post'; end if;
 insert into public.em_post_revisions(post_id,actor_id,subject,body,action) values(m.id,auth.uid(),m.subject,m.body,'archive');
 update public.em_shared_messages set archived_at=now() where id=m.id or parent_id=m.id;
end $$;
-- De-identified, anonymous polls never expose individual participation in member analytics.
create or replace view em_private.qualifying_activity as
 select s.community_id,s.sender_id as user_id,s.created_at,case when s.parent_id is null then 'post'::text else 'reply'::text end as kind,s.id as source_id,
 coalesce(nullif(s.subject,''),left(s.body,120)) as summary,s.group_id
 from public.em_shared_messages s where s.archived_at is null and s.legacy_message_id is null
 and not exists(select 1 from public.em_demo_objects d where d.kind='announcement' and d.record_id=s.id)
 union all select c.community_id,r.sender_id,r.created_at,'reply',r.id,left(r.body,120),null::uuid from public.em_replies r join public.em_conversations c on c.id=r.conversation_id join public.members m on m.id=c.member_id where not r.is_leader and m.archived_at is null
 union all select p.community_id,v.user_id,v.created_at,'poll',p.id,p.question,null::uuid from public.em_poll_votes v join public.em_polls p on p.id=v.poll_id where not p.anonymous and p.archived_at is null and not exists(select 1 from public.em_demo_objects d where d.kind='poll' and d.record_id=p.id)
 union all select e.community_id,r.user_id,r.updated_at,'rsvp',e.id,e.title||' · '||r.response,null::uuid from public.em_event_rsvps r join public.em_events e on e.id=r.event_id where e.archived_at is null and not exists(select 1 from public.em_demo_objects d where d.kind='event' and d.record_id=e.id);
revoke all on em_private.qualifying_activity from public,anon,authenticated;

create or replace function public.em_activity_members(p_community uuid,p_start timestamptz,p_end timestamptz,p_group uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 if p_start is null or p_end is null or p_start>=p_end or p_start>now() or p_end>now()+interval '1 day' or p_end-p_start>interval '366 days' then raise exception 'Choose a valid period up to 366 days'; end if;
 if p_group is not null and not exists(select 1 from public.groups where id=p_group and community_id=p_community and archived_at is null) then raise exception 'Invalid group'; end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.full_name,x.id) from (
 select m.id,m.full_name,a.user_id,c.id as conversation_id,em_private.activity_trackable(m.id) as tracking_supported,
 coalesce(stats.total,0) as total,coalesce(stats.days,0) as days,coalesce(stats.messages,0) as messages,coalesce(stats.posts,0) as posts,coalesce(stats.replies,0) as replies,m.community_id,coalesce(stats.polls,0) as polls,coalesce(stats.rsvps,0) as rsvps,
 (select max(q.created_at) from em_private.qualifying_activity q where q.community_id=p_community and q.user_id=a.user_id and q.created_at<p_end) as last_activity,
 greatest(coalesce(s.tracked_since,now()),coalesce(a.updated_at,now())) as tracked_since,
 case when coalesce(stats.total,0)>0 then case when stats.total>=10 and stats.days>=4 then 'very_active' when stats.total>=3 and stats.days>=2 then 'active' else 'less_active' end
 when a.status='granted' and a.user_id is not null and em_private.activity_trackable(m.id) and greatest(coalesce(s.tracked_since,now()),a.updated_at)<=p_start then 'inactive' else 'untracked' end as classification
 from public.members m left join public.em_member_access a on a.member_id=m.id and a.community_id=m.community_id
 left join public.em_birthday_settings s on s.community_id=m.community_id left join public.em_conversations c on c.member_id=m.id
 left join lateral (select count(*) as total,count(distinct (q.created_at at time zone coalesce(s.timezone,'Africa/Accra'))::date) as days,
 count(*) filter(where kind in ('post','reply')) as messages,count(*) filter(where kind='post') as posts,count(*) filter(where kind='reply') as replies,count(*) filter(where kind='poll') as polls,count(*) filter(where kind='rsvp') as rsvps
 from em_private.qualifying_activity q where q.community_id=m.community_id and q.user_id=a.user_id and q.created_at>=p_start and q.created_at<p_end) stats on true
 where m.community_id=p_community and m.archived_at is null and (p_group is null or exists(select 1 from public.group_members gm where gm.member_id=m.id and gm.group_id=p_group))
 ) x),'[]'::jsonb);
end $$;
create function public.em_member_engagement(p_community uuid,p_start timestamptz,p_end timestamptz,p_group uuid default null,p_member uuid default null,p_kind text default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare base jsonb; begin
 base:=public.em_activity_members(p_community,p_start,p_end,p_group);
 if p_kind is not null and p_kind not in ('post','reply','poll','rsvp') then raise exception 'Choose a supported activity type'; end if;
 if p_member is not null and not exists(select 1 from public.members where id=p_member and community_id=p_community and archived_at is null) then raise exception 'Choose a member of this community'; end if;
 return coalesce((select jsonb_agg(b||jsonb_build_object('total',q.total,'posts',q.posts,'replies',q.replies,'messages',q.posts+q.replies,'polls',q.polls,'rsvps',q.rsvps,'days',q.days,'last_activity',q.last_activity,'classification',
 case when q.total>=10 and q.days>=4 then 'very_active' when q.total>=3 and q.days>=2 then 'active' when q.total>0 then 'less_active'
 when (b->>'tracking_supported')::boolean and (b->>'tracked_since')::timestamptz<=p_start then 'inactive' else 'untracked' end) order by b->>'full_name')
 from jsonb_array_elements(base) b cross join lateral (
 select count(*) filter(where a.created_at>=p_start)::int total,count(*) filter(where a.created_at>=p_start and kind='post')::int posts,count(*) filter(where a.created_at>=p_start and kind='reply')::int replies,
 count(*) filter(where a.created_at>=p_start and kind='poll')::int polls,count(*) filter(where a.created_at>=p_start and kind='rsvp')::int rsvps,
 count(distinct (a.created_at at time zone coalesce((select timezone from public.em_birthday_settings where community_id=p_community),'Africa/Accra'))::date) filter(where a.created_at>=p_start)::int days,max(a.created_at) last_activity
 from em_private.qualifying_activity a where a.community_id=p_community and a.user_id=(b->>'user_id')::uuid and a.created_at<p_end and (p_kind is null or a.kind=p_kind)
 ) q where p_member is null or b->>'id'=p_member::text),'[]'::jsonb);
end $$;
create function public.em_member_activity_history(p_community uuid,p_member uuid,p_start timestamptz,p_end timestamptz,p_kind text default null,p_before_time timestamptz default null,p_before_key text default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid; items jsonb; more boolean; begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 if p_start is null or p_end is null or p_start>=p_end or p_end-p_start>interval '366 days' or (p_before_time is null)<>(p_before_key is null) then raise exception 'Choose a valid history period and cursor'; end if;
 if p_kind is not null and p_kind not in ('post','reply','poll','rsvp') then raise exception 'Invalid activity type'; end if;
 if not exists(select 1 from public.members where id=p_member and community_id=p_community and archived_at is null) then raise exception 'Invalid member'; end if;
 select user_id into uid from public.em_member_access where member_id=p_member and community_id=p_community;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc,x.key desc),'[]'::jsonb) into items from (
 select a.kind||':'||a.source_id as key,a.kind,a.source_id,a.summary,a.created_at,a.group_id from em_private.qualifying_activity a
 where a.community_id=p_community and a.user_id=uid and a.created_at>=p_start and a.created_at<p_end and (p_kind is null or a.kind=p_kind)
 and (p_before_time is null or (a.created_at,a.kind||':'||a.source_id)<(p_before_time,p_before_key)) order by a.created_at desc,a.kind||':'||a.source_id desc limit 101) x;
 more:=jsonb_array_length(items)>100; if more then items:=items-100; end if;
 return jsonb_build_object('items',items,'has_more',more,'cursor',case when jsonb_array_length(items)>0 then jsonb_build_object('time',items->(jsonb_array_length(items)-1)->>'created_at','key',items->(jsonb_array_length(items)-1)->>'key') else null end);
end $$;
-- Creation/update/attendance counts below describe real records, not external delivery or attendance claims.
create or replace function public.em_community_health(p_community uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare members jsonb; hub jsonb; begin
 members:=public.em_activity_members(p_community,now()-interval '30 days',now(),null);hub:=public.em_activity_hub(p_community);
 return jsonb_build_object('members',jsonb_array_length(members),'active',(select count(*) from jsonb_array_elements(members) m where (m->>'total')::int>0),
 'inactive',(select count(*) from jsonb_array_elements(members) m where m->>'classification'='inactive'),'untracked',(select count(*) from jsonb_array_elements(members) m where m->>'classification'='untracked'),
 'interactions',(select coalesce(sum((m->>'total')::int),0) from jsonb_array_elements(members) m),
 'birthdays_next_7_days',(select count(*) from public.em_member_birthdays b join public.members m on m.id=b.member_id where m.community_id=p_community and m.archived_at is null and exists(select 1 from generate_series((hub->>'today')::date,(hub->>'today')::date+7,interval '1 day') dt where em_private.birthday_date(extract(year from dt)::int,b.month,b.day,coalesce(hub->'settings'->>'leap_policy','feb28'))=dt::date)),
 'unread_notifications',hub->'unread_count','event_rsvps_last_7_days',hub->'event_rsvps','poll_votes_last_7_days',hub->'poll_votes');
end $$;
revoke all on function public.em_post_feed(uuid,uuid,timestamptz,uuid),public.em_publish_post(uuid,uuid,text,text,uuid),public.em_edit_post(uuid,text,text),public.em_archive_post(uuid),public.em_member_engagement(uuid,timestamptz,timestamptz,uuid,uuid,text),public.em_member_activity_history(uuid,uuid,timestamptz,timestamptz,text,timestamptz,text) from public,anon,authenticated;
grant execute on function public.em_post_feed(uuid,uuid,timestamptz,uuid),public.em_publish_post(uuid,uuid,text,text,uuid),public.em_edit_post(uuid,text,text),public.em_archive_post(uuid),public.em_member_engagement(uuid,timestamptz,timestamptz,uuid,uuid,text),public.em_member_activity_history(uuid,uuid,timestamptz,timestamptz,text,timestamptz,text) to authenticated;
create or replace function public.em_activity_insights(p_community uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare days integer; current_members jsonb; previous_members jsonb; periods jsonb:='[]'; current_participants integer; previous_participants integer; tracked integer; previous_tracked integer; begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 foreach days in array array[7,30] loop
 current_members:=public.em_activity_members(p_community,now()-make_interval(days=>days),now(),null);
 previous_members:=public.em_activity_members(p_community,now()-make_interval(days=>days*2),now()-make_interval(days=>days),null);
 select count(*) filter(where value->>'classification' not in ('untracked','inactive')),count(*) filter(where value->>'classification'<>'untracked') into current_participants,tracked from jsonb_array_elements(current_members);
 select count(*) filter(where value->>'classification' not in ('untracked','inactive')),count(*) filter(where value->>'classification'<>'untracked') into previous_participants,previous_tracked from jsonb_array_elements(previous_members);
 periods:=periods||jsonb_build_array(jsonb_build_object('days',days,'participants',current_participants,'previous_participants',previous_participants,'tracked',tracked,'previous_tracked',previous_tracked,
 'poll_votes',(select count(*) from public.em_poll_votes v join public.em_polls p on p.id=v.poll_id where p.archived_at is null and p.community_id=p_community and v.created_at>=now()-make_interval(days=>days)),
 'previous_poll_votes',(select count(*) from public.em_poll_votes v join public.em_polls p on p.id=v.poll_id where p.archived_at is null and p.community_id=p_community and v.created_at>=now()-make_interval(days=>days*2) and v.created_at<now()-make_interval(days=>days)),
 'rsvps',(select count(*) from public.em_event_rsvps r join public.em_events e on e.id=r.event_id where e.archived_at is null and e.community_id=p_community and r.updated_at>=now()-make_interval(days=>days)),
 'previous_rsvps',(select count(*) from public.em_event_rsvps r join public.em_events e on e.id=r.event_id where e.archived_at is null and e.community_id=p_community and r.updated_at>=now()-make_interval(days=>days*2) and r.updated_at<now()-make_interval(days=>days))));
 end loop;
 return jsonb_build_object('periods',periods,'weeks',(select jsonb_agg(to_jsonb(x) order by x.starts_at) from (
 select bucket as starts_at,(select count(distinct q.user_id) from em_private.qualifying_activity q where q.community_id=p_community and q.created_at>=bucket and q.created_at<bucket+interval '7 days') as participants
 from generate_series(date_trunc('week',now())-interval '7 weeks',date_trunc('week',now()),interval '7 days') bucket) x));
end $$;
revoke execute on function public.em_demo_overview(uuid),public.em_demo_interact(uuid,uuid,text,uuid,uuid,text,text),public.em_demo_verify(uuid,uuid) from authenticated;
create function public.em_activity_totals(p_community uuid,p_start timestamptz,p_end timestamptz,p_group uuid default null,p_member uuid default null,p_kind text default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare members jsonb; begin
 members:=public.em_member_engagement(p_community,p_start,p_end,p_group,p_member,p_kind);
 return (select jsonb_build_object('posts',count(*) filter(where kind='post'),'replies',count(*) filter(where kind='reply'),'polls',count(*) filter(where kind='poll')+case when p_group is null and p_member is null and (p_kind is null or p_kind='poll') then (select count(*) from public.em_poll_votes v join public.em_polls p on p.id=v.poll_id where p.community_id=p_community and p.anonymous and p.archived_at is null and v.created_at>=p_start and v.created_at<p_end and not exists(select 1 from public.em_demo_objects d where d.kind='poll' and d.record_id=p.id)) else 0 end,'rsvps',count(*) filter(where kind='rsvp'))
 from em_private.qualifying_activity q where q.community_id=p_community and q.created_at>=p_start and q.created_at<p_end and (p_kind is null or kind=p_kind)
 and ((p_group is null and p_member is null) or exists(select 1 from jsonb_array_elements(members) m where m->>'user_id'=q.user_id::text)));
end $$;
revoke all on function public.em_activity_totals(uuid,timestamptz,timestamptz,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.em_activity_totals(uuid,timestamptz,timestamptz,uuid,uuid,text) to authenticated;
create function em_private.activity_post_alert() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.legacy_message_id is null and new.archived_at is null then
 perform em_private.activity_alert(new.community_id,'messages','posts:'||current_date,'Community conversation updates','Open Posts or Messages to read the latest contributions.','posts');
 end if; return new;
end $$;
create trigger em_live_post_alert after insert on public.em_shared_messages for each row execute function em_private.activity_post_alert();
revoke all on function em_private.activity_post_alert() from public,anon,authenticated;

notify pgrst,'reload schema';
commit;
