-- Read-only. Run after 040. All checks should be true. No contacts or tokens.
select
 (select relrowsecurity from pg_class where oid=to_regclass('public.em_external_jobs')) as outbox_rls,
 not has_table_privilege('authenticated','public.em_external_jobs','SELECT') as raw_jobs_hidden,
 to_regprocedure('public.em_send_community_channels(uuid,text,text,text,uuid[],text[],text,uuid,timestamptz)') is not null as send_rpc,
 not has_function_privilege('anon','public.em_external_consent(uuid,text,boolean,text)','EXECUTE') as anonymous_consent_denied,
 not has_function_privilege('anon','public.em_external_history(uuid)','EXECUTE') as anonymous_history_denied,
 not has_function_privilege('authenticated','public.em_claim_external_jobs(uuid,text[])','EXECUTE') as client_claim_denied,
 has_function_privilege('service_role','public.em_claim_external_jobs(uuid,text[])','EXECUTE') as service_claim_allowed,
 not has_function_privilege('authenticated','public.em_finish_external_job(uuid,text,text,text)','EXECUTE') as client_results_denied;
