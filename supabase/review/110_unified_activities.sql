-- REVIEW ONLY. Apply once after 100, 070 and 080. No production application by this change.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
create table public.em_activity_notifications (
 id uuid primary key default gen_random_uuid(), community_id uuid not null references public.communities(id),
 category text not null check(category in ('birthdays','engagement','messages','events','polls','weekly')),
 dedupe_key text not null, title text not null, detail text not null default '', target text not null default 'notifications',
 created_at timestamptz not null default now(), unique(community_id,dedupe_key)
);
create index em_activity_notification_recent on public.em_activity_notifications(community_id,created_at desc);
create table public.em_notification_reads (
 notification_id uuid not null references public.em_activity_notifications(id) on delete cascade,
 user_id uuid not null references auth.users(id), read_at timestamptz not null default now(), primary key(notification_id,user_id)
);
create table public.em_notification_preferences (
 community_id uuid not null references public.communities(id), user_id uuid not null references auth.users(id),
 disabled text[] not null default '{}' check(disabled <@ array['birthdays','engagement','messages','events','polls','weekly']::text[]), primary key(community_id,user_id)
);
create table public.em_member_birthdays (
 member_id uuid primary key references public.members(id), month integer not null, day integer not null,
 opted_in boolean not null default false, private boolean not null default true,
 check(month between 1 and 12 and day between 1 and extract(day from (make_date(2000,month,1)+interval '1 month - 1 day')))
);
-- Existing full dates remain unchanged; consent is never inferred from a date.
insert into public.em_member_birthdays(member_id,month,day)
 select id,extract(month from date_of_birth),extract(day from date_of_birth) from public.members where date_of_birth is not null;
create table public.em_birthday_settings (
 community_id uuid primary key references public.communities(id), enabled boolean not null default false,
 timezone text not null default 'Africa/Accra', send_time time not null default '09:00',
 leap_policy text not null default 'feb28' check(leap_policy in ('feb28','mar1','leap_only')),
 template text not null default E'Happy Birthday, {first_name}! 🎉🎂\n\nToday, {community_name} celebrates you!\n\nWe pray that this new chapter of your life\nbrings joy, peace, wisdom, good health,\nand wonderful opportunities.\n\nThank you for being part of our community.\n\nEnjoy your special day!\n\nWith love,\n{community_name}' check(length(trim(template)) between 1 and 9000),
 configured_by uuid references auth.users(id), tracked_since timestamptz not null default now()
);
insert into public.em_birthday_settings(community_id) select id from public.communities;
create table public.em_birthday_deliveries (
 community_id uuid not null references public.communities(id), member_id uuid not null references public.members(id),
 birthday_year integer not null, status text not null check(status in ('pending','inbox_available','unavailable','failed')),
 message_id uuid references public.em_messages(id), attempts integer not null default 0, error text,
 updated_at timestamptz not null default now(), primary key(community_id,member_id,birthday_year)
);
create table public.em_followups (
 community_id uuid not null references public.communities(id), member_id uuid not null references public.members(id),
 status text not null default 'needs_attention' check(status in ('needs_attention','in_progress','completed','dismissed')),
 note text not null default '' check(length(note)<=5000), snoozed_until date, updated_by uuid not null references auth.users(id),
 updated_at timestamptz not null default now(), primary key(community_id,member_id)
);
-- All new data is RPC-only; no client table privileges, including legacy member readers.
do $$ declare t text; begin
 foreach t in array array['em_activity_notifications','em_notification_reads','em_notification_preferences','em_member_birthdays','em_birthday_settings','em_birthday_deliveries','em_followups'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 end loop;
end $$;
create function em_private.birthday_date(y integer,m integer,d integer,policy text) returns date language sql immutable set search_path='' as $$
 select case when m=2 and d=29 and extract(day from (make_date(y,3,1)-1))=28 then
 case policy when 'feb28' then make_date(y,2,28) when 'mar1' then make_date(y,3,1) else null end else make_date(y,m,d) end
$$;
create function em_private.activity_trackable(member uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.members m join public.em_member_access a on a.member_id=m.id and a.community_id=m.community_id
 join auth.users u on u.id=a.user_id and u.email_confirmed_at is not null
 join public.em_community_settings cs on cs.community_id=m.community_id join public.communities c on c.id=m.community_id
 where m.id=member and m.archived_at is null and a.status='granted' and c.member_portal_enabled and cs.mode='invitation'
 and ((a.view_activities and cs.view_activities) or (a.can_reply and a.view_announcements and cs.can_reply and cs.view_announcements)))
$$;
revoke all on function em_private.activity_trackable(uuid) from public,anon,authenticated;
-- Reuse existing records. Anonymous votes contribute counts but are never attributed in analytics.
create view em_private.qualifying_activity as
 select s.community_id,s.sender_id as user_id,s.created_at,'message'::text as kind from public.em_shared_messages s where s.legacy_message_id is null
 union all select c.community_id,r.sender_id,r.created_at,'reply' from public.em_replies r join public.em_conversations c on c.id=r.conversation_id where not r.is_leader
 union all select p.community_id,v.user_id,v.created_at,'poll' from public.em_poll_votes v join public.em_polls p on p.id=v.poll_id where not p.anonymous
 union all select e.community_id,r.user_id,r.updated_at,'rsvp' from public.em_event_rsvps r join public.em_events e on e.id=r.event_id;
revoke all on em_private.qualifying_activity from public,anon,authenticated;
create function public.em_activity_members(p_community uuid,p_start timestamptz,p_end timestamptz,p_group uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 if p_start is null or p_end is null or p_start>=p_end or p_start>now() or p_end>now()+interval '1 day' or p_end-p_start>interval '366 days' then raise exception 'Choose a valid period up to 366 days'; end if;
 if p_group is not null and not exists(select 1 from public.groups where id=p_group and community_id=p_community and archived_at is null) then raise exception 'Invalid group'; end if;
 return coalesce((select jsonb_agg(to_jsonb(x) order by x.full_name,x.id) from (
 select m.id,m.full_name,a.user_id,c.id as conversation_id,em_private.activity_trackable(m.id) as tracking_supported,
 coalesce(stats.total,0) as total,coalesce(stats.days,0) as days,coalesce(stats.messages,0) as messages,coalesce(stats.polls,0) as polls,coalesce(stats.rsvps,0) as rsvps,
 (select max(q.created_at) from em_private.qualifying_activity q where q.community_id=p_community and q.user_id=a.user_id and q.created_at<p_end) as last_activity,
 greatest(coalesce(s.tracked_since,now()),coalesce(a.updated_at,now())) as tracked_since,
 case when coalesce(stats.total,0)>0 then case when stats.total>=10 and stats.days>=4 then 'very_active' when stats.total>=3 and stats.days>=2 then 'active' else 'less_active' end
 when a.status='granted' and a.user_id is not null and em_private.activity_trackable(m.id) and greatest(coalesce(s.tracked_since,now()),a.updated_at)<=p_start then 'inactive' else 'untracked' end as classification
 from public.members m left join public.em_member_access a on a.member_id=m.id and a.community_id=m.community_id
 left join public.em_birthday_settings s on s.community_id=m.community_id left join public.em_conversations c on c.member_id=m.id
 left join lateral (select count(*) as total,count(distinct (q.created_at at time zone coalesce(s.timezone,'Africa/Accra'))::date) as days,
 count(*) filter(where kind in ('message','reply')) as messages,count(*) filter(where kind='poll') as polls,count(*) filter(where kind='rsvp') as rsvps
 from em_private.qualifying_activity q where q.community_id=m.community_id and q.user_id=a.user_id and q.created_at>=p_start and q.created_at<p_end) stats on true
 where m.community_id=p_community and m.archived_at is null and (p_group is null or exists(select 1 from public.group_members gm where gm.member_id=m.id and gm.group_id=p_group))
 ) x),'[]'::jsonb);
end $$;
create function public.em_activity_hub(p_community uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare settings jsonb; today date; tz text; begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 select to_jsonb(s),s.timezone into settings,tz from public.em_birthday_settings s where community_id=p_community;
 today:=(now() at time zone coalesce(tz,'Africa/Accra'))::date;
 return jsonb_build_object('today',today,'settings',settings,
 'notifications',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select n.*,r.read_at from public.em_activity_notifications n left join public.em_notification_reads r on r.notification_id=n.id and r.user_id=auth.uid()
 where n.community_id=p_community and not (n.category=any(coalesce((select disabled from public.em_notification_preferences where community_id=p_community and user_id=auth.uid()),'{}'))) order by n.created_at desc limit 200) x),'[]'::jsonb),
 'unread_count',(select count(*) from public.em_activity_notifications n where n.community_id=p_community and not exists(select 1 from public.em_notification_reads r where r.notification_id=n.id and r.user_id=auth.uid()) and not(n.category=any(coalesce((select disabled from public.em_notification_preferences where community_id=p_community and user_id=auth.uid()),'{}')))),
 'disabled',coalesce((select to_jsonb(disabled) from public.em_notification_preferences where community_id=p_community and user_id=auth.uid()),'[]'::jsonb),
 'birthdays',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'full_name',m.full_name,'month',b.month,'day',b.day,'opted_in',b.opted_in,'private',b.private,
 'birthday',em_private.birthday_date(extract(year from today)::int,b.month,b.day,coalesce(settings->>'leap_policy','feb28')),'status',coalesce(d.status,'not_sent')) order by b.month,b.day,m.full_name)
 from public.members m join public.em_member_birthdays b on b.member_id=m.id left join public.em_birthday_deliveries d on d.member_id=m.id and d.community_id=m.community_id and d.birthday_year=extract(year from today)::int where m.community_id=p_community and m.archived_at is null),'[]'::jsonb),
 'history',coalesce((select jsonb_agg(to_jsonb(x) order by x.updated_at desc) from (select d.*,m.full_name from public.em_birthday_deliveries d join public.members m on m.id=d.member_id where d.community_id=p_community order by d.updated_at desc limit 200) x),'[]'::jsonb),
 'members',coalesce((select jsonb_agg(jsonb_build_object('id',id,'full_name',full_name)) from public.members where community_id=p_community and archived_at is null),'[]'::jsonb),
 'groups',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name)) from public.groups where community_id=p_community and archived_at is null),'[]'::jsonb),
 'followups',coalesce((select jsonb_agg(to_jsonb(f)) from public.em_followups f where community_id=p_community),'[]'::jsonb),
 'poll_votes',(select count(*) from public.em_poll_votes v join public.em_polls p on p.id=v.poll_id where p.community_id=p_community and v.created_at>=now()-interval '7 days'),
 'weekly_greetings',(select count(*) from public.em_birthday_deliveries where community_id=p_community and status='inbox_available' and updated_at>=now()-interval '7 days'),
 'event_rsvps',(select count(*) from public.em_event_rsvps r join public.em_events e on e.id=r.event_id where e.community_id=p_community and r.updated_at>=now()-interval '7 days'));
end $$;
create function public.em_activity_update(p_community uuid,p_action text,p_data jsonb) returns void language plpgsql security definer set search_path='' as $$
declare mid uuid; begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 if p_action='read' then
 insert into public.em_notification_reads(notification_id,user_id) select id,auth.uid() from public.em_activity_notifications where community_id=p_community and (p_data->>'id' is null or id=(p_data->>'id')::uuid) on conflict do nothing;
 elsif p_action='preferences' then
 insert into public.em_notification_preferences(community_id,user_id,disabled) values(p_community,auth.uid(),array(select jsonb_array_elements_text(p_data->'disabled'))) on conflict(community_id,user_id) do update set disabled=excluded.disabled;
 elsif p_action='settings' then
 if not exists(select 1 from pg_timezone_names where name=p_data->>'timezone') then raise exception 'Choose an IANA timezone'; end if;
 insert into public.em_birthday_settings(community_id,enabled,timezone,send_time,leap_policy,template,configured_by)
 values(p_community,(p_data->>'enabled')::boolean,p_data->>'timezone',(p_data->>'send_time')::time,p_data->>'leap_policy',p_data->>'template',auth.uid())
 on conflict(community_id) do update set enabled=excluded.enabled,timezone=excluded.timezone,send_time=excluded.send_time,leap_policy=excluded.leap_policy,template=excluded.template,configured_by=auth.uid();
 elsif p_action='test' then
 mid:=(p_data->>'member_id')::uuid;
 if not exists(select 1 from public.members m join public.em_member_birthdays b on b.member_id=m.id where m.id=mid and m.community_id=p_community and m.archived_at is null and b.opted_in) then raise exception 'Choose a member with explicit greeting consent'; end if;
 perform em_private.birthday_publish(p_community,mid,auth.uid(),p_data->>'body');
 elsif p_action in ('birthday','followup') then
 mid:=(p_data->>'member_id')::uuid;
 perform 1 from public.members where id=mid and community_id=p_community and archived_at is null for update;
 if not found then raise exception 'Invalid member'; end if;
 if p_action='birthday' then
 if p_data->>'month' is null then delete from public.em_member_birthdays where member_id=mid;
 else insert into public.em_member_birthdays(member_id,month,day,opted_in,private) values(mid,(p_data->>'month')::int,(p_data->>'day')::int,coalesce((p_data->>'opted_in')::boolean,false),true)
 on conflict(member_id) do update set month=excluded.month,day=excluded.day,opted_in=excluded.opted_in; end if;
 else
 insert into public.em_followups(community_id,member_id,status,note,snoozed_until,updated_by)
 values(p_community,mid,p_data->>'status',coalesce(p_data->>'note',''),nullif(p_data->>'snoozed_until','')::date,auth.uid())
 on conflict(community_id,member_id) do update set status=excluded.status,note=excluded.note,snoozed_until=excluded.snoozed_until,updated_by=auth.uid(),updated_at=now();
 end if;
 else raise exception 'Unknown action'; end if;
end $$;
-- Shared producer, idempotent by community and condition key. No optional external channel.
create function em_private.activity_alert(c uuid,cat text,k text,title text,detail text,target text) returns void language sql security definer set search_path='' as $$
 insert into public.em_activity_notifications(community_id,category,dedupe_key,title,detail,target) values(c,cat,k,title,detail,target) on conflict(community_id,dedupe_key) do nothing
$$;
-- Atomic in-app publication reuses the existing message, recipient, conversation and delivery tables.
-- No auth impersonation. Scheduler identity must still be an authorized community administrator.
create function em_private.birthday_publish(c uuid,m uuid,actor uuid,body text) returns uuid language plpgsql security definer set search_path='' as $$
declare w uuid; conv uuid; msg uuid; begin
 if not exists(select 1 from public.em_community_memberships where community_id=c and user_id=actor and role in ('owner','administrator')) then raise exception 'Configuring administrator no longer authorized'; end if;
 select workspace_id into strict w from public.members where id=m and community_id=c and archived_at is null for update;
 if not em_private.inbox_enabled(m) then raise exception 'No eligible linked inbox; external birthday delivery is not configured'; end if;
 insert into public.em_messages(workspace_id,community_id,created_by,subject,body,channels,recipient_type,recipient_ids,audience_type,audience_ids,status)
 values(w,c,actor,'Happy Birthday!',body,array['in_app'],'individual',array[m],'members',array[m],'published') returning id into msg;
 insert into public.em_conversations(workspace_id,community_id,member_id) values(w,c,m) on conflict(member_id) do update set updated_at=now() returning id into conv;
 insert into public.em_message_recipients(message_id,member_id,conversation_id,inbox) values(msg,m,conv,true);
 insert into public.em_deliveries(message_id,member_id,channel,destination,status) select msg,m,'in_app',user_id::text,'inbox_available' from public.em_member_access where member_id=m;
 insert into public.em_messaging_audit(workspace_id,actor_id,message_id,action) values(w,actor,msg,'birthday_inbox');
 return msg;
end $$;
create function public.em_run_activity_jobs() returns void language plpgsql security definer set search_path='' as $$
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
 for activity in select id,title from public.em_events where community_id=s.community_id and status='published' and starts_at>=now() and starts_at<now()+interval '24 hours' loop
 perform em_private.activity_alert(s.community_id,'events','event-reminder:'||activity.id,'Event within 24 hours: '||activity.title,'Review event details and RSVPs.','events');
 end loop;
 for activity in select id,question,status,closes_at from public.em_polls where community_id=s.community_id and (status='closed' or (status='published' and closes_at<now()+interval '24 hours')) loop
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
 and not exists(select 1 from public.em_followups f where f.community_id=s.community_id and f.member_id=m.id and (f.status in ('completed','dismissed') or f.snoozed_until>d));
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
-- Administrative event producers share the same store and stable condition keys.
create function em_private.activity_record_alert() returns trigger language plpgsql security definer set search_path='' as $$
declare c uuid; begin
 if tg_table_name='em_replies' and not new.is_leader then
 select community_id into c from public.em_conversations where id=new.conversation_id;
 perform em_private.activity_alert(c,'messages','reply:'||new.conversation_id||':'||current_date,'Member replies need review','Open private messages to respond.','messages');
 end if;
 return new;
end $$;
create trigger em_activity_reply_alert after insert on public.em_replies for each row execute function em_private.activity_record_alert();
-- Explicit least-privilege grants, including scheduler-only and private helpers.
revoke all on function em_private.birthday_date(integer,integer,integer,text),em_private.activity_alert(uuid,text,text,text,text,text),em_private.birthday_publish(uuid,uuid,uuid,text),em_private.activity_record_alert() from public,anon,authenticated;
revoke all on function public.em_activity_hub(uuid),public.em_activity_members(uuid,timestamptz,timestamptz,uuid),public.em_activity_update(uuid,text,jsonb),public.em_run_activity_jobs() from public,anon,authenticated;
grant execute on function public.em_activity_hub(uuid),public.em_activity_members(uuid,timestamptz,timestamptz,uuid),public.em_activity_update(uuid,text,jsonb) to authenticated;
grant execute on function public.em_run_activity_jobs() to service_role;
-- Atomic member form save: birthday validation and consent cannot partially commit.
create function public.em_save_activity_member(p_community uuid,p_member uuid,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result public.members; w uuid; b jsonb; begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 if nullif(p_data->>'date_of_birth','')::date>current_date then raise exception 'Date of birth cannot be in the future'; end if;
 if length(trim(coalesce(p_data->>'full_name',''))) not between 1 and 200 then raise exception 'Enter a member name'; end if;
 select workspace_id into strict w from public.communities where id=p_community;
 if p_member is null then
 insert into public.members(workspace_id,community_id,full_name,email,phone,date_joined,date_of_birth)
 values(w,p_community,trim(p_data->>'full_name'),nullif(p_data->>'email',''),nullif(p_data->>'phone',''),nullif(p_data->>'date_joined','')::date,nullif(p_data->>'date_of_birth','')::date) returning * into result;
 else
 update public.members set full_name=trim(p_data->>'full_name'),email=nullif(p_data->>'email',''),phone=nullif(p_data->>'phone',''),date_joined=nullif(p_data->>'date_joined','')::date,date_of_birth=nullif(p_data->>'date_of_birth','')::date
 where id=p_member and community_id=p_community and archived_at is null returning * into result;
 if not found then raise exception 'Invalid member'; end if;
 end if;
 b:=p_data->'birthday';
 if b is not null then perform public.em_activity_update(p_community,'birthday',b||jsonb_build_object('member_id',result.id)); end if;
 return to_jsonb(result);
end $$;
create function public.em_get_member_birthday(p_community uuid,p_member uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 return (select to_jsonb(b) from public.em_member_birthdays b join public.members m on m.id=b.member_id where m.id=p_member and m.community_id=p_community);
end $$;
-- Replace the existing importer rather than introducing a parallel import workflow.
create or replace function public.em_import_members(p_community uuid,p_rows jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb; w uuid; result jsonb; inserted integer:=0; skipped integer:=0; begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 500 then raise exception 'Import 1 to 500 rows at a time'; end if;
 select workspace_id into strict w from public.communities where id=p_community for update;
 for r in select value from jsonb_array_elements(p_rows) loop
 if nullif(trim(r->>'email'),'') is not null and trim(r->>'email')!~'^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Invalid email in import'; end if;
 if nullif(trim(r->>'email'),'') is not null and exists(select 1 from public.members where community_id=p_community and lower(trim(email))=lower(trim(r->>'email'))) then skipped:=skipped+1; continue; end if;
 r:=r||jsonb_build_object('birthday',jsonb_build_object('month',coalesce(nullif(r->>'birthday_month','')::int,extract(month from nullif(r->>'date_of_birth','')::date)::int),'day',coalesce(nullif(r->>'birthday_day','')::int,extract(day from nullif(r->>'date_of_birth','')::date)::int),'opted_in',coalesce(nullif(r->>'birthday_opted_in','')::boolean,false)));
 result:=public.em_save_activity_member(p_community,null,r); inserted:=inserted+1;
 end loop;
 return jsonb_build_object('inserted',inserted,'skipped',skipped);
end $$;
revoke all on function public.em_save_activity_member(uuid,uuid,jsonb),public.em_get_member_birthday(uuid,uuid) from public,anon,authenticated;
grant execute on function public.em_save_activity_member(uuid,uuid,jsonb),public.em_get_member_birthday(uuid,uuid) to authenticated;
create function em_private.activity_community_created() returns trigger language plpgsql security definer set search_path='' as $$
begin insert into public.em_birthday_settings(community_id) values(new.id) on conflict do nothing; return new; end $$;
create trigger em_activity_community_created after insert on public.communities for each row execute function em_private.activity_community_created();
create function em_private.activity_rsvp_alert() returns trigger language plpgsql security definer set search_path='' as $$
declare c uuid; begin
 select community_id into c from public.em_events where id=new.event_id;
 perform em_private.activity_alert(c,'events','rsvp:'||new.event_id||':'||current_date,'Event RSVP updates','Open Events to review current responses.','events');
 return new;
end $$;
create trigger em_activity_rsvp_alert after insert or update on public.em_event_rsvps for each row execute function em_private.activity_rsvp_alert();
revoke all on function em_private.activity_community_created(),em_private.activity_rsvp_alert() from public,anon,authenticated;
create function public.em_my_birthday_preferences(p_member uuid default null,p_opted_in boolean default null) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if p_member is not null and p_opted_in is not null then
 perform 1 from public.members m join public.em_member_access a on a.member_id=m.id and a.community_id=m.community_id
 join auth.users u on u.id=a.user_id and u.email_confirmed_at is not null
 where m.id=p_member and m.archived_at is null and a.status='granted' and a.user_id=auth.uid() for update of m;
 if not found then raise exception 'Not authorized'; end if;
 update public.em_member_birthdays set opted_in=p_opted_in where member_id=p_member;
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('member_id',m.id,'community_name',c.name,'opted_in',b.opted_in))
 from public.em_member_birthdays b join public.members m on m.id=b.member_id join public.communities c on c.id=m.community_id
 join public.em_member_access a on a.member_id=m.id and a.community_id=m.community_id
 where a.user_id=auth.uid() and a.status='granted' and m.archived_at is null),'[]'::jsonb);
end $$;
revoke all on function public.em_my_birthday_preferences(uuid,boolean) from public,anon,authenticated;
grant execute on function public.em_my_birthday_preferences(uuid,boolean) to authenticated;
create index em_activity_shared_user on public.em_shared_messages(community_id,sender_id,created_at) where legacy_message_id is null;
create index em_activity_reply_user on public.em_replies(sender_id,created_at);
create index em_activity_vote_user on public.em_poll_votes(user_id,created_at);
create index em_activity_rsvp_user on public.em_event_rsvps(user_id,updated_at);
create function public.em_activity_insights(p_community uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare days integer; current_members jsonb; previous_members jsonb; periods jsonb:='[]'; current_participants integer; previous_participants integer; tracked integer; previous_tracked integer; begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 foreach days in array array[7,30] loop
 current_members:=public.em_activity_members(p_community,now()-make_interval(days=>days),now(),null);
 previous_members:=public.em_activity_members(p_community,now()-make_interval(days=>days*2),now()-make_interval(days=>days),null);
 select count(*) filter(where value->>'classification' not in ('untracked','inactive')),count(*) filter(where value->>'classification'<>'untracked') into current_participants,tracked from jsonb_array_elements(current_members);
 select count(*) filter(where value->>'classification' not in ('untracked','inactive')),count(*) filter(where value->>'classification'<>'untracked') into previous_participants,previous_tracked from jsonb_array_elements(previous_members);
 periods:=periods||jsonb_build_array(jsonb_build_object('days',days,'participants',current_participants,'previous_participants',previous_participants,'tracked',tracked,'previous_tracked',previous_tracked,
 'poll_votes',(select count(*) from public.em_poll_votes v join public.em_polls p on p.id=v.poll_id where p.community_id=p_community and v.created_at>=now()-make_interval(days=>days)),
 'previous_poll_votes',(select count(*) from public.em_poll_votes v join public.em_polls p on p.id=v.poll_id where p.community_id=p_community and v.created_at>=now()-make_interval(days=>days*2) and v.created_at<now()-make_interval(days=>days)),
 'rsvps',(select count(*) from public.em_event_rsvps r join public.em_events e on e.id=r.event_id where e.community_id=p_community and r.updated_at>=now()-make_interval(days=>days)),
 'previous_rsvps',(select count(*) from public.em_event_rsvps r join public.em_events e on e.id=r.event_id where e.community_id=p_community and r.updated_at>=now()-make_interval(days=>days*2) and r.updated_at<now()-make_interval(days=>days))));
 end loop;
 return jsonb_build_object('periods',periods,'weeks',(select jsonb_agg(to_jsonb(x) order by x.starts_at) from (
 select bucket as starts_at,(select count(distinct q.user_id) from em_private.qualifying_activity q where q.community_id=p_community and q.created_at>=bucket and q.created_at<bucket+interval '7 days') as participants
 from generate_series(date_trunc('week',now())-interval '7 weeks',date_trunc('week',now()),interval '7 days') bucket) x));
end $$;
create function public.em_followup_conversation(p_community uuid,p_member uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare w uuid; result uuid; begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 select workspace_id into strict w from public.members where id=p_member and community_id=p_community and archived_at is null;
 insert into public.em_conversations(workspace_id,community_id,member_id) values(w,p_community,p_member) on conflict(member_id) do update set updated_at=public.em_conversations.updated_at returning id into result;
 return result;
end $$;
revoke all on function public.em_activity_insights(uuid),public.em_followup_conversation(uuid,uuid) from public,anon,authenticated;
grant execute on function public.em_activity_insights(uuid),public.em_followup_conversation(uuid,uuid) to authenticated;
commit;
