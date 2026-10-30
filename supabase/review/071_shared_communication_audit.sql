-- Read-only. No messages, contact details or tokens are returned.
select
 (select count(*)=2 and bool_and(c.relrowsecurity) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('em_shared_messages','em_shared_reads') and c.relkind='r') as shared_tables_rls,
 to_regprocedure('public.em_shared_channels(uuid)') is not null as channels_rpc,
 to_regprocedure('public.em_shared_thread(uuid,uuid,timestamptz,uuid)') is not null as history_rpc,
 to_regprocedure('public.em_shared_post(uuid,uuid,text,text,uuid)') is not null as posting_rpc,
 to_regprocedure('public.em_shared_mark_read(uuid,uuid,timestamptz)') is not null as read_rpc,
 not has_table_privilege('authenticated','public.em_shared_messages','SELECT') as raw_messages_hidden,
 not has_table_privilege('authenticated','public.em_shared_reads','SELECT') as raw_read_markers_hidden,
 not has_function_privilege('anon','public.em_shared_channels(uuid)','EXECUTE') as anonymous_channels_denied,
 not has_function_privilege('anon','public.em_shared_post(uuid,uuid,text,text,uuid)','EXECUTE') as anonymous_posting_denied,
 (select count(*) from public.em_shared_messages m join public.groups g on g.id=m.group_id where g.community_id<>m.community_id) as group_scope_mismatches,
 (select count(*) from public.em_shared_messages m join public.em_shared_messages p on p.id=m.parent_id where m.community_id<>p.community_id or m.group_id is distinct from p.group_id or p.parent_id is not null) as reply_scope_mismatches,
 (select count(*) from public.em_shared_messages s join public.em_messages m on m.id=s.legacy_message_id where m.audience_type='members' or m.status<>'published') as invalid_legacy_backfills;
