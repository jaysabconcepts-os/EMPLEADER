-- READ ONLY. Run after 020 through an authorized connection. No member records.
select jsonb_build_object(
 'new_tables', (select jsonb_agg(jsonb_build_object('table',c.relname,'rls',c.relrowsecurity) order by c.relname)
  from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname in
  ('em_profiles','em_community_memberships','em_administrator_invitations','em_events','em_event_rsvps','em_polls','em_poll_options','em_poll_votes')),
 'account_rpc',to_regprocedure('public.em_account_context()') is not null,
 'events_rpc',to_regprocedure('public.em_save_event(uuid,uuid,jsonb)') is not null,
 'polls_rpc',to_regprocedure('public.em_save_poll(uuid,uuid,jsonb)') is not null,
 'participation_rpcs',to_regprocedure('public.em_rsvp(uuid,text)') is not null and to_regprocedure('public.em_vote(uuid,uuid)') is not null,
 'member_scope_mismatches',(select count(*) from public.em_member_access a join public.members m on m.id=a.member_id where (a.workspace_id,a.community_id) is distinct from (m.workspace_id,m.community_id)),
 'conversation_scope_mismatches',(select count(*) from public.em_conversations c join public.members m on m.id=c.member_id where (c.workspace_id,c.community_id) is distinct from (m.workspace_id,m.community_id)),
 'policies',(select jsonb_agg(jsonb_build_object('table',tablename,'policy',policyname,'command',cmd) order by tablename,policyname) from pg_policies where schemaname='public' and policyname like 'em_%'),
 'anon_platform_rpc_execute',case when to_regprocedure('public.em_account_context()') is null then null else has_function_privilege('anon','public.em_account_context()','EXECUTE') end
) as community_platform_audit;
