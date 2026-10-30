import { useEffect, useRef, useState } from "react";
import { call } from "../messaging/api";
import { useAudience, useReload } from "./hooks";
import { localDateTime } from "./model.mjs";
import AudiencePicker from "./AudiencePicker";
const date = (value) => new Date(value).toLocaleString();
const eventDraft = () => ({
  id: null,
  title: "",
  description: "",
  starts_at: "",
  ends_at: "",
  location: "",
  location_type: "physical",
  audience: "community",
  audience_ids: [],
  status: "draft",
});
const pollDraft = () => ({
  question: "",
  options: "Yes\nNo",
  closes_at: "",
  anonymous: false,
  audience: "community",
  audience_ids: [],
  status: "draft",
});
export default function Activities({ community, manager, initialTab = "events", focusId }) {
  const [tab, setTab] = useState(initialTab === "polls" ? "polls" : "events"),
    [data, setData] = useState(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [form, setForm] = useState(null);
  const [revision, reload] = useReload();
  const audience = useAudience(community.id, manager);
  const focused = useRef(false);
  useEffect(() => {
    if (!data || !focusId || focused.current) return;
    const item = document.getElementById(`activity-${focusId}`);
    if (item) { focused.current = true; item.focus({ preventScroll: true }); item.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "center" }); }
  }, [data, focusId]);
  useEffect(() => {
    let active = true;
    const load = () =>
      call("em_activities", { p_community: community.id })
        .then((result) => {
          if (active) {
            setData(result);
            setError("");
          }
        })
        .catch((error) => {
          if (active) {
            setData(null);
            setError(error.message);
          }
        });
    load();
    const timer = setInterval(load, 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [community.id, revision]);
  async function mutate(name, args, message) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await call(name, args);
      setNotice(result?.notice || message);
      reload();
      return true;
    } catch (error) {
      setError(error.message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const kind = tab === "events" ? "event" : "poll";
    let values;
    try {
      values =
        kind === "event"
          ? {
              ...form,
              starts_at: new Date(form.starts_at).toISOString(),
              ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : "",
            }
          : {
              ...form,
              options: form.options
                .split("\n")
                .map((v) => v.trim())
                .filter(Boolean),
              closes_at: form.closes_at
                ? new Date(form.closes_at).toISOString()
                : "",
            };
    } catch {
      setError("Choose valid dates.");
      return;
    }
    const ok = await mutate(
      `em_save_${kind}`,
      {
        p_community: community.id,
        [`p_${kind}`]: form.id || null,
        p_data: values,
      },
      `${kind === "event" ? "Event" : "Poll"} saved.`,
    );
    if (ok) setForm(null);
  }
  function editEvent(item) {
    setForm({
      ...item,
      starts_at: localDateTime(item.starts_at),
      ends_at: localDateTime(item.ends_at),
    });
  }
  function status(kind, item, status) {
    mutate(
      `em_save_${kind}`,
      {
        p_community: community.id,
        [`p_${kind}`]: item.id,
        p_data: { ...item, status },
      },
      `${kind === "event" ? "Event" : "Poll"} ${status}.`,
    );
  }
  return (
    <section className="platform-section">
      <div className="page-heading">
        <div>
          <div className="eyebrow">ACTIVITIES</div>
          <h1>{community.name}</h1>
          <p>
            Events, conversations and decisions that bring your community
            together.
          </p>
        </div>
        {manager && (
          <button
            className="primary-button"
            onClick={() =>
              setForm(tab === "events" ? eventDraft() : pollDraft())
            }
          >
            ＋ {tab === "events" ? "Create event" : "Create poll"}
          </button>
        )}
      </div>
      <div className="platform-tabs" role="tablist" aria-label="Activities">
        {["events", "polls"].map((kind) => (
          <button
            key={kind}
            role="tab"
            aria-selected={tab === kind}
            onClick={() => {
              setTab(kind);
              setForm(null);
            }}
          >
            {kind === "events" ? "Events" : "Polls"}
          </button>
        ))}
        <button onClick={reload}>Refresh</button>
      </div>
      {error && (
        <p className="message-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="message-notice" role="status">
          {notice}
        </p>
      )}
      {audience.error && manager && <p role="alert">{audience.error}</p>}
      {form && manager && (
        <form className="platform-card platform-form" onSubmit={save}>
          <fieldset disabled={busy}>
            <legend>
              {form.id ? "Edit" : "Create"}{" "}
              {tab === "events" ? "event" : "poll"}
            </legend>
            {tab === "events" ? (
              <>
                <label>
                  Event title
                  <input
                    required
                    maxLength={200}
                    value={form.title}
                    onChange={(e) =>
                      setForm({ ...form, title: e.target.value })
                    }
                  />
                </label>
                <label>
                  Description
                  <textarea
                    maxLength={10000}
                    value={form.description}
                    onChange={(e) =>
                      setForm({ ...form, description: e.target.value })
                    }
                  />
                </label>
                <div className="platform-form-grid">
                  <label>
                    Starts
                    <input
                      type="datetime-local"
                      required
                      value={form.starts_at}
                      onChange={(e) =>
                        setForm({ ...form, starts_at: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Ends
                    <input
                      type="datetime-local"
                      value={form.ends_at}
                      onChange={(e) =>
                        setForm({ ...form, ends_at: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Location type
                    <select
                      value={form.location_type}
                      onChange={(e) =>
                        setForm({ ...form, location_type: e.target.value })
                      }
                    >
                      <option value="physical">Physical venue</option>
                      <option value="online">Online meeting</option>
                    </select>
                  </label>
                  <label>
                    {form.location_type === "online" ? "Meeting URL" : "Venue"}
                    <input
                      type={form.location_type === "online" ? "url" : "text"}
                      value={form.location}
                      onChange={(e) =>
                        setForm({ ...form, location: e.target.value })
                      }
                    />
                  </label>
                </div>
              </>
            ) : (
              <>
                <label>
                  Question
                  <input
                    required
                    maxLength={500}
                    value={form.question}
                    onChange={(e) =>
                      setForm({ ...form, question: e.target.value })
                    }
                  />
                </label>
                <label>
                  Answer options (one per line, 2–10)
                  <textarea
                    required
                    value={form.options}
                    onChange={(e) =>
                      setForm({ ...form, options: e.target.value })
                    }
                  />
                </label>
                <label>
                  Closing date
                  <input
                    type="datetime-local"
                    value={form.closes_at}
                    onChange={(e) =>
                      setForm({ ...form, closes_at: e.target.value })
                    }
                  />
                </label>
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={form.anonymous}
                    onChange={(e) =>
                      setForm({ ...form, anonymous: e.target.checked })
                    }
                  />
                  Anonymous voting — results show totals, not voter names
                </label>
              </>
            )}
            <AudiencePicker
              value={form.audience}
              ids={form.audience_ids}
              {...audience}
              onChange={(value, ids) =>
                setForm({ ...form, audience: value, audience_ids: ids })
              }
            />
            <label>
              Status
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                {tab === "events" && (
                  <option value="cancelled">Cancelled</option>
                )}
              </select>
            </label>
            <div className="composer-actions">
              <button className="primary-button">
                {busy ? "Saving…" : "Save"}
              </button>
              <button type="button" onClick={() => setForm(null)}>
                Cancel
              </button>
            </div>
          </fieldset>
        </form>
      )}
      {!data && !error && <p role="status">Loading activities…</p>}
      <div className="activity-cards">
        {tab === "events"
          ? data?.events.map((item) => (
              <article key={item.id} id={`activity-${item.id}`} tabIndex={-1} className="platform-card">
                <span className="access-badge">{item.status}</span>
                <h2>{item.title}</h2>
                <p>{item.description}</p>
                <p>
                  <time>{date(item.starts_at)}</time>
                  {item.ends_at && ` – ${date(item.ends_at)}`}
                </p>
                <p>
                  {item.location_type === "online" ? "Online · " : "Venue · "}
                  {item.location || "To be announced"}
                </p>
                <p>
                  Going: {item.rsvps.going} · Maybe: {item.rsvps.maybe} · Not
                  going: {item.rsvps.not_going}
                </p>
                {manager ? (
                  <div className="composer-actions">
                    <button disabled={busy} onClick={() => editEvent(item)}>
                      Edit
                    </button>
                    {item.status === "published" && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          mutate(
                            "em_announce_activity",
                            { p_kind: "event", p_id: item.id },
                            "Announcement sent.",
                          )
                        }
                      >
                        Announce in Messages
                      </button>
                    )}
                    {item.status !== "cancelled" && (
                      <button
                        disabled={busy}
                        onClick={() => {
                          if (
                            window.confirm(
                              "Cancel this event? Existing RSVP history is retained.",
                            )
                          )
                            status("event", item, "cancelled");
                        }}
                      >
                        Cancel event
                      </button>
                    )}
                  </div>
                ) : (
                  <label>
                    Your RSVP
                    <select
                      disabled={
                        busy ||
                        item.status !== "published" ||
                        new Date(item.starts_at) <= new Date()
                      }
                      value={item.my_response || ""}
                      onChange={(e) =>
                        mutate(
                          "em_rsvp",
                          { p_event: item.id, p_response: e.target.value },
                          "RSVP updated.",
                        )
                      }
                    >
                      <option value="" disabled>
                        Choose your response
                      </option>
                      <option value="going">Going</option>
                      <option value="maybe">Maybe</option>
                      <option value="not_going">Not Going</option>
                    </select>
                  </label>
                )}
              </article>
            ))
          : data?.polls.map((item) => {
              const closed =
                item.status !== "published" ||
                (item.closes_at && new Date(item.closes_at) <= new Date());
              const total = item.options.reduce((n, o) => n + o.votes, 0);
              return (
                <article className="platform-card" key={item.id} id={`activity-${item.id}`} tabIndex={-1}>
                  <span className="access-badge">
                    {closed && item.status === "published"
                      ? "Closed"
                      : item.status}
                  </span>
                  <h2>{item.question}</h2>
                  <p>
                    {item.anonymous ? "Anonymous voting · " : ""}
                    {total} votes
                    {item.closes_at && ` · Closes ${date(item.closes_at)}`}
                  </p>
                  <div className="poll-options">
                    {item.options.map((option) => (
                      <div key={option.id}>
                        <button
                          disabled={
                            manager || busy || Boolean(item.my_vote) || closed
                          }
                          onClick={() =>
                            mutate(
                              "em_vote",
                              { p_poll: item.id, p_option: option.id },
                              "Vote recorded.",
                            )
                          }
                        >
                          {option.label}
                          {item.my_vote === option.id ? " ✓" : ""}
                        </button>
                        <span>
                          {option.votes} ·{" "}
                          {total ? Math.round((option.votes / total) * 100) : 0}
                          %
                        </span>
                        <progress
                          value={option.votes}
                          max={Math.max(total, 1)}
                        />
                      </div>
                    ))}
                  </div>
                  {item.my_vote && <p>Your vote has been recorded.</p>}
                  {manager && (
                    <div className="composer-actions">
                      {item.status === "draft" && (
                        <button
                          disabled={busy}
                          onClick={() => status("poll", item, "published")}
                        >
                          Publish
                        </button>
                      )}
                      {item.status === "published" && (
                        <>
                          <button
                            disabled={busy}
                            onClick={() =>
                              mutate(
                                "em_announce_activity",
                                { p_kind: "poll", p_id: item.id },
                                "Announcement sent.",
                              )
                            }
                          >
                            Announce in Messages
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => status("poll", item, "closed")}
                          >
                            Close poll
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
      </div>
      {data && !(tab === "events" ? data.events : data.polls).length && (
        <div className="platform-card">
          No {tab} available for this audience yet.
        </div>
      )}
    </section>
  );
}
