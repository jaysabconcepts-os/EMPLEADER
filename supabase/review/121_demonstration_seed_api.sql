-- Service/database-owner-only, atomic and repeatable. Never changes genuine profiles.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
create function public.em_prepare_new_breed_demo(p_community uuid,p_members jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
<<seed>>
declare c public.communities; r jsonb; gname text; group_id uuid; member_id uuid; actor uuid; n integer; added integer:=0; record_id uuid; object_id uuid; idx integer:=0; k integer; event_date date; event_title text; event_body text; options text[]; opt text; poll_question text; subject text; body text; before_count integer; begin
 select * into strict c from public.communities where id=p_community for update;
 if lower(trim(c.name))<>'icgc new breed' then raise exception 'This reviewed seed is scoped to ICGC New Breed'; end if;
 if jsonb_typeof(p_members) is distinct from 'array' or jsonb_array_length(p_members)>30 then raise exception 'Review a manifest of up to 30 synthetic profiles'; end if;
 actor:=c.owner_id;
 if not exists(select 1 from public.em_community_memberships where community_id=c.id and user_id=actor and role='owner') then raise exception 'Verified community owner required'; end if;
 lock table public.members in share row exclusive mode;
 select count(*) into before_count from public.members where community_id=c.id and archived_at is null;
 if before_count>30 then raise exception 'Existing membership exceeds 30; genuine records preserved'; end if;
 foreach gname in array array['Youth Ministry','Choir','Media Team','Ushers','Prayer Team','Outreach Team'] loop
 if (select count(*) from public.groups where community_id=c.id and archived_at is null and lower(trim(name))=lower(gname))>1 then raise exception 'Resolve duplicate group names before seeding'; end if;
 if not exists(select 1 from public.groups where community_id=c.id and archived_at is null and lower(trim(name))=lower(gname)) then
 insert into public.groups(workspace_id,community_id,name,description) values(c.workspace_id,c.id,gname,'Community group prepared for the final-year demonstration.'); end if;
 end loop;
 for r in select value from jsonb_array_elements(p_members) loop
 if r->>'seed_key' is null or r->>'gender' not in ('male','female') or (r->>'phone')!~'^(055|024|053)[0-9]{7}$' or (r->>'email')!~'^[a-z0-9.]+@example[.]com$' or extract(year from age(date '2026-11-05',(r->>'date_of_birth')::date)) not between 19 and 25 then raise exception 'Synthetic member validation failed'; end if;
 select d.member_id into member_id from public.em_demo_members d where d.community_id=c.id and d.seed_key=r->>'seed_key';
 if member_id is null then
 if exists(select 1 from public.members where community_id=c.id and (lower(email)=lower(r->>'email') or phone=r->>'phone')) then raise exception 'Synthetic contact collides with an existing record'; end if;
 insert into public.members(workspace_id,community_id,full_name,email,phone,date_of_birth,date_joined)
 values(c.workspace_id,c.id,r->>'full_name',r->>'email',r->>'phone',(r->>'date_of_birth')::date,(now() at time zone 'Africa/Accra')::date) returning id into member_id;
 insert into public.em_demo_members(member_id,community_id,seed_key,first_name,last_name,gender) values(member_id,c.id,r->>'seed_key',r->>'first_name',r->>'last_name',r->>'gender');
 insert into public.em_member_birthdays(member_id,month,day,opted_in,private) values(member_id,extract(month from (r->>'date_of_birth')::date),extract(day from (r->>'date_of_birth')::date),false,true);
 insert into public.em_channel_consent(member_id,channel,destination,opted_in,evidence) values(member_id,'email',lower(r->>'email'),false,'Synthetic demonstration contact: external messages prohibited'),(member_id,'sms',r->>'phone',false,'Synthetic demonstration contact: external messages prohibited'),(member_id,'whatsapp',r->>'phone',false,'Synthetic demonstration contact: external messages prohibited');
 added:=added+1;
 end if;
 select id into strict group_id from public.groups where community_id=c.id and archived_at is null and lower(trim(name))=lower(r->>'group');
 if not exists(select 1 from public.group_members gm where gm.member_id=seed.member_id and gm.group_id=seed.group_id) then insert into public.group_members(workspace_id,member_id,group_id,is_leader) values(c.workspace_id,member_id,group_id,false); end if;
 idx:=idx+1;
 -- Clearly tagged scenario fixtures, generated now; never historical usage/test results.
 for k in 1..case when idx<=5 then 10 when idx<=10 then 4 else 0 end loop
 insert into public.em_demo_interactions(community_id,member_id,kind,source_key,origin,actor_id) values(c.id,member_id,case when k%2=0 then 'reply' else 'message' end,'fixture:'||k,'fixture',actor) on conflict do nothing;
 end loop;
 if idx>10 then
 insert into public.em_followups(community_id,member_id,status,note,updated_by) values(c.id,member_id,'needs_attention','Synthetic demonstration follow-up scenario. No historical inactivity or real outreach is claimed.',actor) on conflict do nothing;
 end if;
 -- Reuse the owner's real account for one explicit synthetic test persona; no Auth user is created.
 if idx=1 then
 if not exists(select 1 from public.em_member_access a where a.community_id=c.id and a.user_id=actor) then
 insert into public.em_member_access(member_id,workspace_id,community_id,user_id,status,view_info,view_announcements,view_activities,can_reply) values(member_id,c.workspace_id,c.id,actor,'granted',true,true,true,true);
 end if;
 end if;
 end loop;
 if (select count(*) from public.members where community_id=c.id and archived_at is null)<>30 then raise exception 'Manifest did not produce exactly 30 active members; entire seed rolled back'; end if;
 idx:=0;
 foreach event_title in array array['Sunday Celebration Service','Youth Fellowship','Midweek Teaching Service','Prayer Meeting','Youth Leadership Meeting','Community Outreach'] loop
 idx:=idx+1;
 event_date:=(now() at time zone 'Africa/Accra')::date+case idx when 1 then 3 when 2 then 2 when 3 then 6 when 4 then 1 when 5 then 5 else 9 end;
 event_body:=case idx when 1 then 'Gather for worship, fellowship and a message of hope.' when 2 then 'Young adults connect through discussion, worship and practical learning.' when 3 then 'An evening of Bible teaching and questions.' when 4 then 'Pray together for our members, families and community.' when 5 then 'Plan youth ministry responsibilities and upcoming activities.' else 'Serve our neighbours through a coordinated outreach activity.' end;
 if not exists(select 1 from public.em_demo_objects where community_id=c.id and kind='event' and seed_key='event:'||idx) then
 insert into public.em_events(community_id,title,description,starts_at,ends_at,location,audience,status,created_by)
 values(c.id,'[Demo] '||event_title,'Demonstration event. '||event_body,(event_date+case when idx in (1,6) then time '09:00' else time '18:30' end) at time zone 'Africa/Accra',(event_date+case when idx in (1,6) then time '11:00' else time '20:00' end) at time zone 'Africa/Accra','ICGC New Breed','community','published',actor) returning id into record_id;
 insert into public.em_demo_objects(community_id,kind,record_id,seed_key) values(c.id,'event',record_id,'event:'||idx);
 end if;
 end loop;
 idx:=0;
 foreach poll_question in array array['Preferred Youth Fellowship Time','Next Outreach Activity','Youth Ministry Volunteer Interests'] loop
 idx:=idx+1;
 if not exists(select 1 from public.em_demo_objects where community_id=c.id and kind='poll' and seed_key='poll:'||idx) then
 insert into public.em_polls(community_id,question,status,closes_at,anonymous,audience,created_by) values(c.id,'[Demo] '||poll_question,'published',now()+interval '7 days',false,'community',actor) returning id into record_id;
 options:=case idx when 1 then array['Saturday 4 PM','Sunday 3 PM','Friday 6 PM'] when 2 then array['Neighbourhood clean-up','Food donation','School support'] else array['Worship and choir','Media and communications','Ushering','Prayer and outreach'] end;
 n:=0; foreach opt in array options loop n:=n+1;insert into public.em_poll_options(poll_id,label,position) values(record_id,opt,n); end loop;
 insert into public.em_demo_objects(community_id,kind,record_id,seed_key) values(c.id,'poll',record_id,'poll:'||idx);
 end if;
 end loop;
 idx:=0;
 foreach subject in array array['Sunday service reminder','Youth fellowship announcement','Prayer meeting notification','Outreach announcement','General community update'] loop
 idx:=idx+1;
 if not exists(select 1 from public.em_demo_objects where community_id=c.id and kind='announcement' and seed_key='announcement:'||idx) then
 body:='Demonstration announcement for ICGC New Breed: '||subject||'. Please see the Activities events and polls for details. Published as controlled sample content; no external messages were sent.';
 insert into public.em_shared_messages(community_id,sender_id,is_leader,subject,body) values(c.id,actor,true,'[Demo] '||subject,body) returning id into record_id;
 insert into public.em_demo_objects(community_id,kind,record_id,seed_key) values(c.id,'announcement',record_id,'announcement:'||idx);
 end if;
 end loop;
 select count(*) into n from public.em_demo_members d join public.em_member_birthdays b on b.member_id=d.member_id where d.community_id=c.id and exists(select 1 from generate_series((now() at time zone 'Africa/Accra')::date,(now() at time zone 'Africa/Accra')::date+7,interval '1 day') dt where em_private.birthday_date(extract(year from dt)::int,b.month,b.day,'feb28')=dt::date);
 if n>0 then perform em_private.activity_alert(c.id,'birthdays','demo-birthdays:'||(now() at time zone 'Africa/Accra')::date,n||' upcoming birthdays in synthetic profiles','Calculated from the synthetic profiles’ actual stored birthday dates. Automatic greetings remain opted out.','birthdays'); end if;
 perform em_private.activity_alert(c.id,'events','demo-events-upcoming','Upcoming demonstration events','Six upcoming church-themed events are available in Activities.','events');
 perform em_private.activity_alert(c.id,'engagement','demo-followup','Demonstration follow-up scenario','Synthetic inactivity scenario only; it is not a claim about genuine members.','engagement');
 return jsonb_build_object('before',before_count,'added',added,'total',30,'synthetic_members',(select count(*) from public.em_demo_members where community_id=c.id),'auth_users_created',0,'external_messages_sent',0);
end $$;
revoke all on function public.em_prepare_new_breed_demo(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.em_prepare_new_breed_demo(uuid,jsonb) to service_role;
commit;
