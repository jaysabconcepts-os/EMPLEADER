import { useCallback, useEffect, useRef, useState } from "react";
import { call } from "../messaging/api";
import CommunityMessages from "./CommunityMessages";
import SharedChannel from "./SharedChannel";
export default function MessagesDashboard({ community, manager, onManageAccess, onManageGroups, initialConversationId = "", initialSpace = "community", initialGroupId = "" }) {
  const [space, setSpace] = useState(initialConversationId ? "private" : ["community","groups","private"].includes(initialSpace) ? initialSpace : "community"), [groupId, setGroupId] = useState(initialGroupId), [channels, setChannels] = useState(null), [error, setError] = useState("");
  const generation = useRef(0);
  const load = useCallback(async () => {
    const request = ++generation.current;
    try { const data = await call("em_shared_channels", { p_community: community.id }); if (request === generation.current) { setChannels(data); setError(""); } }
    catch(e) { if (request === generation.current) { setChannels(null); setError(e.message); } }
  }, [community.id]);
  const invalidate = useCallback(() => { generation.current += 1; }, []);
  useEffect(() => { let active = true;
    const refresh = () => { if(active) load(); };
    refresh(); const timer = setInterval(refresh,30000);
    return () => { active = false; invalidate(); clearInterval(timer); };
  }, [load, invalidate]);
  const group = channels?.groups.find((item) => item.id === groupId);
  return <section className="communication-dashboard">
    <header className="page-heading"><div><div className="eyebrow">COMMUNICATION</div><h1>{manager ? "Community communication" : "Your messages"}</h1><p>{community.name} · Shared channels and private conversations.</p></div></header>
    <nav className="platform-tabs communication-tabs" aria-label="Message spaces">
      {[["community","Community"],["groups","Groups"],["private","Private messages"]].map(([key,label]) => <button key={key} aria-current={space === key ? "page" : undefined} onClick={() => setSpace(key)}>{label}{key === "community" && channels?.community.unread>0 && <span className="member-unread">{channels.community.unread}</span>}{key === "groups" && channels?.groups.some((g)=>g.unread>0) && <span className="member-unread">{channels.groups.reduce((n,g)=>n+Number(g.unread),0)}</span>}</button>)}
    </nav>
    {space === "private" ? <><p className="communication-privacy-note">Private messages are visible only to the recipient and authorized leaders. Earlier inbox broadcasts are preserved here.</p><CommunityMessages community={community} manager={manager} onManageAccess={onManageAccess} initialConversationId={initialConversationId} embedded /></> : <>
      {error && <div className="platform-card"><h2>Shared channels are unavailable</h2><p role="alert">{error}</p><p>Your existing private inbox remains available under Private messages.</p><button onClick={load}>Retry</button></div>}
      {!channels && !error && <p role="status">Loading your channels…</p>}
      {space === "community" && channels?.community && <SharedChannel key={`${community.id}-community`} communityId={community.id} communityName={community.name} channelName={channels.community.name} onChanged={load} />}
      {space === "groups" && channels && <div className="shared-groups-layout"><aside className="platform-card shared-group-picker" aria-label="Group channels"><h2>{manager ? "Community groups" : "Your groups"}</h2>{channels.groups.map((item)=> <button key={item.id} className="platform-list-row" aria-pressed={groupId===item.id} onClick={()=>setGroupId(item.id)}><strong>{item.name}{item.unread>0 && <span className="member-unread">{item.unread}</span>}</strong><small>{item.group_admin ? "Group admin · " : ""}{item.preview || "No posts yet"}</small></button>)}{!channels.groups.length && <><p>{manager ? "Create groups in your community to start their shared channels." : "Group channels appear when a leader adds you to a group."}</p>{manager && onManageGroups && <button onClick={onManageGroups}>Manage groups</button>}</>}</aside><div>{group ? <SharedChannel key={`${community.id}-${group.id}`} communityId={community.id} communityName={community.name} groupId={group.id} channelName={group.name} onChanged={load} /> : <section className="platform-card"><h2>Group conversations</h2><p>Choose a group to see its shared history.</p></section>}</div></div>}
    </>}
  </section>;
}
