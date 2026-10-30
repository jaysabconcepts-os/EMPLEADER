-- Read-only verification after 030; no tokens, email addresses or member records.
select
 (select relrowsecurity from pg_class where oid=to_regclass('public.em_registration_links')) as registration_rls,
 to_regprocedure('public.em_registration_preview(text)') is not null as preview_rpc,
 to_regprocedure('public.em_registration_link(uuid,text)') is not null as management_rpc,
 to_regprocedure('public.em_register_member(text,text)') is not null as registration_rpc,
 has_function_privilege('anon','public.em_registration_preview(text)','EXECUTE') as anon_preview_allowed,
 not has_function_privilege('anon','public.em_register_member(text,text)','EXECUTE') as anon_registration_denied,
 not has_function_privilege('anon','public.em_registration_link(uuid,text)','EXECUTE') as anon_management_denied,
 not has_table_privilege('authenticated','public.em_registration_links','SELECT') as raw_links_hidden;
