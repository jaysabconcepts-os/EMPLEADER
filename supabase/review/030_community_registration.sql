-- Apply once after 020. Additive only; no existing member permissions are changed.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';
create table public.em_registration_links (
 community_id uuid primary key references public.communities(id),
 token_hash text not null unique,
 enabled boolean not null default true,
 created_by uuid not null references auth.users(id),
 updated_at timestamptz not null default now()
);
alter table public.em_registration_links enable row level security;
revoke all on public.em_registration_links from public,anon,authenticated;

create function public.em_registration_link(p_community uuid,p_action text default 'status') returns jsonb
language plpgsql security definer set search_path='' as $$
declare t text; enabled boolean;
begin
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 perform 1 from public.communities where id=p_community for update;
 if p_action='rotate' then
  t:=encode(extensions.gen_random_bytes(32),'hex');
  insert into public.em_registration_links(community_id,token_hash,created_by) values(p_community,encode(extensions.digest(t,'sha256'),'hex'),auth.uid())
  on conflict(community_id) do update set token_hash=excluded.token_hash,enabled=true,created_by=excluded.created_by,updated_at=now();
 elsif p_action='disable' then
  update public.em_registration_links set enabled=false,updated_at=now() where community_id=p_community;
 elsif p_action is distinct from 'status' then raise exception 'Unsupported action'; end if;
 select l.enabled into enabled from public.em_registration_links l where community_id=p_community;
 return jsonb_build_object('enabled',coalesce(enabled,false),'token',t);
end $$;

-- Possession of the shared link reveals only the community's public display name.
create function public.em_registration_preview(p_token text) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('name',c.name) from public.em_registration_links l
 join public.communities c on c.id=l.community_id
 where p_token ~ '^[a-f0-9]{64}$' and l.token_hash=encode(extensions.digest(p_token,'sha256'),'hex') and l.enabled
$$;

create function public.em_register_member(p_token text,p_name text) returns jsonb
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
 -- Never inherit permissive defaults or grant content access on registration.
 insert into public.em_member_access(member_id,workspace_id,community_id,user_id,status,view_info,view_announcements,view_activities,can_reply)
 values(mid,w,cid,uid,'granted',false,false,false,false)
 on conflict(member_id) do update set user_id=uid,status='granted',view_info=false,view_announcements=false,view_activities=false,can_reply=false,updated_at=now();
 update public.em_invitations set status='cancelled' where member_id=mid and status='pending';
 insert into public.em_access_audit(workspace_id,community_id,member_id,actor_id,action) values(w,cid,mid,uid,'self_registered');
 return jsonb_build_object('community_name',(select name from public.communities where id=cid),'registered',true);
end $$;
revoke all on function public.em_registration_link(uuid,text),public.em_registration_preview(text),public.em_register_member(text,text) from public,anon,authenticated;
grant execute on function public.em_registration_preview(text) to anon,authenticated;
grant execute on function public.em_registration_link(uuid,text),public.em_register_member(text,text) to authenticated;
commit;
