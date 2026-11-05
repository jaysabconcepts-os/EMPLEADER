-- Apply once after 110. Synthetic records are explicit, scoped, and never auth identities.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
create table public.em_demo_members (
 member_id uuid primary key references public.members(id), community_id uuid not null references public.communities(id),
 seed_key text not null, first_name text not null, last_name text not null, gender text not null check(gender in ('male','female')),
 created_at timestamptz not null default now(), unique(community_id,seed_key)
);
create table public.em_demo_objects (
 id uuid primary key default gen_random_uuid(), community_id uuid not null references public.communities(id),
 kind text not null check(kind in ('event','poll','announcement','direct_message')), record_id uuid not null,
 seed_key text not null, created_at timestamptz not null default now(), unique(community_id,kind,seed_key),unique(kind,record_id)
);
create table public.em_demo_interactions (
 id uuid primary key default gen_random_uuid(), community_id uuid not null references public.communities(id),
 member_id uuid not null references public.em_demo_members(member_id), kind text not null check(kind in ('message','reply','poll','rsvp')),
 source_key text not null, object_id uuid references public.em_demo_objects(id), option_id uuid references public.em_poll_options(id),
 response text check(response in ('going','maybe','not_going')), origin text not null check(origin in ('fixture','manual_test')),
 actor_id uuid not null references auth.users(id), recorded_at timestamptz not null default now(),
 unique(member_id,kind,source_key)
);
create index em_demo_interactions_scope on public.em_demo_interactions(community_id,member_id,recorded_at);
do $$ declare t text; begin
 foreach t in array array['em_demo_members','em_demo_objects','em_demo_interactions'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 end loop;
end $$;
create function em_private.validate_demo_scope() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='em_demo_members' then
 if not exists(select 1 from public.members m where m.id=new.member_id and m.community_id=new.community_id) then raise exception 'Invalid demonstration member scope'; end if;
 elsif tg_table_name='em_demo_objects' then
 if not (case new.kind when 'event' then exists(select 1 from public.em_events where id=new.record_id and community_id=new.community_id)
 when 'poll' then exists(select 1 from public.em_polls where id=new.record_id and community_id=new.community_id)
 when 'announcement' then exists(select 1 from public.em_shared_messages where id=new.record_id and community_id=new.community_id)
 when 'direct_message' then exists(select 1 from public.em_messages where id=new.record_id and community_id=new.community_id) else false end) then raise exception 'Invalid demonstration object scope'; end if;
 else
 if not exists(select 1 from public.em_demo_members where member_id=new.member_id and community_id=new.community_id) then raise exception 'Invalid demonstration interaction scope'; end if;
 if new.object_id is not null and not exists(select 1 from public.em_demo_objects where id=new.object_id and community_id=new.community_id) then raise exception 'Invalid demonstration source scope'; end if;
 end if;
 if tg_op='UPDATE' then raise exception 'Demonstration provenance is immutable'; end if;
 return new;
end $$;
create trigger em_demo_member_scope before insert or update on public.em_demo_members for each row execute function em_private.validate_demo_scope();
create trigger em_demo_object_scope before insert or update on public.em_demo_objects for each row execute function em_private.validate_demo_scope();
create trigger em_demo_interaction_scope before insert or update on public.em_demo_interactions for each row execute function em_private.validate_demo_scope();
-- Block external dispatch even if somebody subsequently changes channel consent.
create function em_private.block_demo_external() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.em_demo_members where member_id=new.member_id) and new.status in ('pending','processing') then
 new.status:='skipped'; new.last_error:='Synthetic demonstration contact: external delivery disabled'; end if;
 return new;
end $$;
do $$ begin
 if to_regclass('public.em_external_jobs') is not null then
 execute 'create trigger em_demo_external_block before insert or update on public.em_external_jobs for each row execute function em_private.block_demo_external()';
 end if;
end $$;
create table public.em_demo_test_runs (
 community_id uuid not null references public.communities(id),run_key uuid not null,actor_id uuid not null references auth.users(id),
 results jsonb not null,executed_at timestamptz not null default now(),primary key(community_id,run_key)
);
alter table public.em_demo_test_runs enable row level security;
revoke all on public.em_demo_test_runs from public,anon,authenticated;
create function public.em_demo_overview(p_community uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 return jsonb_build_object('as_of',now(),'members',coalesce((select jsonb_agg(to_jsonb(x) order by x.full_name) from (
 select m.id,m.full_name,d.first_name,d.last_name,d.gender,m.date_of_birth,m.email,m.phone,
 extract(year from age(date '2026-11-05',m.date_of_birth))::int as age_on_reference_date,
 case when m.archived_at is null then 'active' else 'archived' end as membership_status,
 (select string_agg(g.name,', ' order by g.name) from public.group_members gm join public.groups g on g.id=gm.group_id where gm.member_id=m.id and g.archived_at is null) as groups,
 count(i.id)::int as interactions,count(i.id)::int as score,max(i.recorded_at) as last_activity,
 count(i.id) filter(where i.origin='fixture')::int as fixture_interactions,count(i.id) filter(where i.origin='manual_test')::int as test_interactions,
 case when count(i.id)>=10 then 'Highly active' when count(i.id)>0 then 'Moderately active' else 'Inactive' end as classification
 from public.em_demo_members d join public.members m on m.id=d.member_id left join public.em_demo_interactions i on i.member_id=d.member_id and i.community_id=d.community_id
 where d.community_id=p_community group by m.id,d.member_id) x),'[]'::jsonb),
 'test_runs',coalesce((select jsonb_agg(to_jsonb(x) order by x.executed_at desc) from (select run_key,results,executed_at from public.em_demo_test_runs where community_id=p_community order by executed_at desc limit 20) x),'[]'::jsonb),
 'objects',coalesce((select jsonb_agg(to_jsonb(x)) from (
 select o.id,o.kind,o.record_id,o.seed_key,
 case o.kind when 'event' then (select title from public.em_events where id=o.record_id) when 'poll' then (select question from public.em_polls where id=o.record_id)
 when 'announcement' then (select subject from public.em_shared_messages where id=o.record_id) else 'Private demonstration draft' end as title,
 case when o.kind='poll' then (select jsonb_agg(jsonb_build_object('id',p.id,'label',p.label,'demo_votes',(select count(*) from public.em_demo_interactions i where i.object_id=o.id and i.option_id=p.id and i.kind='poll'))) from public.em_poll_options p where p.poll_id=o.record_id) else null end as options,
 (select count(*) from public.em_demo_interactions i where i.object_id=o.id and i.kind='rsvp' and i.response='going') as demo_going
 from public.em_demo_objects o where o.community_id=p_community) x),'[]'::jsonb));
end $$;
-- Explicit admin-operated simulation: never writes real votes, RSVPs or human messaging history.
create function public.em_demo_interact(p_community uuid,p_member uuid,p_kind text,p_object uuid default null,p_option uuid default null,p_response text default null,p_key text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare o public.em_demo_objects; k text; begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 if not exists(select 1 from public.em_demo_members d join public.members m on m.id=d.member_id where d.member_id=p_member and d.community_id=p_community and m.archived_at is null) then raise exception 'Choose an active synthetic member'; end if;
 if p_kind not in ('message','reply','poll','rsvp') or p_kind is null then raise exception 'Unsupported interaction'; end if;
 if p_kind in ('poll','rsvp') then
 select * into strict o from public.em_demo_objects where id=p_object and community_id=p_community and kind=case p_kind when 'poll' then 'poll' else 'event' end;
 if p_kind='poll' then
 if not exists(select 1 from public.em_polls where id=o.record_id and status='published' and (closes_at is null or closes_at>now())) or not exists(select 1 from public.em_poll_options where id=p_option and poll_id=o.record_id) then raise exception 'Choose an open demonstration poll and valid option'; end if;
 else
 if p_response is null or p_response not in ('going','maybe','not_going') or not exists(select 1 from public.em_events where id=o.record_id and status='published' and starts_at>now()) then raise exception 'Choose an upcoming demonstration event and RSVP'; end if;
 end if;
 k:=o.id::text;
 else
 if p_key is null or length(p_key) not between 1 and 100 then raise exception 'Provide a test request key'; end if;
 k:=p_key;
 end if;
 insert into public.em_demo_interactions(community_id,member_id,kind,source_key,object_id,option_id,response,origin,actor_id)
 values(p_community,p_member,p_kind,k,p_object,p_option,p_response,'manual_test',auth.uid());
 return jsonb_build_object('notice','Simulation recorded now. Real member history and participation totals are unchanged.');
 exception when unique_violation then raise exception 'This demonstration response was already recorded';
end $$;
create function public.em_community_health(p_community uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare members jsonb; hub jsonb; begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 members:=public.em_activity_members(p_community,now()-interval '30 days',now(),null);
 hub:=public.em_activity_hub(p_community);
 return jsonb_build_object('members',(select count(*) from jsonb_array_elements(members)),
 'active',(select count(*) from jsonb_array_elements(members) m where (m->>'total')::int>0),
 'inactive',(select count(*) from jsonb_array_elements(members) m where m->>'classification'='inactive'),
 'untracked',(select count(*) from jsonb_array_elements(members) m where m->>'classification'='untracked'),
 'interactions',(select coalesce(sum((m->>'total')::int),0) from jsonb_array_elements(members) m),
 'synthetic_members',(select count(*) from public.em_demo_members d join public.members m on m.id=d.member_id where d.community_id=p_community and m.archived_at is null),
 'birthdays_next_7_days',(select count(*) from public.em_member_birthdays b join public.members m on m.id=b.member_id where m.community_id=p_community and m.archived_at is null and exists(select 1 from generate_series((hub->>'today')::date,(hub->>'today')::date+7,interval '1 day') dt where em_private.birthday_date(extract(year from dt)::int,b.month,b.day,coalesce(hub->'settings'->>'leap_policy','feb28'))=dt::date)),
 'unread_notifications',hub->'unread_count','event_rsvps_last_7_days',hub->'event_rsvps','poll_votes_last_7_days',hub->'poll_votes');
end $$;
-- Community announcements share notification infrastructure and aggregate daily.
create function em_private.announcement_notification() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.parent_id is null and new.group_id is null and new.is_leader then
 perform em_private.activity_alert(new.community_id,'messages','announcement:'||(now() at time zone 'Africa/Accra')::date,'Community announcements available','Open Messages to review recent community announcements.','messages'); end if;
 return new;
end $$;
create trigger em_demo_announcement_alert after insert on public.em_shared_messages for each row execute function em_private.announcement_notification();
revoke all on function em_private.validate_demo_scope(),em_private.block_demo_external(),em_private.announcement_notification() from public,anon,authenticated;
revoke all on function public.em_demo_overview(uuid),public.em_demo_interact(uuid,uuid,text,uuid,uuid,text,text),public.em_community_health(uuid) from public,anon,authenticated;
grant execute on function public.em_demo_overview(uuid),public.em_demo_interact(uuid,uuid,text,uuid,uuid,text,text),public.em_community_health(uuid) to authenticated;
-- Exclude explicitly tagged demonstration sources from genuine engagement history.
create or replace view em_private.qualifying_activity as
 select s.community_id,s.sender_id as user_id,s.created_at,'message'::text as kind from public.em_shared_messages s where s.legacy_message_id is null and not exists(select 1 from public.em_demo_objects d where d.kind='announcement' and d.record_id=s.id)
 union all select c.community_id,r.sender_id,r.created_at,'reply' from public.em_replies r join public.em_conversations c on c.id=r.conversation_id where not r.is_leader
 union all select p.community_id,v.user_id,v.created_at,'poll' from public.em_poll_votes v join public.em_polls p on p.id=v.poll_id where not p.anonymous and not exists(select 1 from public.em_demo_objects d where d.kind='poll' and d.record_id=p.id)
 union all select e.community_id,r.user_id,r.updated_at,'rsvp' from public.em_event_rsvps r join public.em_events e on e.id=r.event_id where not exists(select 1 from public.em_demo_objects d where d.kind='event' and d.record_id=e.id);
revoke all on em_private.qualifying_activity from public,anon,authenticated;
create function public.em_demo_verify(p_community uuid,p_run uuid) returns jsonb language plpgsql security definer set search_path='' as $$
<<verification>>
declare member_id uuid; event_id uuid; poll_id uuid; option_id uuid; event_object uuid; poll_object uuid; message_id uuid; post_id uuid; result jsonb; duplicate_blocked boolean:=false; channel_result jsonb; begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 if p_run is null then raise exception 'Run key required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_community::text||':demo-verification',0));
 select results into result from public.em_demo_test_runs where community_id=p_community and run_key=p_run;
 if result is not null then return result; end if;
 select d.member_id into member_id from public.em_demo_members d join public.em_member_access a on a.member_id=d.member_id join public.members m on m.id=d.member_id where d.community_id=p_community and a.user_id=auth.uid() and a.status='granted' and m.archived_at is null order by d.seed_key limit 1;
 if member_id is null then raise exception 'A synthetic test profile linked to your own authorized account is required'; end if;
 select d.record_id,d.id into strict event_id,event_object from public.em_demo_objects d join public.em_events e on e.id=d.record_id where d.community_id=p_community and d.kind='event' and e.status='published' and e.starts_at>now() order by e.starts_at limit 1;
 select d.record_id,d.id into strict poll_id,poll_object from public.em_demo_objects d join public.em_polls p on p.id=d.record_id where d.community_id=p_community and d.kind='poll' and p.status='published' and (p.closes_at is null or p.closes_at>now()) order by d.seed_key limit 1;
 select id into strict option_id from public.em_poll_options o where o.poll_id=verification.poll_id order by position limit 1;
 perform public.em_rsvp(event_id,'going'); perform public.em_rsvp(event_id,'going');
 if (select count(*) from public.em_event_rsvps r where r.event_id=verification.event_id and r.user_id=auth.uid() and response='going')<>1 then raise exception 'RSVP verification failed'; end if;
 if not exists(select 1 from public.em_poll_votes v where v.poll_id=verification.poll_id and v.user_id=auth.uid()) then perform public.em_vote(poll_id,option_id); end if;
 begin perform public.em_vote(poll_id,option_id);
 exception when others then if sqlerrm='You have already voted' then duplicate_blocked:=true; else raise; end if; end;
 if not duplicate_blocked or (select count(*) from public.em_poll_votes v where v.poll_id=verification.poll_id and v.user_id=auth.uid())<>1 then raise exception 'Vote duplicate prevention failed'; end if;
 insert into public.em_demo_interactions(community_id,member_id,kind,source_key,object_id,origin,actor_id,response) values(p_community,member_id,'rsvp',event_object::text,event_object,'manual_test',auth.uid(),'going') on conflict do nothing;
 insert into public.em_demo_interactions(community_id,member_id,kind,source_key,object_id,option_id,origin,actor_id) values(p_community,member_id,'poll',poll_object::text,poll_object,option_id,'manual_test',auth.uid()) on conflict do nothing;
 channel_result:=public.em_community_message(p_community,'[Demo verification] Private inbox check','Controlled functional test executed now using the owner’s own account and synthetic test profile. No external delivery.','members',array[member_id],'send',null,null);
 message_id:=(channel_result->>'id')::uuid;
 if not exists(select 1 from public.em_deliveries where em_deliveries.message_id=verification.message_id and channel='in_app' and status='inbox_available') then raise exception 'Private inbox publication was not confirmed'; end if;
 insert into public.em_demo_objects(community_id,kind,record_id,seed_key) values(p_community,'direct_message',message_id,'verified-private:'||p_run);
 post_id:=public.em_shared_post(p_community,null,'[Demo verification] Community message check','Controlled functional test executed now. This is not historical member participation.',null);
 insert into public.em_demo_objects(community_id,kind,record_id,seed_key) values(p_community,'announcement',post_id,'verified-announcement:'||p_run);
 perform em_private.activity_alert(p_community,'engagement','demo-followup','Demonstration follow-up scenario','Synthetic inactivity scenario only; it is not a claim about genuine members.','engagement');
 perform em_private.activity_alert(p_community,'engagement','demo-followup','Demonstration follow-up scenario','Synthetic inactivity scenario only; it is not a claim about genuine members.','engagement');
 if (select count(*) from public.em_activity_notifications where community_id=p_community and dedupe_key='demo-followup')<>1 then raise exception 'Notification deduplication failed'; end if;
 result:=jsonb_build_object('executed_at',now(),'rsvp_submission','pass','rsvp_repeat_updates_one_record','pass','poll_vote','pass','duplicate_vote_blocked','pass','poll_results',jsonb_build_object('recorded_votes',(select count(*) from public.em_poll_votes v where v.poll_id=verification.poll_id)),'direct_inbox_publication','pass','community_message_publication','pass','notification_deduplication','pass','external_messages_sent',0,'test_member_id',member_id,'event_id',event_id,'poll_id',poll_id);
 insert into public.em_demo_test_runs(community_id,run_key,actor_id,results) values(p_community,p_run,auth.uid(),result);
 return result;
end $$;
revoke all on function public.em_demo_verify(uuid,uuid) from public,anon,authenticated;
grant execute on function public.em_demo_verify(uuid,uuid) to authenticated;
commit;
