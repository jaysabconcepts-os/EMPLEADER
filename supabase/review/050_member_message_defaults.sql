-- Apply once after 030. Independent of deferred external-delivery migration 040.
-- Does not send/replay messages or change role, reply, archive or revoked status.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
alter table public.em_member_access alter column view_announcements set default true;
create or replace function public.em_register_member(p_token text,p_name text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare cid uuid; w uuid; mid uuid; matches integer; v_email text; uid uuid:=auth.uid(); a public.em_member_access;
begin
 if uid is null then raise exception 'Sign in to register'; end if;
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then raise exception 'Registration link is unavailable'; end if;
 if p_name is null or length(trim(p_name)) not between 1 and 200 then raise exception 'Enter your full name (1 to 200 characters)'; end if;
 select lower(trim(u.email)) into v_email from auth.users u where u.id=uid and u.email_confirmed_at is not null;
 if v_email is null then raise exception 'Verify your email before joining this community'; end if;
 select community_id into cid from public.em_registration_links where token_hash=encode(extensions.digest(p_token,'sha256'),'hex');
 if cid is null then raise exception 'Registration link is unavailable'; end if;
 -- Serialize registrations and rotation/disable under the same community lock.
 select workspace_id into strict w from public.communities where id=cid for update;
 if not exists(select 1 from public.em_registration_links where community_id=cid and enabled and token_hash=encode(extensions.digest(p_token,'sha256'),'hex')) then raise exception 'Registration link is unavailable'; end if;
 -- A previously linked identity is authoritative, even after an email change.
 select member_id into mid from public.em_member_access where community_id=cid and user_id=uid order by member_id limit 1;
 if mid is null then
  select count(*) into matches from public.members where community_id=cid and lower(trim(members.email))=v_email;
  if matches>1 then raise exception 'More than one member record matches. Contact your community leader'; end if;
  select id into mid from public.members where community_id=cid and lower(trim(members.email))=v_email;
 end if;
 if mid is not null then
  perform 1 from public.members where id=mid for update;
  if exists(select 1 from public.members where id=mid and archived_at is not null) then raise exception 'Contact your community leader to restore your membership'; end if;
  select * into a from public.em_member_access where member_id=mid for update;
  if a.status='revoked' then raise exception 'Contact your community leader to restore your access'; end if;
  if a.user_id is not null and a.user_id<>uid then raise exception 'This member record is linked to another account. Contact your community leader'; end if;
  if a.user_id=uid then return jsonb_build_object('community_name',(select name from public.communities where id=cid),'registered',true); end if;
 else
  insert into public.members(workspace_id,community_id,full_name,email,date_joined) values(w,cid,trim(p_name),v_email,current_date) returning id into mid;
 end if;
 -- Registered members can read community information and their messages; replies and activities stay off.
 insert into public.em_member_access(member_id,workspace_id,community_id,user_id,status,view_info,view_announcements,view_activities,can_reply)
 values(mid,w,cid,uid,'granted',true,true,false,false)
 on conflict(member_id) do update set user_id=uid,status='granted',view_info=true,view_announcements=true,view_activities=false,can_reply=false,updated_at=now();
 update public.em_invitations set status='cancelled' where member_id=mid and status='pending';
 insert into public.em_access_audit(workspace_id,community_id,member_id,actor_id,action) values(w,cid,mid,uid,'self_registered');
 return jsonb_build_object('community_name',(select name from public.communities where id=cid),'registered',true);
end $$;

-- Correct earlier self-registration defaults only if a leader has not subsequently
-- saved permissions. Preserve explicit restrictions, revoked and archived members.
update public.em_member_access a set view_info=true,view_announcements=true,updated_at=now()
from public.members m,auth.users u
where m.id=a.member_id and u.id=a.user_id and u.email_confirmed_at is not null
 and m.archived_at is null and a.status='granted' and (not a.view_info or not a.view_announcements)
 and exists(select 1 from public.em_access_audit log where log.member_id=a.member_id and log.action='self_registered')
 and not exists(select 1 from public.em_access_audit decision where decision.member_id=a.member_id
  and decision.action in ('permissions','revoke') and decision.created_at >=
   (select min(reg.created_at) from public.em_access_audit reg where reg.member_id=a.member_id and reg.action='self_registered'));
commit;
