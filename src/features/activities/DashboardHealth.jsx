import { useEffect, useState } from "react";
import { call } from "../messaging/api";
export default function DashboardHealth({ community, onOpen }) {
  const [data, setData] = useState(null),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const result = await call("em_community_health", {
          p_community: community.id,
        });
        if (active) {
          setData(result);
          setError("");
        }
      } catch (e) {
        if (active) setError(e.message);
      }
    }
    refresh();
    const timer = setInterval(refresh, 60000);
    window.addEventListener("empleader-messages-changed", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("empleader-messages-changed", refresh);
    };
  }, [community.id]);
  return (
    <section className="platform-card dashboard-health">
      <h2>Participation &amp; reminders</h2>
      <p>{community.name} · recorded engagement over the last 30 days</p>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">Loading community health…</p>}
      {data && (
        <>
          <div className="activity-stat-grid">
            {[
              ["Members", data.members],
              ["Active", data.active],
              ["Inactive", data.inactive],
              ["Untracked", data.untracked],
              ["Recorded interactions", data.interactions],
              ["Birthdays · next 7 days", data.birthdays_next_7_days],
              ["Unread notifications", data.unread_notifications],
              ["Event RSVPs · last 7 days", data.event_rsvps_last_7_days],
              ["Poll votes · last 7 days", data.poll_votes_last_7_days],
            ].map(([label, value]) => (
              <div key={label}>
                <small>{label}</small>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <p>
            Untracked members are excluded from inactivity claims. Prepared scenario
            interactions do not increase genuine engagement scores.{" "}
            {data.synthetic_members > 0 &&
              `${data.synthetic_members} generated sample profiles are included in the same roster. Their provenance and verification tools are available in Community Settings.`}
          </p>
          <div className="composer-actions">
            <button
              onClick={() =>
                onOpen(community, "Activities", { activityTab: "engagement" })
              }
            >
              Member engagement
            </button>
            <button
              onClick={() =>
                onOpen(community, "Activities", { activityTab: "birthdays" })
              }
            >
              Birthdays
            </button>
            <button
              onClick={() =>
                onOpen(community, "Activities", {
                  activityTab: "notifications",
                })
              }
            >
              Notifications
            </button>
          </div>
        </>
      )}
    </section>
  );
}
