import { sharedPreviewRows, messageDestination } from "./sharedCommunication.mjs";
import { useEffect, useState } from "react";
import { call } from "../messaging/api";
import { isManager } from "./model.mjs";
import { useReload } from "./hooks";
import ProfileEditor from "./ProfileEditor";
import DashboardStat from "./DashboardStat";
import { statDestination } from "./dashboardNavigation.mjs";
export default function CommunityDashboard({
  profile,
  communities,
  selected,
  onOpen,
  onProfileSaved,
  onBrowseCommunities,
}) {
  const [data, setData] = useState(null),
    [error, setError] = useState("");
  const [revision, reload] = useReload();
  const [chooser, setChooser] = useState(null);
  useEffect(() => {
    let active = true;
    const targets = selected ? [selected] : communities;
    async function load() {
      const results = await Promise.all(
        targets.map(async (c) => {
          const [summary, activities, inbox, channels] = await Promise.allSettled([
            isManager(c.role)
              ? call("em_community_summary", { p_community: c.id })
              : Promise.resolve(null),
            call("em_activities", { p_community: c.id }),
            call("em_community_inbox", { p_community: c.id }),
            call("em_shared_channels", { p_community: c.id }),
          ]);
          return {
            community: c,
            summary: summary.status === "fulfilled" ? summary.value : null,
            activities:
              activities.status === "fulfilled" ? activities.value : null,
            inbox: inbox.status === "fulfilled" ? inbox.value : null,
            channels: channels.status === "fulfilled" ? channels.value : null,
            failed:
              summary.status === "rejected" ||
              activities.status === "rejected" ||
              inbox.status === "rejected" || channels.status === "rejected",
          };
        }),
      );
      if (active) {
        setData(results);
        setError(
          results.some((r) => r.failed)
            ? "Some sections are unavailable for your permissions or could not refresh. Totals below use only available data."
            : "",
        );
      }
    }
    load().catch((error) => {
      if (active) {
        setData(null);
        setError(error.message);
      }
    });
    return () => {
      active = false;
    };
  }, [communities, selected, revision]);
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
      <div className="welcome-section">
        <div>
          <div className="eyebrow">YOUR COMMUNITY AT A GLANCE</div>
          <h1>Welcome, {profile.name || profile.email}.</h1>
          <h2 className="dashboard-community-name">
            {selected?.name || "All Communities"}
          </h2>
          <p>
            {selected ? selected.name : "All Communities"} · Leadership starts
            with connection.
          </p>
        </div>
        <button onClick={reload}>Refresh insights</button>
      </div>
      {error && (
        <p role="status" className="message-availability">
          {error}
        </p>
      )}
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
      {chooser && <section className="platform-card" aria-label={`Choose a community for ${chooser.label}`}>
        <h2>{chooser.label}: choose a community</h2>
        {chooser.candidates.map((c) => <button key={c.id} className="platform-list-row" onClick={() => { onOpen(c, chooser.target, chooser.options); setChooser(null); }}>{c.name} →</button>)}
        <button onClick={() => setChooser(null)}>Cancel</button>
      </section>}
      <div className="platform-columns">
        <section className="platform-card">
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
        <section className="platform-card">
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
        <section className="platform-card">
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
        <section className="platform-card">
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
      {!data && <div className="platform-loading" role="status"><span className="loading-orbit" />Loading community insights…</div>}
      <ProfileEditor profile={profile} onSaved={onProfileSaved} />
    </section>
  );
}
