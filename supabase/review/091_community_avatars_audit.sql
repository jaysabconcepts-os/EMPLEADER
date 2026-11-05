-- Read-only. No logo data or community identities returned.
select
 (select relrowsecurity from pg_class where oid=to_regclass('public.em_community_avatars')) as avatar_rls,
 not has_table_privilege('authenticated','public.em_community_avatars','SELECT') as raw_logos_hidden,
 to_regprocedure('public.em_community_avatars()') is not null as avatar_read_rpc,
 to_regprocedure('public.em_set_community_avatar(uuid,text,text)') is not null as avatar_write_rpc,
 not has_function_privilege('anon','public.em_set_community_avatar(uuid,text,text)','EXECUTE') as anonymous_changes_denied;
