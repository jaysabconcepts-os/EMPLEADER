-- Apply once after 030. No provider calls or existing data changes.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
create table public.em_external_jobs (
 id uuid primary key default gen_random_uuid(),
 message_id uuid not null references public.em_messages(id),
 member_id uuid not null references public.members(id),
 community_id uuid not null references public.communities(id),
 channel text not null check(channel in ('email','whatsapp')),
 destination text not null,
 status text not null check(status in ('pending','processing','accepted','failed','skipped','unknown')),
 provider_id text, last_error text, started_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(message_id,channel,destination)
);
create index em_external_jobs_queue on public.em_external_jobs(community_id,created_at) where status='pending';
alter table public.em_external_jobs enable row level security;
revoke all on public.em_external_jobs from public,anon,authenticated;

create function public.em_external_consent(p_member uuid,p_channel text default null,p_opted_in boolean default null,p_evidence text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare m public.members; dest text; begin
 select * into strict m from public.members where id=p_member for update;
 if not em_private.manage_community(m.community_id) then raise exception 'Not authorized'; end if;
 if p_channel is not null then
  if p_channel not in ('email','whatsapp') or p_opted_in is null or length(trim(coalesce(p_evidence,''))) not between 5 and 500 then raise exception 'Choose Email or WhatsApp and record consent evidence (5 to 500 characters)'; end if;
  dest:=em_private.destination(p_channel,m.email,m.phone);
  if dest is null then raise exception 'Save a valid email or international phone number on the member record first'; end if;
  insert into public.em_channel_consent(member_id,channel,destination,opted_in,evidence) values(m.id,p_channel,dest,p_opted_in,trim(p_evidence))
  on conflict(member_id,channel) do update set destination=excluded.destination,opted_in=excluded.opted_in,evidence=excluded.evidence,updated_at=now();
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('channel',channel,'opted_in',opted_in,'destination',destination)) from public.em_channel_consent where member_id=m.id and channel in ('email','whatsapp')),'[]'::jsonb);
end $$;

create function public.em_send_community_channels(p_community uuid,p_subject text,p_body text,p_audience text,p_ids uuid[],p_channels text[],p_action text,p_message uuid default null,p_scheduled_at timestamptz default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb; mid uuid; r record; ch text; dest text; state text; queued integer:=0; begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 if p_channels is null or cardinality(p_channels)=0 or not p_channels<@array['in_app','email','whatsapp']::text[] or array_position(p_channels,null) is not null then raise exception 'Choose Inbox, Email or WhatsApp'; end if;
 if not 'in_app'=any(p_channels) then raise exception 'Keep member inbox selected for message history'; end if;
 if 'email'=any(p_channels) and nullif(trim(p_subject),'') is null then raise exception 'Email requires a subject'; end if;
 if 'whatsapp'=any(p_channels) and length(p_body)>1000 then raise exception 'WhatsApp updates must be 1,000 characters or fewer'; end if;
 if p_action='schedule' and cardinality(p_channels)>1 then raise exception 'External scheduling is not enabled. Send now or save a draft'; end if;
 result:=public.em_community_message(p_community,p_subject,p_body,p_audience,p_ids,p_action,p_message,p_scheduled_at);
 mid:=(result->>'id')::uuid;
 update public.em_messages set channels=p_channels where id=mid;
 if p_action='send' then
  for r in select m.* from public.em_message_recipients rec join public.members m on m.id=rec.member_id where rec.message_id=mid and m.community_id=p_community order by m.id loop
   foreach ch in array p_channels loop
    if ch='in_app' then continue; end if;
    dest:=em_private.destination(ch,r.email,r.phone);
    state:=case when dest is null or r.archived_at is not null then 'skipped'
     when ch='whatsapp' and not exists(select 1 from public.em_channel_consent c where c.member_id=r.id and c.channel=ch and c.destination=dest and c.opted_in) then 'skipped'
     when exists(select 1 from public.em_channel_consent c join public.members m on m.id=c.member_id where m.community_id=p_community and c.channel=ch and c.destination=dest and not c.opted_in) then 'skipped'
     else 'pending' end;
    insert into public.em_external_jobs(message_id,member_id,community_id,channel,destination,status,last_error)
     values(mid,r.id,p_community,ch,coalesce(dest,''),state,case when state='skipped' then 'Missing destination, consent, or active membership' end) on conflict do nothing;
    if state='pending' then queued:=queued+1; end if;
   end loop;
  end loop;
 end if;
 return result || jsonb_build_object('queued',queued,'notice',case when p_action='send' then format('Inbox publication complete. %s external deliveries queued; provider acceptance will be recorded separately.',queued) else result->>'notice' end);
end $$;

create function public.em_external_history(p_community uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 return jsonb_build_object('drafts',coalesce((select jsonb_object_agg(id::text,channels) from public.em_messages where community_id=p_community and status='draft'),'{}'::jsonb),'pending',(select count(*) from public.em_external_jobs where community_id=p_community and status='pending'),'jobs',coalesce((select jsonb_agg(to_jsonb(x)) from (select j.id,m.full_name,j.channel,j.status,j.last_error,j.created_at from public.em_external_jobs j join public.members m on m.id=j.member_id where j.community_id=p_community order by j.created_at desc limit 100) x),'[]'::jsonb));
end $$;

-- Service-role only: the HTTP endpoint must authorize the caller's community first.
create function public.em_claim_external_jobs(p_community uuid,p_channels text[]) returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.em_external_jobs; result jsonb:='[]'; current_dest text; begin
 -- Ambiguous attempts are never automatically resent (WhatsApp has no resend key).
 update public.em_external_jobs set status='unknown',last_error='Previous attempt timed out; reconcile with provider before resending',updated_at=now() where community_id=p_community and status='processing' and started_at<now()-interval '5 minutes';
 for j in select * from public.em_external_jobs where community_id=p_community and status='pending' and channel=any(p_channels) order by created_at,id limit 5 for update skip locked loop
  perform 1 from public.members where id=j.member_id for update;
  select em_private.destination(j.channel,email,phone) into current_dest from public.members where id=j.member_id and archived_at is null and community_id=j.community_id;
  if current_dest is distinct from j.destination or (j.channel='whatsapp' and not exists(select 1 from public.em_channel_consent where member_id=j.member_id and channel=j.channel and destination=j.destination and opted_in))
   or exists(select 1 from public.em_channel_consent c join public.members m on m.id=c.member_id where m.community_id=j.community_id and c.channel=j.channel and c.destination=j.destination and not c.opted_in)
   or not exists(select 1 from public.em_messages m where m.id=j.message_id and exists(select 1 from public.em_community_memberships a where a.community_id=m.community_id and a.user_id=m.created_by and a.role in ('owner','administrator'))) then
   update public.em_external_jobs set status='skipped',last_error='Recipient consent, destination, membership or sender authority changed',updated_at=now() where id=j.id; continue;
  end if;
  update public.em_external_jobs set status='processing',started_at=now(),updated_at=now() where id=j.id;
  result:=result || jsonb_build_array((select jsonb_build_object('id',j.id,'channel',j.channel,'destination',j.destination,'subject',m.subject,'body',m.body,'community',c.name) from public.em_messages m join public.communities c on c.id=j.community_id where m.id=j.message_id));
 end loop;
 return result;
end $$;
create function public.em_finish_external_job(p_job uuid,p_status text,p_provider text default null,p_error text default null) returns void language plpgsql security definer set search_path='' as $$
begin
 if p_status not in ('accepted','failed','unknown') or p_status is null then raise exception 'Invalid delivery result'; end if;
 update public.em_external_jobs set status=p_status,provider_id=p_provider,last_error=left(p_error,300),updated_at=now() where id=p_job and status='processing';
end $$;
revoke all on function public.em_external_consent(uuid,text,boolean,text),public.em_send_community_channels(uuid,text,text,text,uuid[],text[],text,uuid,timestamptz),public.em_external_history(uuid),public.em_claim_external_jobs(uuid,text[]),public.em_finish_external_job(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.em_external_consent(uuid,text,boolean,text),public.em_send_community_channels(uuid,text,text,text,uuid[],text[],text,uuid,timestamptz),public.em_external_history(uuid) to authenticated;
grant execute on function public.em_claim_external_jobs(uuid,text[]),public.em_finish_external_job(uuid,text,text,text) to service_role;
commit;
