import { useEffect, useState } from "react";
import { call } from "../messaging/api";
import SharedChannel from "../platform/SharedChannel";
import MemberActivityHistory from "./MemberActivityHistory";
import ExistingActivities from "../platform/Activities";
import { useActivityHub } from "./useActivities";
import {
  birthdayDistance,
  categories,
  defaultTemplate,
  followupEligible,
  labels,
  preview,
  summarize,
} from "./model.mjs";
import "./Activities.css";
const tabs = [
  ["posts", "Posts"],
  ["notifications", "Notifications"],
  ["birthdays", "Birthdays"],
  ["engagement", "Member Engagement"],
  ["insights", "Insights"],
  ["followups", "Follow-ups"],
  ["events", "Events"],
  ["polls", "Polls"],
];
const stamp = (value) =>
  value ? new Date(value).toLocaleString() : "No recorded activity";
export default function ActivitiesHub({
  community,
  manager,
  memberAccess,
  initialTab,
  focusId,
  onMessages,
}) {
  const visibleTabs = tabs.filter(([key]) => manager || (key === "posts" ? memberAccess?.posts !== false : ["events", "polls"].includes(key) && memberAccess?.events !== false));
  const [chosenTab, setTab] = useState(
    initialTab || (manager ? "notifications" : "posts"),
  );
  const tab = visibleTabs.some(([key]) => key === chosenTab) ? chosenTab : visibleTabs[0]?.[0];
  return (
    <section className="activities-hub">
      <div className="page-heading">
        <div>
          <div className="eyebrow">COMMUNITY INTELLIGENCE</div>
          <h1>Activities</h1>
          <p>
            Celebrate your members, understand participation and keep in touch.
          </p>
        </div>
        <span className="access-badge">{community.name}</span>
      </div>
      <nav
        className="platform-tabs activity-hub-tabs"
        aria-label="Activities views"
      >
        {visibleTabs.map(([key, label]) => (
          <button
            key={key}
            aria-current={tab === key ? "page" : undefined}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </nav>
      {!tab ? <div className="platform-card"><h2>No activities available</h2><p>Your permitted community updates will appear here.</p></div> : tab === "posts" ? <SharedChannel key={community.id} communityId={community.id} communityName={community.name} channelName={`${community.name} posts`} postsMode /> : ["events", "polls"].includes(tab) ? (
        <ExistingActivities
          key={tab}
          community={community}
          manager={manager}
          initialTab={tab}
          focusId={focusId}
        />
      ) : (
        <AdminActivities
          key={community.id}
          community={community}
          tab={tab}
          onTab={setTab}
          onMessages={onMessages}
        />
      )}
    </section>
  );
}
function AdminActivities({ community, tab, onTab, onMessages }) {
  const { data, error, loading, reload } = useActivityHub(community.id);
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [failure, setFailure] = useState("");
  async function update(action, values) {
    if (busy) return false;
    setBusy(true);
    setFailure("");
    setNotice("");
    try {
      await call("em_activity_update", {
        p_community: community.id,
        p_action: action,
        p_data: values,
      });
      await reload();
      window.dispatchEvent(new Event("empleader-notifications-changed"));
      setNotice(
        action === "test"
          ? "Test greeting published to the selected member’s inbox. No external message sent."
          : "Changes saved.",
      );
      return true;
    } catch (e) {
      setFailure(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return (
    <div aria-busy={loading || busy}>
      {(error || failure) && (
        <p className="message-error" role="alert">
          {error || failure}
        </p>
      )}
      {notice && (
        <p className="message-notice" role="status">
          {notice}
        </p>
      )}
      <button onClick={reload} disabled={busy}>
        Refresh activities
      </button>
      {loading && <p role="status">Loading activities…</p>}
      {error && (
        <div className="platform-card">
          <h2>Activities hub unavailable</h2>
          <p>
            The reviewed Activities database update may still require setup.
            Events and Polls remain accessible above.
          </p>
        </div>
      )}
      {data && (
        <>
          {tab === "notifications" && (
            <Notifications
              data={data}
              update={update}
              busy={busy}
              onTab={onTab}
              onMessages={onMessages}
            />
          )}
          {tab === "birthdays" && (
            <Birthdays
              community={community}
              data={data}
              update={update}
              busy={busy}
            />
          )}
          {["engagement", "insights", "followups"].includes(tab) && (
            <Analytics
              key={tab}
              community={community}
              data={data}
              tab={tab}
              update={update}
              busy={busy}
              onMessages={onMessages}
            />
          )}
        </>
      )}
    </div>
  );
}
function Notifications({ data, update, busy, onTab, onMessages }) {
  const [state, setState] = useState("all"),
    [category, setCategory] = useState("all");
  const items = data.notifications.filter(
    (n) =>
      (state === "all" || (state === "read" ? n.read_at : !n.read_at)) &&
      (category === "all" || n.category === category),
  );
  return (
    <>
      <div className="activity-toolbar">
        <h2>
          Notifications{" "}
          <span className="access-badge">{data.unread_count} unread</span>
        </h2>
        <button
          disabled={busy || !data.unread_count}
          onClick={() => update("read", {})}
        >
          Mark all as read
        </button>
      </div>
      <div className="activity-filters">
        <label>
          Status
          <select value={state} onChange={(e) => setState(e.target.value)}>
            {["all", "unread", "read"].map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          Category
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {["all", ...categories].map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="activity-notifications">
        {items.map((n) => (
          <article className="platform-card" key={n.id}>
            <div className="activity-toolbar">
              <span className="access-badge">
                {n.category} · {n.read_at ? "Read" : "Unread"}
              </span>
              <time dateTime={n.created_at}>{stamp(n.created_at)}</time>
            </div>
            <h3>{n.title}</h3>
            <p>{n.detail}</p>
            <div className="composer-actions">
              <button
                onClick={() =>
                  n.target === "messages" ? onMessages?.() : onTab(n.target)
                }
              >
                View details
              </button>
              {!n.read_at && (
                <button
                  disabled={busy}
                  onClick={() => update("read", { id: n.id })}
                >
                  Mark as read
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
      {!items.length && (
        <div className="platform-card">
          <h3>No notifications here</h3>
          <p>Actionable alerts appear here as they are recorded.</p>
        </div>
      )}
      <details className="platform-card">
        <summary>Notification preferences</summary>
        <p>
          Choose alerts for this community. Security and administrative access
          alerts remain separate.
        </p>
        {categories.map((c) => (
          <label className="check-label" key={c}>
            <input
              type="checkbox"
              disabled={busy}
              checked={!data.disabled.includes(c)}
              onChange={(e) =>
                update("preferences", {
                  disabled: e.target.checked
                    ? data.disabled.filter((v) => v !== c)
                    : [...data.disabled, c],
                })
              }
            />
            {c}
          </label>
        ))}
      </details>
    </>
  );
}
function Birthdays({ community, data, update, busy }) {
  const [view, setView] = useState("today"),
    [member, setMember] = useState("");
  const selected = data.birthdays.find((b) => b.id === member);
  const today = data.today;
  const items = data.birthdays.filter((b) =>
    view === "today"
      ? birthdayDistance(b, today, data.settings?.leap_policy) === 0
      : birthdayDistance(b, today, data.settings?.leap_policy) <= 30,
  );
  return (
    <>
      <nav className="platform-tabs" aria-label="Birthday views">
        {[
          ["today", "Today's Birthdays"],
          ["upcoming", "Upcoming Birthdays"],
          ["history", "Birthday History"],
          ["settings", "Birthday Settings"],
        ].map(([key, label]) => (
          <button
            key={key}
            aria-current={view === key ? "page" : undefined}
            onClick={() => setView(key)}
          >
            {label}
          </button>
        ))}
      </nav>
      <p>
        Birthday dates are private to authorized administrators. Birth year is
        optional; greeting consent is separate from other messaging preferences.
      </p>
      {["today", "upcoming"].includes(view) && (
        <>
          <div className="activity-cards">
            {items.map((b) => (
              <article className="platform-card" key={b.id}>
                <span aria-hidden="true">🎂</span>
                <h3>{b.full_name}</h3>
                <p>
                  {community.name} · {b.day}/{b.month}
                </p>
                <p>
                  {b.opted_in
                    ? "Greeting consent recorded"
                    : "Automatic greetings opted out"}
                </p>
                <span className="access-badge">
                  {b.status.replaceAll("_", " ")}
                </span>
              </article>
            ))}
          </div>
          {!items.length && (
            <div className="platform-card">
              <h3>
                No{" "}
                {view === "today"
                  ? "birthdays today"
                  : "birthdays in the next 30 days"}
              </h3>
              <p>Add month and day below to include a member.</p>
            </div>
          )}
          <section className="platform-card">
            <h3>Manage a member’s birthday</h3>
            <label>
              Member
              <select
                value={member}
                onChange={(e) => setMember(e.target.value)}
              >
                <option value="">Choose member</option>
                {data.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name}
                  </option>
                ))}
              </select>
            </label>
            {member && (
              <BirthdayForm
                key={member + JSON.stringify(selected)}
                value={selected}
                member={member}
                update={update}
                busy={busy}
              />
            )}
          </section>
        </>
      )}
      {view === "history" && (
        <div className="platform-card">
          <h3>Greeting delivery history</h3>
          <p>
            Inbox available confirms publication to the existing inbox. It does
            not confirm reading or external delivery.
          </p>
          {data.history.map((h) => (
            <p key={h.member_id + h.birthday_year}>
              <strong>{h.full_name}</strong> · {h.birthday_year} ·{" "}
              {h.status.replaceAll("_", " ")} · {h.attempts} attempt(s)
              <br />
              <time>{stamp(h.updated_at)}</time>
              {h.error && <span className="message-error">{h.error}</span>}
            </p>
          ))}
          {!data.history.length && <p>No automatic greetings recorded.</p>}
        </div>
      )}
      {view === "settings" && (
        <BirthdaySettings
          key={JSON.stringify(data.settings)}
          community={community}
          settings={data.settings}
          birthdays={data.birthdays}
          update={update}
          busy={busy}
        />
      )}
    </>
  );
}
export function BirthdayForm({ value, member, update, busy }) {
  const [month, setMonth] = useState(value?.month || ""),
    [day, setDay] = useState(value?.day || ""),
    [consent, setConsent] = useState(value?.opted_in || false);
  return (
    <form
      className="platform-form"
      onSubmit={(e) => {
        e.preventDefault();
        update("birthday", {
          member_id: member,
          month: Number(month),
          day: Number(day),
          opted_in: consent,
        });
      }}
    >
      <fieldset disabled={busy}>
        <legend>Private birthday information</legend>
        <div className="activity-filters">
          <label>
            Month
            <input
              required
              type="number"
              min="1"
              max="12"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
            />
          </label>
          <label>
            Day
            <input
              required
              type="number"
              min="1"
              max="31"
              value={day}
              onChange={(e) => setDay(e.target.value)}
            />
          </label>
        </div>
        <label className="check-label">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
          />
          Member has explicitly consented to automatic birthday greetings
        </label>
        <p>Visible only to authorized community administrators.</p>
        <button className="primary-button">Save birthday</button>
        {value && (
          <button
            type="button"
            onClick={() =>
              update("birthday", { member_id: member, month: null })
            }
          >
            Remove birthday record
          </button>
        )}
      </fieldset>
    </form>
  );
}
function BirthdaySettings({ community, settings, birthdays, update, busy }) {
  const [form, setForm] = useState(
      settings || {
        enabled: false,
        template: defaultTemplate,
        timezone: "Africa/Accra",
        send_time: "09:00",
        leap_policy: "feb28",
      },
    ),
    [test, setTest] = useState("");
  const change = (key, value) => setForm({ ...form, [key]: value });
  return (
    <form
      className="platform-card platform-form"
      onSubmit={(e) => {
        e.preventDefault();
        update("settings", form);
      }}
    >
      <fieldset disabled={busy}>
        <legend>Automatic birthday greetings · {community.name}</legend>
        <label className="check-label">
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(e) => change("enabled", e.target.checked)}
          />
          Enable automatic in-app greetings
        </label>
        <p>
          Only opted-in members with an eligible linked inbox can receive
          greetings. Imported records without accounts cannot receive in-app
          greetings.
        </p>
        <label>
          Greeting template
          <textarea
            required
            maxLength={9000}
            rows={12}
            value={form.template}
            onChange={(e) => change("template", e.target.value)}
          />
        </label>
        <p>Variables: {"{first_name}, {full_name}, {community_name}"}</p>
        <div className="activity-filters">
          <label>
            Sending time
            <input
              required
              type="time"
              value={form.send_time}
              onChange={(e) => change("send_time", e.target.value)}
            />
          </label>
          <label>
            Community timezone
            <input
              required
              value={form.timezone}
              onChange={(e) => change("timezone", e.target.value)}
              placeholder="Africa/Accra"
            />
          </label>
          <label>
            February 29 in other years
            <select
              value={form.leap_policy}
              onChange={(e) => change("leap_policy", e.target.value)}
            >
              <option value="feb28">February 28</option>
              <option value="mar1">March 1</option>
              <option value="leap_only">Leap years only</option>
            </select>
          </label>
        </div>
        <h3>Message preview</h3>
        <pre className="birthday-preview">
          {preview(form.template, "Alex Member", community.name)}
        </pre>
        <label>
          Test recipient (consented members only)
          <select value={test} onChange={(e) => setTest(e.target.value)}>
            <option value="">Choose test recipient</option>
            {birthdays
              .filter((b) => b.opted_in)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.full_name}
                </option>
              ))}
          </select>
        </label>
        <button
          type="button"
          disabled={!test}
          onClick={() =>
            update("test", {
              member_id: test,
              body: preview(
                form.template,
                birthdays.find((b) => b.id === test).full_name,
                community.name,
              ),
            })
          }
        >
          Send test greeting to member inbox
        </button>
        <button className="primary-button">Save settings</button>
        <p>
          Requires the reviewed server-side scheduled job to be installed.
          Maximum three atomic attempts, one hour apart, on the birthday’s local
          date.
        </p>
      </fieldset>
    </form>
  );
}
function Analytics({ community, data, tab, update, busy, onMessages }) {
  const [refresh, setRefresh] = useState(0);
  useEffect(() => { const reload=()=>setRefresh(v=>v+1); const timer=setInterval(reload,60000);window.addEventListener("empleader-messages-changed",reload);window.addEventListener("focus",reload);return()=>{clearInterval(timer);window.removeEventListener("empleader-messages-changed",reload);window.removeEventListener("focus",reload);}; }, []);
  const [period, setPeriod] = useState(tab === "followups" ? "90" : "30"),
    [group, setGroup] = useState(""),
    [member, setMember] = useState(""), [kind, setKind] = useState(""),
    [directory, setDirectory] = useState([]), [selected, setSelected] = useState(null), [range, setRange] = useState(null),
    [custom, setCustom] = useState({ start: "", end: "" }),
    [members, setMembers] = useState(null),
    [previous, setPrevious] = useState(null), [totals, setTotals] = useState({}),
    [error, setError] = useState(""),
    [days, setDays] = useState("30");
  useEffect(() => {
    let active = true;
    const end =
      period === "custom" ? new Date(custom.end + "T00:00:00Z") : new Date();
    if (period === "custom") end.setUTCDate(end.getUTCDate() + 1);
    const start =
      period === "custom"
        ? new Date(custom.start + "T00:00:00Z")
        : new Date(end.getTime() - Number(period) * 86400000);
    if (
      !Number.isFinite(start.getTime()) ||
      !Number.isFinite(end.getTime()) ||
      start >= end
    )
      return;
    const args = {
      p_community: community.id,
      p_start: start.toISOString(),
      p_end: end.toISOString(),
      p_group: group || null,
      p_member: member || null, p_kind: kind || null,
    };
    Promise.resolve().then(() => {
      if (active) {
        setMembers(null);
        setError("");
      }
    });
    Promise.all([
      call("em_member_engagement", args),
      call("em_activity_totals", args),
      call("em_member_engagement", {
        ...args,
        p_start: new Date(start.getTime() - (end - start)).toISOString(),
        p_end: start.toISOString(),
      }),
    ])
      .then(([current, totalCounts, prior]) => {
        if (active) {
          setMembers(current);setTotals(totalCounts);
          setPrevious(prior);
          setRange({ start: args.p_start, end: args.p_end });
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [community.id, period, group, custom, member, kind, refresh]);
  useEffect(() => { let active=true; call("em_member_engagement", {p_community:community.id,p_start:new Date(Date.now()-30*86400000).toISOString(),p_end:new Date().toISOString()}).then(rows=>{if(active)setDirectory(rows);}).catch(()=>{}); return()=>{active=false;}; }, [community.id]);
  const stats = summarize(members || []),
    prior = summarize(previous || []);
  const eligible = (members || []).filter((m) => {
    const f = data.followups.find((f) => f.member_id === m.id);
    return (
      followupEligible(m, Number(days)) &&
      !["completed", "dismissed"].includes(f?.status) &&
      (!f?.snoozed_until || f.snoozed_until <= data.today)
    );
  });
  const [showAll, setShowAll] = useState(false);
  return (
    <>
      <div className="activity-filters">
        <label>
          Community
          <input readOnly value={community.name} />
        </label>
        <label>
          Group
          <select
            value={group}
            onChange={(e) => {
              setMembers(null);
              setGroup(e.target.value);
            }}
          >
            <option value="">All groups</option>
            {data.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <label>Member<select value={member} onChange={e=>{setMembers(null);setMember(e.target.value);}}><option value="">All members</option>{directory.map(m=><option key={m.id} value={m.id}>{m.full_name}</option>)}</select></label>
        <label>Activity type<select value={kind} onChange={e=>{setMembers(null);setKind(e.target.value);}}><option value="">All activities</option>{[["post","Posts"],["reply","Comments and replies"],["poll","Poll participation"],["rsvp","Event participation"]].map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
        <label>
          Period
          <select
            value={period}
            onChange={(e) => {
              setMembers(null);
              setPeriod(e.target.value);
            }}
          >
            {["7", "30", "90"].map((v) => (
              <option key={v} value={v}>
                Last {v} days
              </option>
            ))}
            <option value="custom">Custom dates (UTC)</option>
          </select>
        </label>
        {period === "custom" && (
          <>
            <label>
              From
              <input
                type="date"
                value={custom.start}
                onChange={(e) => {
                  setMembers(null);
                  setCustom({ ...custom, start: e.target.value });
                }}
              />
            </label>
            <label>
              Through
              <input
                type="date"
                value={custom.end}
                onChange={(e) => {
                  setMembers(null);
                  setCustom({ ...custom, end: e.target.value });
                }}
              />
            </label>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="message-error">
          {error}
        </p>
      )}
      {!members && !error && (
        <p role="status">
          {period === "custom" &&
          (!custom.start || !custom.end || custom.start > custom.end)
            ? "Choose a valid date range."
            : "Loading recorded participation…"}
        </p>
      )}
      {members && (
        <>
          <div className="activity-stat-grid">
            {[
              ["Total members", stats.total],
              ...[["Posts","posts"],["Replies","replies"],["Poll participation","polls"],["Event participation","rsvps"]].map(([label,key])=>[label,totals[key]||0]),
              ...Object.entries(labels).map(([k, v]) => [v, stats[k]]),
              [
                "Participation rate",
                stats.rate === null ? "No tracking data" : `${stats.rate}%`,
              ],
            ].map(([label, value]) => (
              <div className="platform-card" key={label}>
                <small>{label}</small>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <p>
            {stats.participating} participating / {stats.tracked} classifiable
            members. {stats.untracked} excluded due to insufficient data.
            Recorded participation is a limited view of community life.
          </p>
          {tab === "engagement" && (
            <>

              <h2>Most active members</h2>
              <MemberTable onSelect={setSelected} communityName={community.name}
                members={[...members]
                  .filter((m) => m.total > 0)
                  .sort(
                    (a, b) =>
                      b.total - a.total ||
                      a.full_name.localeCompare(b.full_name),
                  )
                  .slice(0, 10)}
              />
              <h2>Member participation</h2>
              <button onClick={() => setShowAll(!showAll)}>
                {showAll ? "Show first 50" : "Show all members"}
              </button>
              <MemberTable members={showAll ? members : members.slice(0, 50)} onSelect={setSelected} communityName={community.name} />
              {selected && range && <MemberActivityHistory key={selected.id+range.start+range.end+kind} communityId={community.id} memberId={selected.id} memberName={selected.full_name} start={range.start} end={range.end} kind={kind||null} />}
            </>
          )}
          {tab === "insights" && (
            <>
              <section className="platform-card">
                <h2>Community health</h2>
                {Object.entries(labels).map(([k, label]) => (
                  <div className="activity-chart-row" key={k}>
                    <span>{label}</span>
                    <meter
                      min="0"
                      max={Math.max(stats.total, 1)}
                      value={stats[k]}
                      aria-label={`${label}: ${stats[k]} members`}
                    />
                    <strong>{stats[k]}</strong>
                  </div>
                ))}
                <p>
                  {stats.inactive} members have no recorded qualifying
                  participation in the selected period.
                </p>
                <p>
                  {prior.rate !== null && stats.rate !== null
                    ? `Participation changed by ${stats.rate - prior.rate} percentage points compared with the preceding equal period.`
                    : "Not enough tracking coverage to compare participation rates."}
                </p>
                <p>
                  {
                    members.filter(
                      (m) =>
                        m.total > 0 &&
                        previous?.find((p) => p.id === m.id)?.classification ===
                          "inactive",
                    ).length
                  }{" "}
                  previously inactive members participated.
                </p>
              </section>
              <HealthTrends community={community} />
              <WeeklySummary data={data} community={community} />
            </>
          )}
          {tab === "followups" && (
            <>
              <div className="activity-filters">
                <label>
                  No recorded participation for
                  <select
                    value={days}
                    onChange={(e) => setDays(e.target.value)}
                  >
                    {[7, 14, 30, 60].map((v) => (
                      <option key={v} value={v}>
                        {v} days
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p>
                Suggestions require enough tracking coverage. Notes stay private
                to authorized community administrators.
              </p>
              {eligible.map((m) => (
                <Followup
                  key={
                    m.id +
                    JSON.stringify(
                      data.followups.find((f) => f.member_id === m.id),
                    )
                  }
                  member={m}
                  value={data.followups.find((f) => f.member_id === m.id)}
                  update={update}
                  busy={busy}
                  community={community}
                  onMessages={onMessages}
                />
              ))}
              {!eligible.length && (
                <div className="platform-card">
                  <h3>No suggestions with sufficient tracking data</h3>
                  <p>
                    Offline or untracked members are not classified as inactive.
                  </p>
                </div>
              )}
              <h3>Recorded follow-ups</h3>
              {data.followups
                .filter((f) => !eligible.some((m) => m.id === f.member_id))
                .map((f) => {
                  const m = members.find((m) => m.id === f.member_id);
                  return (
                    m && (
                      <Followup
                        key={f.member_id + JSON.stringify(f)}
                        member={m}
                        value={f}
                        update={update}
                        busy={busy}
                        community={community}
                        onMessages={onMessages}
                      />
                    )
                  );
                })}
            </>
          )}
        </>
      )}
    </>
  );
}
function MemberTable({ members, onSelect, communityName }) {
  return (
    <div className="table-scroll platform-card">
      <table>
        <thead>
          <tr>
            {[
              "Member",
              "Community",
              "Classification",
              "Interactions / score",
              "Posts",
              "Replies",
              "Poll votes",
              "RSVPs",
              "Active days",
              "Last activity",
            ].map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {members.map((m) => (
            <tr key={m.id}>
              <td><button className="shared-reply-button" onClick={()=>onSelect(m)}>{m.full_name}</button></td>
              <td>{communityName}</td>
              <td>{labels[m.classification]}</td>
              <td>{m.total}</td>
              <td>{m.posts}</td><td>{m.replies}</td>
              <td>{m.polls}</td>
              <td>{m.rsvps}</td>
              <td>{m.days}</td>
              <td>{stamp(m.last_activity)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!members.length && <p>No recorded participation to show.</p>}
    </div>
  );
}
function Followup({ member, value, update, busy, community, onMessages }) {
  const [form, setForm] = useState(
    value || { status: "needs_attention", note: "", snoozed_until: "" },
  );
  const [error, setError] = useState(""),
    [opening, setOpening] = useState(false);
  async function openMessages() {
    setOpening(true);
    setError("");
    try {
      const id =
        member.conversation_id ||
        (await call("em_followup_conversation", {
          p_community: community.id,
          p_member: member.id,
        }));
      onMessages?.(id);
    } catch (e) {
      setError(e.message);
    } finally {
      setOpening(false);
    }
  }
  return (
    <form
      className="platform-card platform-form"
      onSubmit={(e) => {
        e.preventDefault();
        update("followup", { ...form, member_id: member.id });
      }}
    >
      <h3>{member.full_name}</h3>
      <p>Last recorded activity: {stamp(member.last_activity)}</p>
      {error && <p role="alert">{error}</p>}
      {form.snoozed_until && <p>Snoozed until {form.snoozed_until}</p>}
      <fieldset disabled={busy}>
        <legend>Private follow-up</legend>
        <label>
          Status
          <select
            value={form.status}
            onChange={(e) => setForm({ ...form, status: e.target.value })}
          >
            {[
              ["needs_attention", "Needs attention"],
              ["in_progress", "In progress"],
              ["completed", "Completed"],
              ["dismissed", "Dismissed"],
            ].map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          Private note
          <textarea
            maxLength={5000}
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
          />
        </label>
        <label>
          Snooze until
          <input
            type="date"
            value={form.snoozed_until || ""}
            onChange={(e) =>
              setForm({ ...form, snoozed_until: e.target.value })
            }
          />
        </label>
        <div className="composer-actions">
          <button className="primary-button">Save follow-up</button>
          <button type="button" disabled={opening} onClick={openMessages}>
            {opening ? "Opening…" : "Open private messages"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
function WeeklySummary({ data, community }) {
  const [summary, setSummary] = useState(null),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const end = new Date(),
      start = new Date(end - 7 * 86400000),
      prior = new Date(start - 7 * 86400000);
    Promise.all([
      call("em_activity_members", {
        p_community: community.id,
        p_start: start.toISOString(),
        p_end: end.toISOString(),
        p_group: null,
      }),
      call("em_activity_members", {
        p_community: community.id,
        p_start: prior.toISOString(),
        p_end: start.toISOString(),
        p_group: null,
      }),
    ])
      .then(([now, before]) => {
        if (active) setSummary({ now, before });
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [community.id]);
  const current = summarize(summary?.now || []),
    previous = summarize(summary?.before || []);
  return (
    <section className="platform-card">
      <h2>Weekly administrator digest</h2>
      <p>Rolling last seven days · all groups · {community.name}</p>
      {error && <p role="alert">{error}</p>}
      {!summary && !error && <p role="status">Loading weekly summary…</p>}
      {summary && (
        <ul>
          <li>
            Birthdays:{" "}
            {
              data.birthdays.filter((b) => {
                const distance = birthdayDistance(
                  b,
                  new Date(new Date(data.today + "T00:00:00Z") - 6 * 86400000)
                    .toISOString()
                    .slice(0, 10),
                  data.settings?.leap_policy,
                );
                return distance <= 6;
              }).length
            }
          </li>
          <li>Greetings available in inboxes: {data.weekly_greetings}</li>
          <li>Members with recorded participation: {current.participating}</li>
          <li>
            Participation change:{" "}
            {current.rate !== null && previous.rate !== null
              ? `${current.rate - previous.rate} percentage points`
              : "Insufficient comparison data"}
          </li>
          <li>
            Event RSVP records: {data.event_rsvps} · attendance tracking
            unavailable
          </li>
          <li>Poll votes (including anonymous): {data.poll_votes}</li>
          <li>
            Members requiring follow-up (30 days):{" "}
            {summary.now.filter((m) => followupEligible(m, 30)).length}
          </li>
        </ul>
      )}
    </section>
  );
}

function HealthTrends({ community }) {
  const [data, setData] = useState(null),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    call("em_activity_insights", { p_community: community.id })
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [community.id]);
  return (
    <section className="platform-card">
      <h2>Weekly and monthly changes</h2>
      <p>
        All community groups. RSVP counts describe current responses updated
        during each period; they are not an attendance record.
      </p>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">Loading trends…</p>}
      {data?.periods.map((p) => (
        <article key={p.days}>
          <h3>Last {p.days} days</h3>
          <p>
            {p.participants} members participated; {p.previous_participants} in
            the preceding {p.days} days.
          </p>
          <p>
            {p.tracked && p.previous_tracked
              ? `Participation rate changed by ${Math.round((p.participants / p.tracked) * 100) - Math.round((p.previous_participants / p.previous_tracked) * 100)} percentage points.`
              : "Insufficient tracking coverage for a participation rate comparison."}
          </p>
          <p>
            Poll votes: {p.poll_votes} (previously {p.previous_poll_votes}).
            Event RSVPs: {p.rsvps} (previously {p.previous_rsvps}).
          </p>
        </article>
      ))}
      {data && (
        <>
          <h3>Recorded participants by week</h3>
          <p>Weekly buckets use UTC. The current week is partial.</p>
          {data.weeks.some((w) => w.participants > 0) ? (
            data.weeks.map((w) => (
              <div key={w.starts_at} className="activity-chart-row">
                <time dateTime={w.starts_at}>
                  {new Date(w.starts_at).toLocaleDateString()}
                </time>
                <meter
                  min="0"
                  max={Math.max(...data.weeks.map((w) => w.participants), 1)}
                  value={w.participants}
                  aria-label={`${w.participants} recorded participants`}
                />
                <strong>{w.participants}</strong>
              </div>
            ))
          ) : (
            <p>No qualifying participation recorded in the last eight weeks.</p>
          )}
        </>
      )}
    </section>
  );
}
