-- Apply once after 080. Community managers can change only their own branding.
begin;
set local lock_timeout='5s';
create table public.em_community_avatars (
 community_id uuid primary key references public.communities(id) on delete cascade,
 kind text not null check(kind='image'),
 value text not null check(length(value)<=2097200),
 check (value ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$'),
 check (octet_length(decode(split_part(value,',',2),'base64'))<=1572864)
);
alter table public.em_community_avatars enable row level security;
revoke all on public.em_community_avatars from public,anon,authenticated;
create function public.em_community_avatars() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(a.community_id,jsonb_build_object('kind',a.kind,'value',a.value)),'{}'::jsonb)
 from public.em_community_avatars a where exists (
 select 1 from jsonb_array_elements(public.em_account_context()->'communities') c where c->>'id'=a.community_id::text)
$$;
create function public.em_set_community_avatar(p_community uuid,p_kind text,p_value text) returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.communities where id=p_community for update;
 if not em_private.manage_community(p_community) then raise exception 'Not authorized'; end if;
 if p_kind='initials' then delete from public.em_community_avatars where community_id=p_community;
 else insert into public.em_community_avatars values(p_community,p_kind,p_value)
 on conflict(community_id) do update set kind=excluded.kind,value=excluded.value; end if;
end $$;
revoke all on function public.em_community_avatars(),public.em_set_community_avatar(uuid,text,text) from public,anon,authenticated;
grant execute on function public.em_community_avatars(),public.em_set_community_avatar(uuid,text,text) to authenticated;
notify pgrst, 'reload schema';
commit;
