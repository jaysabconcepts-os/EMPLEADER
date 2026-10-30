import { messageDestination } from "./sharedCommunication.mjs";
import ProfileEditor from "./ProfileEditor";
export default function MemberDashboard({ profile, home, selected, onOpen, onMessages, onProfileSaved }) {
  const data = home.data;
  const hasContent = data && (data.messages.length || data.events.length || data.polls.length);
  return <section className="member-home">
    <header className="member-welcome">
      <span className="eyebrow">YOUR PERSONAL SPACE</span>
      <h1>Welcome, {profile.name || "friend"}.</h1>
      <p>{selected && selected.name !== "Your community" ? selected.name : "Your community updates, all in one place."}</p>
      <div className="member-home-actions"><button className="primary-button" onClick={onMessages}>Open messages</button><button onClick={home.reload}>Refresh updates</button></div>
    </header>
    {data?.error && <p role="status" className="message-availability">{data.error}</p>}
    {!data && <div className="platform-loading" role="status"><span className="loading-orbit" />Loading your updates…</div>}
    {!!data?.messages.length && <section className="platform-card">
      <h2>Messages for you</h2>
      {data.messages.slice(0, 6).map((m) => <button className="platform-list-row" key={`${m.community.id}-${m.id}`} onClick={() => onOpen(m.community, "Messages", messageDestination(m))}>
        <strong>{m.community.name}{Number(m.unread) > 0 && <span className="member-unread">{m.unread} unread</span>}</strong><span>{m.preview}</span><small>{m.messageSpace === "groups" ? `Group · ${m.member_name}` : m.messageSpace === "community" ? "Community channel" : "Private inbox"}</small>
      </button>)}
    </section>}
    {!!data?.events.length && <section className="platform-card"><h2>Your upcoming activities</h2>
      {data.events.slice(0, 6).map((e) => <button className="platform-list-row" key={`${e.community.id}-${e.id}`} onClick={() => onOpen(e.community, "Activities", { activityTab: "events", itemId: e.id })}><strong>{e.title}</strong><small>{new Date(e.starts_at).toLocaleString()}{e.location ? ` · ${e.location}` : ""}</small></button>)}
    </section>}
    {!!data?.polls.length && <section className="platform-card"><h2>Have your say</h2>
      {data.polls.slice(0, 6).map((p) => <button className="platform-list-row" key={`${p.community.id}-${p.id}`} onClick={() => onOpen(p.community, "Activities", { activityTab: "polls", itemId: p.id })}><strong>{p.question}</strong><small>{p.my_vote ? "You’ve voted · View results" : "Share your response"}</small></button>)}
    </section>}
    {data && !hasContent && !data.error && <div className="member-quiet"><h2>You’re all caught up</h2><p>Messages and activities shared with you will appear here.</p></div>}
    <ProfileEditor profile={profile} onSaved={onProfileSaved} expanded />
  </section>;
}
