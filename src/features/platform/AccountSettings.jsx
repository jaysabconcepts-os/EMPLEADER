import BirthdayConsent from "../activities/BirthdayConsent";
import { useState } from "react";
import { supabase } from "../../supabase";
import { isManager } from "./model.mjs";
import ProfileEditor from "./ProfileEditor";
export default function AccountSettings({ profile, communities, density, onDensityChange, theme = "light", onThemeChange, onSaved, onOpen, onSignOut }) {
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState(""), [error, setError] = useState("");
  const managed = communities.filter((community) => isManager(community.role));
  return <section className="account-settings">
    <header className="page-heading"><div><div className="eyebrow">YOUR ACCOUNT</div><h1>Profile &amp; settings</h1><p>Manage your profile and personal preferences.</p></div></header>
    <ProfileEditor profile={profile} onSaved={onSaved} expanded />
    <section className="platform-card platform-form"><h2>Display preferences</h2><label>Appearance<select value={theme} onChange={(e) => onThemeChange(e.target.value)}><option value="light">Light mode</option><option value="dark">Dark mode</option></select></label><label>Layout density<select value={density} onChange={(e) => onDensityChange(e.target.value)}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></label><p>Saved on this device for your account.</p></section>
    {!!managed.length && <section className="platform-card"><h2>Community settings</h2><p>Update community details, member access and registration settings.</p>{managed.map((community) => <button key={community.id} className="platform-list-row" onClick={() => onOpen(community, "Settings")}><strong>{community.name}</strong><small>{community.role === "owner" ? "Owner" : "Administrator"} · Open settings →</small></button>)}</section>}
    <BirthdayConsent />
    <section className="platform-card"><h2>Account security</h2><p>Request a secure link to change your password.</p>{error && <p role="alert" className="message-error">{error}</p>}{notice && <p role="status">{notice}</p>}<button disabled={busy || !profile.email} onClick={async () => {
      if (busy) return;
      setBusy(true); setNotice(""); setError("");
      try {
        const { error } = await supabase.auth.resetPasswordForEmail(profile.email, { redirectTo: `${window.location.origin}/?recovery=1` });
        if (error) throw error;
        setNotice("Password reset requested. Check your email for the next steps.");
      } catch(e) { setError(e.message); } finally { setBusy(false); }
    }}>{busy ? "Requesting…" : "Send password reset link"}</button></section>
    <button className="account-sign-out" onClick={onSignOut}>Sign out</button>
  </section>;
}
