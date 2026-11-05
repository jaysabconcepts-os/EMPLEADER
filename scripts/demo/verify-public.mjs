// Read-only anonymous API boundary and production asset checks. Never sends messages.
import fs from 'node:fs';
import {createClient} from '@supabase/supabase-js';
const config=Object.fromEntries(fs.readFileSync('.env.local','utf8').split(/\r?\n/).filter(l=>/^[A-Z_]+=/.test(l)).map(l=>{const i=l.indexOf('=');return [l.slice(0,i),l.slice(i+1).replace(/^['"]|['"]$/g,'')];}));
const client=createClient(config.VITE_SUPABASE_URL,config.VITE_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const community=JSON.parse(fs.readFileSync(new URL('./members.json',import.meta.url),'utf8')).community_id;
const results=[];
for(const rpc of ['em_demo_overview','em_community_health']) {
 const {data,error}=await client.rpc(rpc,{p_community:community});
 if(!error || data!==null || !['42501','PGRST301'].includes(error.code)) throw new Error(`${rpc}: expected authorization denial, received ${error?.code || 'success'}`);
 results.push({test:`anonymous ${rpc}`,status:'pass',code:error.code});
}
for(const table of ['em_demo_members','em_demo_objects','em_demo_interactions','em_demo_test_runs']) {
 const {data,error}=await client.from(table).select('*').limit(1);
 if(!error || data!==null) throw new Error(`${table}: direct anonymous data access was not denied`);
 results.push({test:`anonymous direct ${table}`,status:'pass',code:error.code});
}
const root=await fetch('https://empleader.vercel.app');const html=await root.text();if(!root.ok)throw new Error('Production entry unavailable');
for(const match of html.matchAll(/(?:src|href)="(\/assets\/[^\"]+)"/g)){const response=await fetch(new URL(match[1],'https://empleader.vercel.app'));if(!response.ok)throw new Error('Production asset unavailable');results.push({test:match[1],status:'pass',http:response.status});}
const output={executed_at:new Date().toISOString(),environment:'production; anonymous, read-only',results};
fs.mkdirSync('docs/rollout',{recursive:true});fs.writeFileSync('docs/rollout/demonstration-public-verification.json',JSON.stringify(output,null,2)+'\n');console.log(`${results.length} actual read-only production API/asset checks passed.`);
