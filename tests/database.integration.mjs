// Run against an ephemeral PostgreSQL WASM instance. Never connects to Supabase.
// Requires EMPLEADER_SCHEMA_AUDIT pointing to the locally extracted audit JSON.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
const modules = process.env.EMPLEADER_DB_TEST_MODULES || '/tmp/empleader-db-check/node_modules';
const { PGlite } = await import(pathToFileURL(path.join(modules, '@electric-sql/pglite/dist/index.js')));
const { pgcrypto } = await import(pathToFileURL(path.join(modules, '@electric-sql/pglite/dist/contrib/pgcrypto.js')));
const audit = JSON.parse(fs.readFileSync(process.env.EMPLEADER_SCHEMA_AUDIT || '/tmp/empleader-full-audit.json', 'utf8'));
const db = new PGlite({ extensions: { pgcrypto } });
const quote = value => '"' + value.replaceAll('"', '""') + '"';
const literal = value => "'" + value.replaceAll("'", "''") + "'";
let checks = 0;
const check = (name, action) => { action(); checks++; console.log('PASS', name); };
const reject = async (name, action, pattern) => { await assert.rejects(action, pattern); checks++; console.log('PASS', name); };
const query = async (sql, args = []) => (await db.query(sql, args)).rows;
const scalar = async (sql, args = []) => Object.values((await query(sql, args))[0])[0];
const login = async user => {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
  await db.exec('set role authenticated');
};
const rpc = async (name, args = []) => scalar(`select public.${name}(${args.map((_,i)=>'$'+(i+1)).join(',')})`,args);
try {
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema extensions;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to authenticated,anon; grant execute on function auth.uid() to authenticated,anon;
    create extension pgcrypto with schema extensions;`);
  for (const table of audit.table_security) {
    const columns = audit.columns.filter(c => c.table_name === table.table_name).map(c => {
      const type = c.udt_name.startsWith('_') ? c.udt_name.slice(1)+'[]' : c.udt_name;
      return `${quote(c.column_name)} ${type}${c.column_default ? ' default '+c.column_default : ''}${c.is_nullable==='NO'?' not null':''}`;
    });
    await db.exec(`create table public.${quote(table.table_name)}(${columns.join(',')})`);
  }
  for (const constraint of [...audit.constraints].sort((a,b)=>(a.constraint_type==='f')-(b.constraint_type==='f'))) {
    await db.exec(`alter table public.${quote(constraint.table_name)} add constraint ${quote(constraint.constraint_name)} ${constraint.definition}`);
  }
  const functions = [...audit.functions].sort((a,b)=> {
    const rank = n => n==='em_is_workspace_owner'?0:n==='em_is_workspace_admin'?1:2;
    return rank(a.function_name)-rank(b.function_name);
  });
  for (const fn of functions) await db.exec(fn.definition);
  for (const fn of functions) {
    const identity = `public.${quote(fn.function_name)}(${fn.arguments})`;
    await db.exec(`revoke all on function ${identity} from public,anon,authenticated,service_role`);
    for (const acl of fn.privileges || ['=X/postgres']) {
      const [role, permissions] = acl.split('=');
      if (permissions.includes('X')) await db.exec(`grant execute on function ${identity} to ${role ? quote(role) : 'public'}`);
    }
  }
  for (const grant of audit.table_grants) await db.exec(`grant ${grant.privilege_type} on public.${quote(grant.table_name)} to ${grant.grantee==='PUBLIC'?'public':quote(grant.grantee)}`);
  for (const table of audit.table_security) if (table.rls_enabled) await db.exec(`alter table public.${quote(table.table_name)} enable row level security`);
  for (const policy of audit.policies.filter(p=>p.schemaname==='public')) {
    await db.exec(`create policy ${quote(policy.policyname)} on public.${quote(policy.tablename)} as ${policy.permissive} for ${policy.cmd} to ${policy.roles.map(r=>r==='public'?'public':quote(r)).join(',')}${policy.qual?' using ('+policy.qual+')':''}${policy.with_check?' with check ('+policy.with_check+')':''}`);
  }
  const triggers = new Map();
  for (const t of audit.triggers) {
    const key=t.event_object_table+'.'+t.trigger_name;
    if (!triggers.has(key)) triggers.set(key,{...t,events:[]});
    triggers.get(key).events.push(t.event_manipulation);
  }
  for (const t of triggers.values()) await db.exec(`create trigger ${quote(t.trigger_name)} ${t.action_timing} ${t.events.join(' or ')} on public.${quote(t.event_object_table)} for each row ${t.action_statement}`);
  const [owner,member,outsider,leader] = Array.from({length:4},()=>randomUUID());
  const [w1,w2,c1,c2,c3,m1,m2,m3] = Array.from({length:8},()=>randomUUID());
  for (const [id,email] of [[owner,'owner@example.test'],[member,'member@example.test'],[outsider,'outsider@example.test'],[leader,'leader@example.test']]) await db.query('insert into auth.users values($1,$2,now())',[id,email]);
  await db.query('insert into public.workspaces(id,name,created_by) values($1,$2,$3),($4,$5,$6)',[w1,'Test workspace',owner,w2,'Unrelated workspace',outsider]);
  for (const [id,w,name,uid] of [[c1,w1,'Community A',owner],[c2,w1,'Community B',owner],[c3,w2,'Unrelated community',outsider]]) await db.query('insert into public.communities(id,workspace_id,name,owner_id) values($1,$2,$3,$4)',[id,w,name,uid]);
  for (const [id,c,name,email] of [[m1,c1,'Member A','member@example.test'],[m2,c2,'Member B','member@example.test'],[m3,c1,'Managed member','managed@example.test']]) await db.query('insert into public.members(id,workspace_id,community_id,full_name,email) values($1,$2,$3,$4,$5)',[id,w1,c,name,email]);
  await db.query("insert into public.community_access(workspace_id,community_id,user_id,role) values($1,$2,$3,'leader')",[w1,c1,leader]);
  await login(leader);
  const before = {workspaces:await scalar('select count(*)::int from public.workspaces'),members:await scalar('select count(*)::int from public.members'),access:await scalar('select count(*)::int from public.community_access')};
  await db.exec('reset role');
  const oldPolicyCount=await scalar("select count(*)::int from pg_policies where schemaname='public'");
  await reject('standalone source migration requires explicit review opt-in',()=>db.exec(fs.readFileSync('supabase/review/001_member_access.sql','utf8')),/Review the schema/);
  await db.exec('rollback');
  const rollout=await db.exec(fs.readFileSync('supabase/review/010_live_rollout.sql','utf8'));
  const readiness=rollout.at(-1).rows[0];
  check('combined rollout reports all feature tables protected',()=>assert.deepEqual(readiness,{feature_tables:13,feature_tables_with_rls:13,member_access_rpc_ready:true,messaging_rpc_ready:true}));
  console.log('PASS both migrations execute against reconstructed audited schema'); checks++;
  const legacyPolicies=await scalar("select count(*)::int from pg_policies where schemaname='public' and tablename not like 'em_%'");
  check('legacy policy count preserved',()=>assert.equal(legacyPolicies,oldPolicyCount));
  await login(leader);
  const after={workspaces:await scalar('select count(*)::int from public.workspaces'),members:await scalar('select count(*)::int from public.members'),access:await scalar('select count(*)::int from public.community_access')};
  check('existing leader reads preserved',()=>assert.deepEqual(after,before));
  await login(owner);
  const perms={mode:'invitation',view_info:true,view_announcements:true,view_activities:true,can_reply:true};
  for (const c of [c1,c2]) await rpc('em_set_community_settings',[w1,c,perms]);
  assert.equal(await scalar('select member_portal_enabled from public.communities where id=$1',[c1]),true);
  check('existing portal flag synchronized',()=>{});
  const invite1=await rpc('em_change_member_access',[m1,'invite',perms]);
  const invite2=await rpc('em_change_member_access',[m2,'invite',perms]);
  check('secure tokens are generated',()=>assert.match(invite1.token,/^[a-f0-9]{64}$/));
  await login(outsider);
  await reject('wrong verified email cannot accept',()=>rpc('em_accept_invitation',[invite1.token]),/verified email/);
  await reject('unrelated user cannot grant access',()=>rpc('em_change_member_access',[m1,'invite',perms]),/Not authorized/);
  await login(member);
  await rpc('em_accept_invitation',[invite1.token]);
  await rpc('em_accept_invitation',[invite2.token]);
  await reject('invitation is one-use',()=>rpc('em_accept_invitation',[invite1.token]),/invalid|expired/);
  check('connected account sees two authorized communities',()=>{});
  let portal=await rpc('em_member_portal');
  check('portal excludes unrelated community',()=>assert.deepEqual(portal.communities.map(c=>c.id).sort(),[c1,c2].sort()));
  check('connected member cannot read legacy member directory',()=>{});
  assert.equal(await scalar('select count(*)::int from public.members'),0);
  await reject('connected member cannot insert members',()=>db.query('insert into public.members(workspace_id,community_id,full_name) values($1,$2,$3)',[w1,c1,'Unauthorized']),/row-level security/);
  await login(owner);
  assert.equal(await scalar('select count(*)::int from public.members'),3);
  const sendArgs=[w1,null,'Update','Test body',['in_app','email'],'community',[c1,c2],'send',null];
  const sent=await rpc('em_save_message',sendArgs);
  check('external delivery is not claimed',()=>assert.match(sent.notice,/no SMS, email or WhatsApp was sent/));
  await db.exec('reset role');
  assert.equal(await scalar("select count(*)::int from public.em_deliveries where message_id=$1 and channel='in_app'",[sent.id]),1);
  check('same account is deduplicated within a channel',()=>{});
  assert.equal(await scalar("select count(*)::int from public.em_deliveries where status='delivered'"),0);
  check('no external delivery succeeds without provider',()=>{});
  await login(member);
  portal=await rpc('em_member_portal');
  const conversation=portal.conversations.find(c=>c.community_name==='Community A');
  assert.ok(conversation);
  await rpc('em_reply',[conversation.id,'Member reply']);
  check('permitted member reply succeeds',()=>{});
  const thread=await rpc('em_conversation_thread',[conversation.id]);
  check('thread returns original message and reply',()=>assert.equal(thread.items.length,2));
  await login(outsider);
  await reject('outsider cannot read conversation',()=>rpc('em_conversation_thread',[conversation.id]),/Not authorized/);
  await login(owner);
  await rpc('em_change_member_access',[m1,'permissions',{...perms,can_reply:false}]);
  await login(member);
  await reject('reply permission enforced on server',()=>rpc('em_reply',[conversation.id,'Blocked']),/not permitted/);
  await login(owner);
  await rpc('em_change_member_access',[m1,'revoke',perms]);
  await login(member);
  await reject('revocation immediately denies thread reads',()=>rpc('em_conversation_thread',[conversation.id]),/Not authorized/);
  portal=await rpc('em_member_portal');
  check('revoking one community preserves the other',()=>assert.deepEqual(portal.communities.map(c=>c.id),[c2]));
  await login(owner);
  await rpc('em_set_community_settings',[w1,c2,{...perms,mode:'managed'}]);
  await login(member);
  portal=await rpc('em_member_portal');
  check('managed-only mode blocks member access',()=>assert.equal(portal.communities.length,0));
  await login(owner);
  await reject('cross-workspace recipients are rejected',()=>rpc('em_save_message',[w1,null,'Subject','Body',['in_app'],'community',[c3],'send',null]),/Invalid workspace community/);
  const scheduled=await rpc('em_save_message',[w1,null,'Subject','Body',['in_app'],'workspace',[],'schedule',new Date(Date.now()+3600000).toISOString()]);
  check('schedule explicitly reports missing worker',()=>assert.match(scheduled.notice,/will not send automatically/));
  await reject('history-bearing member deletion is blocked',()=>db.query('delete from public.members where id=$1',[m1]),/foreign key constraint/);
  // Invitation lifecycle edge cases use the intended, verified account.
  const linkA=await rpc('em_change_member_access',[m1,'invite',perms]);
  const linkB=await rpc('em_change_member_access',[m1,'invite',perms]);
  await login(member);
  await reject('resend invalidates the previous token',()=>rpc('em_accept_invitation',[linkA.token]),/invalid|expired/);
  await db.exec('reset role');
  await db.query("update public.em_invitations set expires_at=now()-interval '1 hour' where member_id=$1 and status='pending'",[m1]);
  await login(member);
  await reject('expired invitation cannot be accepted',()=>rpc('em_accept_invitation',[linkB.token]),/invalid|expired/);
  await login(owner);
  const linkC=await rpc('em_change_member_access',[m1,'invite',perms]);
  await rpc('em_change_member_access',[m1,'cancel',perms]);
  await login(member);
  await reject('cancelled invitation cannot be accepted',()=>rpc('em_accept_invitation',[linkC.token]),/invalid|expired/);
  await login(owner);
  const linkD=await rpc('em_change_member_access',[m1,'invite',perms]);
  await db.exec('reset role');
  await db.query('update auth.users set email_confirmed_at=null where id=$1',[member]);
  await login(member);
  await reject('unverified matching email cannot accept',()=>rpc('em_accept_invitation',[linkD.token]),/verified email/);
  await db.exec('reset role');
  await db.query('update auth.users set email_confirmed_at=now() where id=$1',[member]);
  await login(member);
  await rpc('em_accept_invitation',[linkD.token]);
  await reject('member cannot read invitation token hashes',()=>query('select token_hash from public.em_invitations'),/permission denied/);
  await reject('member cannot read campaign tables directly',()=>query('select * from public.em_messages'),/permission denied/);
  assert.equal(await scalar('select count(*)::int from public.em_member_access'),0);
  check('member access mappings are hidden from ordinary accounts',()=>{});
  await login(owner);
  await db.query('update public.communities set member_portal_enabled=false where id=$1',[c1]);
  await login(member);
  await reject('existing legacy portal flag blocks reads',()=>rpc('em_conversation_thread',[conversation.id]),/Not authorized/);
  await login(owner);
  await rpc('em_set_community_settings',[w1,c1,perms]);
  const settings=await rpc('em_get_community_settings',[c1]);
  check('settings getter reports invitation mode',()=>assert.equal(settings.mode,'invitation'));
  const statuses=await rpc('em_community_member_access',[c1]);
  check('access status summary is correct',()=>assert.equal(statuses[m1],'granted'));
  const overview=await rpc('em_messaging_overview',[w1]);
  check('leader overview returns saved messages',()=>assert.ok(overview.messages.length>=2));
  const activity=await rpc('em_feature_activity',[w1,null]);
  check('feature activity returns audit history',()=>assert.ok(activity.some(a=>a.action==='invitation_accepted')));
  const draft=await rpc('em_save_message',[w1,null,'Draft','Draft body',['in_app'],'workspace',[],'draft',null]);
  await rpc('em_save_message',[w1,draft.id,'Edited','Edited body',['in_app'],'community',[c1],'send',null]);
  await reject('submitted draft cannot be sent twice',()=>rpc('em_save_message',[w1,draft.id,'Edited','Edited body',['in_app'],'community',[c1],'send',null]),/already been submitted/);
  await db.exec('reset role');
  await db.query("insert into public.em_replies(conversation_id,sender_id,is_leader,body,created_at) select $1,$2,true,'History '||n,now()-interval '1 day'+n*interval '1 second' from generate_series(1,55) n",[conversation.id,owner]);
  await login(member);
  const page1=await rpc('em_conversation_thread',[conversation.id]);
  const page2=await rpc('em_conversation_thread',[conversation.id,page1.cursor.created_at,page1.cursor.id]);
  check('conversation history supports earlier pages',()=>{assert.equal(page1.items.length,50);assert.equal(page1.has_more,true);assert.ok(page2.items.length>0);assert.ok(page2.items.every(a=>!page1.items.some(b=>a.id===b.id)));});
  console.log(`\n${checks} PostgreSQL integration checks passed. No live database accessed.`);
} catch(error) {
  console.error('DATABASE CHECK FAILED:',error.message,error.detail||'',error.where||'');
  process.exitCode=1;
} finally { await db.close(); }
