-- READ ONLY. Run AFTER applying 110 to the intended database.
-- No scheduler invocation: this script cannot send greetings or generate notifications.
select jsonb_build_object(
 'checked_at',now(),
 'tables',(select jsonb_agg(jsonb_build_object('name',name,'present',c.oid is not null,'rls',coalesce(c.relrowsecurity,false),
 'anon_select',case when c.oid is null then null else has_table_privilege('anon',c.oid,'SELECT') end,
 'authenticated_select',case when c.oid is null then null else has_table_privilege('authenticated',c.oid,'SELECT') end))
 from unnest(array['em_activity_notifications','em_notification_reads','em_notification_preferences','em_member_birthdays','em_birthday_settings','em_birthday_deliveries','em_followups']) name
 left join pg_namespace n on n.nspname='public' left join pg_class c on c.relnamespace=n.oid and c.relname=name),
 'public_rpc_security',(select jsonb_agg(jsonb_build_object('function',p.proname,'security_definer',p.prosecdef,'configuration',p.proconfig,
 'anon_execute',has_function_privilege('anon',p.oid,'EXECUTE'),'authenticated_execute',has_function_privilege('authenticated',p.oid,'EXECUTE'),'service_execute',has_function_privilege('service_role',p.oid,'EXECUTE')))
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in (
 'em_activity_hub','em_activity_members','em_activity_update','em_run_activity_jobs','em_save_activity_member','em_get_member_birthday','em_my_birthday_preferences','em_activity_insights','em_followup_conversation')),
 'private_client_execution',(select coalesce(jsonb_agg(p.proname),'[]'::jsonb) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='em_private'
 and p.proname in ('activity_trackable','birthday_date','activity_alert','birthday_publish','activity_record_alert','activity_community_created','activity_rsvp_alert')
 and (has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE'))),
 'automatic_greetings_enabled',(select count(*) from public.em_birthday_settings where enabled),
 'cron_installed',exists(select 1 from pg_extension where extname='pg_cron')
);
-- Expected: seven present RLS tables, no direct client SELECT; nine RPCs;
-- no anonymous RPC execution; scheduler denied to authenticated and allowed to service_role;
-- other RPCs allowed to authenticated; empty private_client_execution; zero auto greetings initially.
-- After 111, inspect cron.job and cron.job_run_details using the commands in that script.
