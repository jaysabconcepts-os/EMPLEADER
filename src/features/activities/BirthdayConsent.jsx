import { useEffect, useState } from "react";
import { call } from "../messaging/api";
export default function BirthdayConsent() {
  const [records, setRecords] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    call("em_my_birthday_preferences")
      .then((data) => {
        if (active) setRecords(data);
      })
      .catch(() => {
        if (active)
          setError(
            "Birthday preferences are unavailable until Activities setup is complete.",
          );
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <section className="platform-card">
      <h2>Birthday greeting preferences</h2>
      <p>
        Your birthday stays private to authorized community administrators. You
        can stop automatic greetings here.
      </p>
      {error && <p role="alert">{error}</p>}
      {!records && !error && <p role="status">Loading preferences…</p>}
      {records?.map((r) => (
        <label key={r.member_id} className="check-label">
          <input
            type="checkbox"
            disabled={busy}
            checked={r.opted_in}
            onChange={async (e) => {
              setBusy(true);
              setError("");
              try {
                setRecords(
                  await call("em_my_birthday_preferences", {
                    p_member: r.member_id,
                    p_opted_in: e.target.checked,
                  }),
                );
              } catch (e) {
                setError(e.message);
              } finally {
                setBusy(false);
              }
            }}
          />
          Receive automatic birthday greetings from {r.community_name}
        </label>
      ))}
      {records?.length === 0 && (
        <p>No birthday records linked to your account.</p>
      )}
    </section>
  );
}
