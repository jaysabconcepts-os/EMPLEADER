-- Read-only. No member identities, content or credentials.
select
 to_regprocedure('public.em_register_member(text,text)') is not null as registration_rpc,
 (select column_default='true' from information_schema.columns where table_schema='public' and table_name='em_member_access' and column_name='view_announcements') as messages_default_on,
 (select column_default='false' from information_schema.columns where table_schema='public' and table_name='em_member_access' and column_name='can_reply') as replies_default_off,
 not has_function_privilege('anon','public.em_register_member(text,text)','EXECUTE') as anonymous_registration_denied;
