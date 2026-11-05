-- Read-only. No user identifiers or images returned.
select
 (select relrowsecurity from pg_class where oid=to_regclass('public.em_profile_pictures')) as profile_picture_rls,
 not has_table_privilege('authenticated','public.em_profile_pictures','SELECT') as raw_pictures_hidden,
 to_regprocedure('public.em_set_profile_picture(text)') is not null as own_picture_rpc,
 not has_function_privilege('anon','public.em_set_profile_picture(text)','EXECUTE') as anonymous_writes_denied;
