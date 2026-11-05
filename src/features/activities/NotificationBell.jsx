import "./Activities.css";
import { useState } from "react";
import { useActivityHub } from "./useActivities";
export default function NotificationBell({ community, onOpen }) {
  const { data, error } = useActivityHub(community.id);
  const [expanded, setExpanded] = useState(false);
  return (
    <div className="activity-bell">
      <button
        type="button"
        className="activity-bell-trigger"
        title="Notifications"
        aria-label={`Notifications${data ? `, ${data.unread_count} unread` : ""}`}
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
        </svg>
        {data?.unread_count > 0 && (
          <span className="activity-bell-badge" aria-hidden="true">
            {data.unread_count > 99 ? "99+" : data.unread_count}
          </span>
        )}
      </button>
      {expanded && (
        <section
          className="platform-card activity-bell-preview"
          aria-label="Recent notifications"
        >
          <strong>Recent alerts · {community.name}</strong>
          {error ? (
            <p role="alert">
              Notifications unavailable. Open Activities to retry.
            </p>
          ) : !data ? (
            <p role="status">Loading alerts…</p>
          ) : (
            data.notifications.slice(0, 3).map((n) => (
              <p key={n.id}>
                {!n.read_at && "● "}
                {n.title}
                <small>{new Date(n.created_at).toLocaleString()}</small>
              </p>
            ))
          )}
          {data && !data.notifications.length && <p>You’re all caught up.</p>}
          <button
            onClick={() => {
              setExpanded(false);
              onOpen();
            }}
          >
            Open notifications
          </button>
          <button onClick={() => setExpanded(false)}>Close</button>
        </section>
      )}
    </div>
  );
}
