-- READ ONLY. Run on the intended rollout database before 110.
-- Metadata only: no member records, dates, credentials, messages or notes.
-- Prerequisite presence does not prove that function definitions match the reviewed files.
select jsonb_build_object(
 'database',current_database(),
 'checked_at',now(),
 'prerequisite_tables',(select jsonb_agg(jsonb_build_object('name',name,'present',to_regclass('public.'||name) is not null)) from unnest(array[
 'members','communities','groups','group_members','em_community_memberships','em_community_settings','em_member_access',
 'em_shared_messages','em_replies','em_conversations','em_messages','em_message_recipients','em_deliveries','em_messaging_audit',
 'em_events','em_event_rsvps','em_polls','em_poll_votes'
 ]) name),
 'prerequisite_functions',(select jsonb_agg(jsonb_build_object('signature',signature,'present',to_regprocedure(signature) is not null)) from unnest(array[
 'em_private.manage_community(uuid)','em_private.inbox_enabled(uuid)','public.em_import_members(uuid,jsonb)',
 'public.em_account_context()','public.em_community_message(uuid,text,text,text,uuid[],text,uuid,timestamp with time zone)'
 ]) signature),
 'existing_activity_tables',(select coalesce(jsonb_agg(c.relname),'[]'::jsonb) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in (
 'em_activity_notifications','em_notification_reads','em_notification_preferences','em_member_birthdays','em_birthday_settings','em_birthday_deliveries','em_followups')),
 'required_columns',(select jsonb_agg(jsonb_build_object('table',t,'column',col,'present',exists(select 1 from information_schema.columns c where c.table_schema='public' and c.table_name=t and c.column_name=col))) from (values
 ('members','date_of_birth'),('members','archived_at'),('members','community_id'),('em_messages','community_id'),('em_messages','audience_type'),('em_messages','audience_ids'),('em_member_access','updated_at'),('em_shared_messages','legacy_message_id'),('em_polls','anonymous')
 ) requirements(t,col)),
 'cron_installed',exists(select 1 from pg_extension where extname='pg_cron'),
 'migration_state',case when to_regprocedure('public.em_activity_hub(uuid)') is not null then 'Activities RPC already exists; inspect before applying 110' else 'Activities RPC absent; inspect prerequisites before applying 110' end
);
