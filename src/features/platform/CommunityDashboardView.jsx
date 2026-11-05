import DashboardHealth from "../activities/DashboardHealth";
import { useState } from "react";
import { isManager } from "./model.mjs";
import { sharedPreviewRows, messageDestination } from "./sharedCommunication.mjs";
import ProfileAvatar from "./ProfileAvatar";
import ProfileEditor from "./ProfileEditor";
import CommunityPulse from "./CommunityPulse";
import DashboardStat from "./DashboardStat";
import { statDestination } from "./dashboardNavigation.mjs";
export default function CommunityDashboardView({ profile, communities, selected, onOpen, onProfileSaved, onBrowseCommunities, data, error, onReload: reload }) {
  const [chooser, setChooser] = useState(null);
  const summaries = data?.filter((r) => r.summary) || [];
  const events =
    data
      ?.flatMap((r) =>
        (r.activities?.events || []).map((e) => ({
          ...e,
          community: r.community,
        })),
      )
      .filter(
        (e) => e.status === "published" && new Date(e.starts_at) > new Date(),
      )
      .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at)) || [];
  const polls =
    data
      ?.flatMap((r) =>
        (r.activities?.polls || []).map((p) => ({
          ...p,
          community: r.community,
        })),
      )
      .filter(
        (p) =>
          p.status === "published" &&
          (!p.closes_at || new Date(p.closes_at) > new Date()),
      ) || [];
  const messages =
    data
      ?.flatMap((r) =>
        [...(r.inbox?.conversations || []).map((m) => ({ ...m, community: r.community })), ...sharedPreviewRows(r.channels, r.community)],
      )
      .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at)) || [];
  const activity =
    data
      ?.flatMap((r) =>
        (r.summary?.activities || []).map((a) => ({
          ...a,
          community: r.community,
        })),
      )
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at)) || [];
  const complete =
    summaries.length ===
    (selected ? [selected] : communities).filter((c) => isManager(c.role))
      .length;
  function openStat(label) {
    if (label === "Communities" && onBrowseCommunities) { onBrowseCommunities(); return; }
    const { candidates, target, options } = statDestination(label, communities, summaries, polls);
    if (candidates.length === 1) onOpen(candidates[0], target, options);
    else if (candidates.length) setChooser({ label, candidates, target, options });
  }
  return (
    <section className="platform-dashboard">
      {error && (
        <p role="status" className="message-availability">
          {error}
        </p>
      )}
      {chooser && <section className="platform-card dashboard-chooser" aria-label={`Choose a community for ${chooser.label}`}>
        <h2>{chooser.label}: choose a community</h2>
        {chooser.candidates.map((c) => <button key={c.id} className="platform-list-row" onClick={() => { onOpen(c, chooser.target, chooser.options); setChooser(null); }}>{c.name} →</button>)}
        <button onClick={() => setChooser(null)}>Cancel</button>
      </section>}
      <div className="dashboard-layout">
        <div className="dashboard-stack dashboard-main-stack">
      <div className="dashboard-intro">
        <div><h1>Overview</h1></div>
        <div className="dashboard-intro-actions"><span className="dashboard-date">{new Date().toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "long" })}</span>{onBrowseCommunities && <button className="primary-button" onClick={onBrowseCommunities}>Communities <span aria-hidden="true">↗</span></button>}</div>
      </div>
      <div className="overview-stats">
        {[
          ["Communities", selected ? 1 : communities.length],
          [
            "Members",
            data && summaries.length && complete
              ? summaries.reduce((n, r) => n + r.summary.members, 0)
              : "—",
          ],
          [
            "Groups",
            data && summaries.length && complete
              ? summaries.reduce((n, r) => n + r.summary.groups, 0)
              : "—",
          ],
          ["Active polls", data ? polls.length : "…"],
        ].map(([label, value]) => (
          <DashboardStat key={label} label={label} value={value} onOpen={() => openStat(label)} />
        ))}
      </div>
      <CommunityPulse summaries={summaries} ready={Boolean(data && summaries.length && complete)} onOpen={onOpen} />
      {selected && isManager(selected.role) && <DashboardHealth key={selected.id} community={selected} onOpen={onOpen} />}
<section className="platform-card dashboard-events">
          <h2>Upcoming events</h2>
          {events.slice(0, 5).map((e) => (
            <button
              className="platform-list-row"
              key={e.id}
              onClick={() => onOpen(e.community, "Activities", { activityTab: "events", itemId: e.id })}
            >
              <strong>{e.title}</strong>
              <small>
                {e.community.name} · {new Date(e.starts_at).toLocaleString()}
              </small>
            </button>
          ))}
          {data && !events.length && <p>No upcoming events available.</p>}
        </section>
<section className="platform-card dashboard-polls">
          <h2>Active polls</h2>
          {polls.slice(0, 5).map((p) => (
            <button
              className="platform-list-row"
              key={p.id}
              onClick={() => onOpen(p.community, "Activities", { activityTab: "polls", itemId: p.id })}
            >
              <strong>{p.question}</strong>
              <small>{p.community.name}</small>
            </button>
          ))}
          {data && !polls.length && <p>No active polls available.</p>}
        </section>
<ProfileEditor profile={profile} onSaved={onProfileSaved} />
        </div>
        <div className="dashboard-stack dashboard-side-stack">
      <div className="welcome-section">
        <div>
          <div className="reference-profile"><ProfileAvatar name={profile.name || profile.email} image={profile.image} /><div><strong>{profile.name || profile.email}</strong><small>{selected?.name || "Your workspace"}</small></div></div>
          <h2 className="dashboard-greeting">Welcome, {profile.name || profile.email}.</h2>
          <div className="dashboard-community-name">
            {selected?.name || "All Communities"}
          </div>
        </div>
        <div className="hero-footer"><button onClick={reload}>Refresh <span aria-hidden="true">↗</span></button></div>
      </div>
<section className="platform-card dashboard-messages">
          <h2>Recent messages</h2>
          {messages.slice(0, 5).map((m) => (
            <button
              className="platform-list-row"
              key={m.id}
              onClick={() => onOpen(m.community, "Messages", messageDestination(m))}
            >
              <strong>{m.community.name}</strong>
              <small>{m.preview || "No messages yet"}</small>
            </button>
          ))}
          {data && !messages.length && <p>No permitted messages yet.</p>}
        </section>
<section className="platform-card dashboard-activity">
          <h2>Recent activities</h2>
          {activity.slice(0, 8).map((a) => (
            <button className="platform-list-row" key={a.id} onClick={() => {
              const action = a.action.toLowerCase();
              const target = /group/.test(action) ? "Groups" : /member|access|invit/.test(action) ? "Members" : /message|reply/.test(action) ? "Messages" : /event|poll|rsvp|vote/.test(action) ? "Activities" : "Overview";
              onOpen(a.community, target, /poll|vote/.test(action) ? { activityTab: "polls" } : {});
            }}>
              <strong>{a.action.replaceAll("_", " ")}</strong>
              <small>
                {a.community.name} · {new Date(a.created_at).toLocaleString()}
              </small>
            </button>
          ))}
          {data && !activity.length && <p>No recent activity available.</p>}
        </section>
        </div>
      </div>
      {!data && <div className="platform-loading" role="status"><span className="loading-orbit" />Loading community insights…</div>}
    </section>
  );
}
