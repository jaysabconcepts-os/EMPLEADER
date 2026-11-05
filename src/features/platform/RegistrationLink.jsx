import { useEffect, useState } from "react";
import { call } from "../messaging/api";
import RegistrationQr from "./RegistrationQr.jsx";

export default function RegistrationLink({ community }) {
  const [enabled, setEnabled] = useState(null);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let active = true;
    call("em_registration_link", { p_community: community.id, p_action: "status" })
      .then((data) => { if (active) setEnabled(data.enabled); })
      .catch((e) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [community.id]);
  async function change(action) {
    if (busy) return;
    if (action === "rotate" && enabled && !window.confirm("Replace the registration link? Previously shared links will stop working.")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const data = await call("em_registration_link", { p_community: community.id, p_action: action });
      setEnabled(data.enabled);
      setLink(data.token ? `${window.location.origin}/?join=${data.token}` : "");
      setNotice(action === "disable" ? "Registration link disabled. Existing members are unchanged." : "Link created. Copy the link or download its QR code now.");
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <section className="platform-card">
    <h2>Community registration portal</h2>
    <p>Share a link so people can create an account and join {community.name}. After verifying their email, they appear in Members and can read community messages by default, along with basic community information. Replies stay off until you permit them in Platform access.</p>
    <p>The community Member Portal must be enabled. Other permissions and explicit access restrictions remain under your control.</p>
    {error && <p role="alert" className="message-error">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <p>{enabled === null ? "Checking registration availability…" : enabled ? "Registration link is active" : "Registration link is disabled"}</p>
    <div className="composer-actions">
      <button className="primary-button" disabled={busy || enabled === null} onClick={() => change("rotate")}>{enabled ? "Generate replacement link" : "Create registration link"}</button>
      {enabled && <button disabled={busy} onClick={() => change("disable")}>Disable link</button>}
    </div>
    {link && <div className="invitation-link">
      <label>Community sign-up link<input aria-label="Community sign-up link" readOnly value={link} onFocus={(e) => e.target.select()} /></label>
      <button onClick={async () => { try { await navigator.clipboard.writeText(link); setNotice("Registration link copied."); } catch { setError("Select the link and copy it manually."); } }}>Copy registration link</button>
      {!busy && <RegistrationQr key={link} link={link} communityName={community.name} />}
    </div>}
  </section>;
}
