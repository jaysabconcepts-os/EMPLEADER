-- Database-owner-only, reversible archival of explicitly reviewed snapshots.
-- Call only after saving a private backup and investigating every supplied record.
begin;
create table public.em_fixture_archive_audit (
 batch_id uuid not null,kind text not null,record_key text not null,community_id uuid not null,
 before_record jsonb not null,archived_at timestamptz not null default now(),
 primary key(batch_id,kind,record_key)
);
alter table public.em_fixture_archive_audit enable row level security;
revoke all on public.em_fixture_archive_audit from public,anon,authenticated;
create function public.em_archive_reviewed_fixtures(p_community uuid,p_records jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare batch uuid:=gen_random_uuid(); item jsonb; old_record jsonb; expected jsonb; kind text; target text; record_id uuid; count_archived int:=0; begin
 if current_user not in ('postgres','supabase_admin') or session_user not in ('postgres','supabase_admin') then raise exception 'Database owner required'; end if;
 if jsonb_typeof(p_records)<>'array' or jsonb_array_length(p_records)=0 then raise exception 'Reviewed snapshots required'; end if;
 perform id from public.communities where id=p_community for update;
 for item in select value from jsonb_array_elements(p_records) loop
  kind:=item->>'kind';expected:=item->'record';record_id:=coalesce(expected->>'id',expected->>'member_id')::uuid;
  target:=case kind when 'member' then 'members' when 'event' then 'em_events' when 'poll' then 'em_polls' when 'announcement' then 'em_shared_messages' when 'direct_message' then 'em_messages' when 'followup' then 'em_followups' when 'notification' then 'em_activity_notifications' when 'group_description' then 'groups' else null end;
  if target is null or record_id is null then raise exception 'Unsupported fixture snapshot'; end if;
  if kind='member' and not exists(select 1 from public.em_demo_members where community_id=p_community and member_id=record_id) then raise exception 'Member is not a registered fixture'; end if;
  if kind in ('event','poll','announcement','direct_message') and not exists(select 1 from public.em_demo_objects d where d.community_id=p_community and d.record_id=(expected->>'id')::uuid and d.kind=item->>'kind') then raise exception 'Object is not a registered fixture'; end if;
  if kind='followup' and not exists(select 1 from public.em_demo_members where community_id=p_community and member_id=record_id) then raise exception 'Follow-up is not for a fixture'; end if;
  if kind='notification' and coalesce(expected->>'dedupe_key','') not like 'demo-%' and coalesce(expected->>'dedupe_key','') not like 'demo:%' and not exists(select 1 from public.em_demo_objects d where d.community_id=p_community and d.kind='event' and expected->>'dedupe_key' like 'rsvp:'||d.record_id||':%') then raise exception 'Notification is not a fixture'; end if;
  if kind='group_description' and expected->>'description'<>'Community group prepared for the final-year demonstration.' then raise exception 'Group description is not a fixture placeholder'; end if;
  execute format('select to_jsonb(t) from public.%I t where community_id=$1 and %I=$2 for update',target,case when kind='followup' then 'member_id' else 'id' end) into old_record using p_community,record_id;
  if old_record is null or (old_record-'archived_at'-'updated_at') is distinct from (expected-'archived_at'-'updated_at') then raise exception 'Record changed since review; archive aborted (%)',kind; end if;
  if old_record->>'archived_at' is null then
   insert into public.em_fixture_archive_audit(batch_id,kind,record_key,community_id,before_record) values(batch,kind,record_id::text,p_community,old_record);
   if kind='group_description' then update public.groups set description='' where id=record_id and community_id=p_community;
   else execute format('update public.%I set archived_at=now() where community_id=$1 and %I=$2',target,case when kind='followup' then 'member_id' else 'id' end) using p_community,record_id; end if;
   count_archived:=count_archived+1;
  end if;
 end loop;
 return jsonb_build_object('batch_id',batch,'archived',count_archived,'hard_deleted',0);
end $$;
revoke all on function public.em_archive_reviewed_fixtures(uuid,jsonb) from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
