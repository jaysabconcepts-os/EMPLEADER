import { useEffect, useState } from "react";
import { call } from "../messaging/api";
import { labels } from "./model.mjs";
const types = {post:"Post",reply:"Reply",poll:"Poll vote",rsvp:"Event RSVP"};
export default function MemberActivityHistory({communityId,memberId,memberName,start,end,kind=null}) {
  const [data,setData]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[metrics,setMetrics]=useState(null);
  const [period]=useState(()=>({start:start||new Date(Date.now()-30*86400000).toISOString(),end:end||new Date().toISOString()}));
  useEffect(()=>{
    let active=true;
    Promise.all([call("em_member_activity_history",{p_community:communityId,p_member:memberId,p_start:period.start,p_end:period.end,p_kind:kind}),call("em_member_engagement",{p_community:communityId,p_member:memberId,p_start:period.start,p_end:period.end,p_kind:kind})]).then(([history,rows])=>{if(active){setData(history);setMetrics(rows[0]);setError("");}}).catch(e=>{if(active)setError(e.message);});
    return()=>{active=false;};
  },[communityId,memberId,period,kind]);
  async function older(){
    setBusy(true);setError("");
    try {const next=await call("em_member_activity_history",{p_community:communityId,p_member:memberId,p_start:period.start,p_end:period.end,p_kind:kind,p_before_time:data.cursor.time,p_before_key:data.cursor.key});setData(current=>({...next,items:[...current.items,...next.items]}));}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <section className="platform-card" aria-label={`${memberName} activity history`}><h3>{memberName} · Recorded activity</h3><p>{new Date(period.start).toLocaleDateString()} – {new Date(period.end).toLocaleDateString()}</p>
    {metrics&&<p>{labels[metrics.classification]} · {metrics.total} interactions · {metrics.posts} posts · {metrics.replies} replies · {metrics.polls} poll votes · {metrics.rsvps} RSVPs<br/>Last recorded activity: {metrics.last_activity?new Date(metrics.last_activity).toLocaleString():"None recorded"}</p>}
    {error&&<p role="alert">{error}</p>}{!data&&!error&&<p role="status">Loading member history…</p>}
    {data?.items.length>0&&<div className="table-scroll"><table><thead><tr><th>Activity</th><th>Details</th><th>Recorded at</th></tr></thead><tbody>{data.items.map(item=><tr key={item.key}><td>{types[item.kind]}</td><td>{item.summary}</td><td><time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time></td></tr>)}</tbody></table></div>}
    {data&&!data.items.length&&<p>No recorded activity in this period. Imported or offline members do not need a login account to remain community members.</p>}
    {data?.has_more&&<button disabled={busy} onClick={older}>{busy?"Loading…":"Load earlier activity"}</button>}
  </section>;
}
