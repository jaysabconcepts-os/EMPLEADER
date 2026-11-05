import { useEffect, useRef, useState } from "react";
import ProfileAvatar from "./ProfileAvatar";
import { call } from "../messaging/api";
import { mergeThread } from "../messaging/thread.mjs";
const emptyPage = () => ({ items: [], cursor: null, has_more: false, can_post: false, can_reply: false });
export default function SharedChannel({ communityId, communityName, groupId = null, channelName, onChanged }) {
  const [page, setPage] = useState(emptyPage), [error, setError] = useState(""), [notice, setNotice] = useState(""), [loading, setLoading] = useState(true), [olderBusy, setOlderBusy] = useState(false), [posting, setPosting] = useState(false), [subject, setSubject] = useState(""), [body, setBody] = useState(""), [replyTo, setReplyTo] = useState(null), [revision, setRevision] = useState(0);
  const alive = useRef(true), compose = useRef(null);
  useEffect(() => { if (replyTo) compose.current?.focus(); }, [replyTo]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const data = await call("em_shared_thread", { p_community: communityId, p_group: groupId });
        if (!active) return;
        setPage((previous) => mergeThread(previous, data)); setError(""); setLoading(false);
        if (document.visibilityState !== "visible") return;
        try {
          await call("em_shared_mark_read", { p_community: communityId, p_group: groupId, p_seen_at: data.as_of });
          if (active) onChanged?.();
        } catch { /* Keep readable content; leave unread indicators unchanged. */ }
      } catch (e) {
        if (active) { setPage(emptyPage()); setReplyTo(null); setError(e.message); setLoading(false); }
      }
    };
    load();
    const timer = setInterval(load, 30000);
    window.addEventListener("focus", load);
    return () => { active = false; clearInterval(timer); window.removeEventListener("focus", load); };
  }, [communityId, groupId, revision, onChanged]);
  async function older() {
    if (olderBusy || !page.cursor) return;
    setOlderBusy(true);
    try {
      const data = await call("em_shared_thread", { p_community: communityId, p_group: groupId, p_before_time: page.cursor.created_at, p_before_id: page.cursor.id });
      if (alive.current) { setPage((previous) => mergeThread(data, previous, false)); setError(""); }
    } catch(e) { if (alive.current) { setPage(emptyPage()); setError(e.message); } }
    finally { if (alive.current) setOlderBusy(false); }
  }
  async function post(e) {
    e.preventDefault();
    if (posting || !body.trim()) return;
    setPosting(true); setError(""); setNotice("");
    try {
      await call("em_shared_post", { p_community: communityId, p_group: groupId, p_subject: subject, p_body: body, p_parent: replyTo?.id || null });
      if (alive.current) {
        setBody(""); setSubject(""); setReplyTo(null); setNotice("Message posted to this shared channel."); setRevision((v) => v + 1);
        onChanged?.(); window.dispatchEvent(new Event("empleader-messages-changed"));
      }
    } catch(e) { if (alive.current) setError(e.message); }
    finally { if (alive.current) setPosting(false); }
  }
  return <section className="shared-channel platform-card" aria-label={`${channelName} messages`}>
    <header className="shared-channel-heading"><div><span className="eyebrow">{groupId ? "GROUP CHANNEL" : "COMMUNITY CHANNEL"}</span><h2>{channelName}</h2><p>{groupId ? "Shared with current group members, including members added later." : "Shared community history, available to authorized members who join now or later."}</p></div><button onClick={() => setRevision((v) => v + 1)}>Refresh</button></header>
    {error && <p role="alert" className="message-error">{error}</p>}{notice && <p role="status" className="message-notice">{notice}</p>}
    {loading && <p role="status">Loading shared messages…</p>}
    {page.has_more && <button disabled={olderBusy} onClick={older}>{olderBusy ? "Loading…" : "Load earlier messages"}</button>}
    <div className="shared-message-list">
      {page.items.map((item) => <article className={`shared-message ${item.is_leader ? "shared-announcement" : "shared-response"}`} key={item.id}>
        <header><span className="chat-sender"><ProfileAvatar name={item.is_leader ? communityName : item.sender_name} image={item.sender_image} /><strong>{item.is_leader ? communityName : item.sender_name}{item.own ? " · You" : ""}</strong></span><time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time></header>
        {item.parent_id && <div className="shared-reply-context">Reply to: {item.parent_subject || item.parent_preview || "Community post"}</div>}
        {item.subject && <h3>{item.subject}</h3>}<p>{item.body}</p>
        {page.can_reply && <button className="shared-reply-button" onClick={() => { setReplyTo({ id: item.parent_id || item.id, label: item.parent_subject || item.subject || item.parent_preview || item.body.slice(0, 100) }); setSubject(""); compose.current?.focus(); }}>Reply</button>}
      </article>)}
    </div>
    {!loading && !error && !page.items.length && <div className="member-quiet"><h3>No posts yet</h3><p>{page.can_post ? "Start with an announcement. It will stay available for future members." : "Community posts will appear here when your leaders share them."}</p></div>}
    {(page.can_post || page.can_reply && replyTo) && <form className="platform-form shared-composer" onSubmit={post}>
      <h3>{replyTo ? "Write a reply" : "New shared post"}</h3>
      {replyTo && <div className="shared-reply-context">Replying to: {replyTo.label}<button type="button" onClick={() => { setReplyTo(null); setBody(""); }}>Cancel reply</button></div>}
      {page.can_post && !replyTo && <label>Subject<input value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} /></label>}
      <label>{replyTo ? "Reply" : "Message"}<textarea ref={compose} value={body} required maxLength={10000} onChange={(e) => setBody(e.target.value)} /></label>
      <p className="shared-audience-note">{groupId ? "Everyone with access to this group can read this message and its replies." : "Everyone with access to this community channel can read this message and its replies."}</p>
      <button className="primary-button" disabled={posting || !body.trim()}>{posting ? "Posting…" : replyTo ? "Post reply" : "Post to channel"}</button>
    </form>}
    {!page.can_post && page.can_reply && !replyTo && page.items.length>0 && <p>Select Reply on a message to join the conversation.</p>}
    {!loading && !error && !page.can_reply && <p className="member-reply-notice">You can read this channel. A leader can permit you to reply.</p>}
  </section>;
}
