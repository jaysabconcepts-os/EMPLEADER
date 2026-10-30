import fs from 'node:fs';
const sources=['supabase/review/001_member_access.sql','supabase/review/002_messaging.sql'];
const bodies=sources.map(file=>{
 const sql=fs.readFileSync(file,'utf8');
 if ((sql.match(/^begin;$/gm)||[]).length!==1 || (sql.match(/^commit;$/gm)||[]).length!==1) throw new Error('Expected one transaction in '+file);
 return `-- Source: ${file}\n`+sql.replace(/^begin;\n/m,'').replace(/^commit;\s*$/m,'');
});
const tables=['em_community_settings','em_member_access','em_invitations','em_access_audit','em_messages','em_conversations','em_message_recipients','em_deliveries','em_channel_consent','em_replies','em_conversation_reads','em_message_templates','em_messaging_audit'];
const list=tables.map(t=>`'${t}'`).join(',');
const sql=`-- EMPLEADER live rollout, explicitly authorized by the user.
-- Generated from the two reviewed migrations; apply THIS entire file ONCE.
-- Validated in isolated PostgreSQL WASM using the audited schema and synthetic records.
-- No external providers, paid services, invitations or outbound messages are activated.
-- Existing records and legacy policies are retained. Take an available backup first.
-- If any statement fails before COMMIT, the transaction cannot commit partial changes.
begin;
set local em.reviewed = 'yes';
set local lock_timeout = '5s';
set local statement_timeout = '60s';
set local idle_in_transaction_session_timeout = '60s';

${bodies.join('\n\n')}

-- Abort rather than committing a partially prepared feature schema.
do $$ begin
 if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='public' and c.relname in (${list}) and c.relkind='r' and c.relrowsecurity)<>13 then
   raise exception 'Expected 13 new feature tables with RLS enabled';
 end if;
end $$;
commit;

-- Final result contains readiness metadata only, never member records or tokens.
select
 (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in (${list}) and c.relkind='r') as feature_tables,
 (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in (${list}) and c.relkind='r' and c.relrowsecurity) as feature_tables_with_rls,
 to_regprocedure('public.em_accept_invitation(text)') is not null as member_access_rpc_ready,
 to_regprocedure('public.em_messaging_overview(uuid)') is not null as messaging_rpc_ready;
`;
fs.writeFileSync('supabase/review/010_live_rollout.sql',sql);
console.log('Generated supabase/review/010_live_rollout.sql');
