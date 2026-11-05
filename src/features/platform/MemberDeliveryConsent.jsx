import { useEffect, useState } from "react";
import { call } from "../messaging/api";
export default function MemberDeliveryConsent({ member }) {
  const [enabled, setEnabled] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    call("em_external_consent", { p_member: member.id }).then((data) => {
      if (active) setEnabled(!data.some((r) => r.channel === "email" && r.destination === member.email?.trim().toLowerCase() && !r.opted_in));
    }).catch(() => { if (active) setError("Email preferences will be available after email setup."); });
    return () => { active = false; };
  }, [member.id, member.email]);
  return <details className="member-access"><summary>Email preferences</summary>
    <p>Community messages use this member’s saved email address. Turn email updates off if they ask to stop.</p>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    <label className="check-label"><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />Receive community emails</label>
    <button type="button" disabled={busy || !member.email} onClick={async () => {
      setBusy(true); setError(""); setNotice("");
      try { await call("em_external_consent", { p_member: member.id, p_channel: "email", p_opted_in: enabled, p_evidence: "Community leader updated member email preference" }); setNotice("Email preference saved."); }
      catch(e) { setError(e.message); } finally { setBusy(false); }
    }}>Save email preference</button>
  </details>;
}
