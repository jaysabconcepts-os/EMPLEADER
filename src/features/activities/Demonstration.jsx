import { useCallback, useEffect, useState } from "react";
import { call } from "../messaging/api";
export default function Demonstration({ community }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const [member, setMember] = useState(""),
    [kind, setKind] = useState("message"),
    [object, setObject] = useState(""),
    [option, setOption] = useState("");
  const reload = useCallback(async () => {
    const result = await call("em_demo_overview", {
      p_community: community.id,
    });
    setData(result);
  }, [community.id]);
  useEffect(() => {
    let active = true;
    call("em_demo_overview", { p_community: community.id })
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
  async function run(name, args) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await call(name, { p_community: community.id, ...args });
      setNotice(
        result.notice ||
          "Functional checks completed. Results are recorded below with the execution time.",
      );
      await reload();
      window.dispatchEvent(new Event("empleader-messages-changed"));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (!data?.members.length && !error) return null;
  const objects =
    data?.objects.filter(
      (o) => o.kind === (kind === "poll" ? "poll" : "event"),
    ) || [];
  const poll = data?.objects.find((o) => o.id === object);
  return (
    <details className="platform-card demo-panel" open>
      <summary>Demonstration scenarios · synthetic records</summary>
      <p>
        These profiles and scenario interactions are synthetic. They demonstrate
        calculations, and are excluded from genuine engagement history. The live
        account checks below execute real application APIs now; they do not
        establish past member usage.
      </p>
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
      {data && (
        <>
          <div className="activity-stat-grid">
            {["Highly active", "Moderately active", "Inactive"].map((label) => (
              <div className="platform-card" key={label}>
                <small>Synthetic · {label}</small>
                <strong>
                  {
                    data.members.filter((m) => m.classification === label)
                      .length
                  }
                </strong>
              </div>
            ))}
          </div>
          <p>
            Scenario score: one point per recorded interaction. Highly active
            ≥10; moderately active 1–9; inactive 0. Fixture records and manual
            tests are shown separately. Every timestamp records insertion or
            execution time, not invented historical use.
          </p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "Synthetic member",
                    "Gender",
                    "Age on 5 Nov 2026",
                    "Group",
                    "Score / interactions",
                    "Fixture / test",
                    "Last scenario activity",
                    "Classification",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.members.map((m) => (
                  <tr key={m.id}>
                    <td>
                      {m.full_name}
                      <small className="demo-label">
                        Synthetic · {m.membership_status}
                      </small>
                    </td>
                    <td>{m.gender}</td>
                    <td>{m.age_on_reference_date}</td>
                    <td>{m.groups}</td>
                    <td>
                      {m.score} / {m.interactions}
                    </td>
                    <td>
                      {m.fixture_interactions} / {m.test_interactions}
                    </td>
                    <td>
                      {m.last_activity
                        ? new Date(m.last_activity).toLocaleString()
                        : "None"}
                    </td>
                    <td>{m.classification}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details>
            <summary>Show synthetic contact fields</summary>
            <p>
              Random phone numbers are unverified and must never be called or
              messaged. External dispatch is blocked server-side for these
              profiles.
            </p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Date of birth</th>
                    <th>Phone</th>
                    <th>Reserved example email</th>
                  </tr>
                </thead>
                <tbody>
                  {data.members.map((m) => (
                    <tr key={m.id}>
                      <td>{m.full_name}</td>
                      <td>{m.date_of_birth}</td>
                      <td>{m.phone}</td>
                      <td>{m.email}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <form
            className="platform-form"
            onSubmit={(e) => {
              e.preventDefault();
              run("em_demo_interact", {
                p_member: member,
                p_kind: kind,
                p_object: object || null,
                p_option: kind === "poll" ? option : null,
                p_response: kind === "rsvp" ? "going" : null,
                p_key: crypto.randomUUID(),
              });
            }}
          >
            <fieldset disabled={busy}>
              <legend>Record a controlled scenario interaction</legend>
              <div className="activity-filters">
                <label>
                  Synthetic profile
                  <select
                    required
                    value={member}
                    onChange={(e) => setMember(e.target.value)}
                  >
                    <option value="">Choose member</option>
                    {data.members
                      .filter((m) => m.membership_status === "active")
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.full_name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Interaction
                  <select
                    value={kind}
                    onChange={(e) => {
                      setKind(e.target.value);
                      setObject("");
                      setOption("");
                    }}
                  >
                    {["message", "reply", "poll", "rsvp"].map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </label>
                {["poll", "rsvp"].includes(kind) && (
                  <label>
                    Demonstration {kind === "poll" ? "poll" : "event"}
                    <select
                      required
                      value={object}
                      onChange={(e) => {
                        setObject(e.target.value);
                        setOption("");
                      }}
                    >
                      <option value="">Choose source</option>
                      {objects.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.title}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {kind === "poll" && (
                  <label>
                    Option
                    <select
                      required
                      value={option}
                      onChange={(e) => setOption(e.target.value)}
                    >
                      <option value="">Choose option</option>
                      {poll?.options?.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <button className="primary-button">
                {busy ? "Recording…" : "Record simulation"}
              </button>
            </fieldset>
          </form>
          <h3>Live account functional verification</h3>
          <p>
            Uses your current signed-in account and its explicitly linked
            synthetic test profile. Runs the existing RSVP and voting APIs,
            checks duplicate voting, and publishes one private inbox message and
            one labelled community message. In-app only. Each run is timestamped
            and recorded separately from scenario fixtures.
          </p>
          <button
            className="primary-button"
            disabled={busy}
            onClick={() =>
              run("em_demo_verify", { p_run: crypto.randomUUID() })
            }
          >
            {busy ? "Verifying…" : "Run live account checks"}
          </button>
          {data.test_runs.map((test) => (
            <article className="platform-card" key={test.run_key}>
              <h4>Executed {new Date(test.executed_at).toLocaleString()}</h4>
              <dl>
                {Object.entries(test.results)
                  .filter(
                    ([key]) =>
                      ![
                        "test_member_id",
                        "event_id",
                        "poll_id",
                        "executed_at",
                      ].includes(key),
                  )
                  .map(([key, value]) => (
                    <div key={key}>
                      <dt>{key.replaceAll("_", " ")}</dt>
                      <dd>
                        {typeof value === "object"
                          ? JSON.stringify(value)
                          : String(value)}
                      </dd>
                    </div>
                  ))}
              </dl>
            </article>
          ))}
          {!data.test_runs.length && (
            <p>
              No live account verification runs have been recorded yet. Seeded
              scenario scores are not test results.
            </p>
          )}
        </>
      )}
    </details>
  );
}
