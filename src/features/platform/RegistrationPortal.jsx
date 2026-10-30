import { useEffect, useState } from "react";
import Auth from "../../Auth";
import { call } from "../messaging/api";

export default function RegistrationPortal({ token, user, onComplete, onSignOut }) {
  const [community, setCommunity] = useState(null);
  const [error, setError] = useState("");
  const [name, setName] = useState(typeof user?.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "");
  const [busy, setBusy] = useState(false);
  const [registered, setRegistered] = useState(false);
  const [ready, setReady] = useState(false);
  const [automaticFinished, setAutomaticFinished] = useState(false);
  useEffect(() => {
    let active = true;
    call("em_registration_preview", { p_token: token })
      .then((data) => {
        if (!active) return;
        setCommunity(data);
        if (!data) setError("This registration link is disabled or has been replaced. Ask your leader for a new link.");
      })
      .catch((e) => { if (active) setError(e.message); })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, [token]);
  // A signup stores the chosen name in Auth metadata. On the verified return,
  // registration is automatic; existing accounts supply/confirm their name below.
  const signupName = typeof user?.user_metadata?.full_name === "string" ? user.user_metadata.full_name.trim() : "";
  const joining = Boolean(user && community && signupName && !automaticFinished);
  useEffect(() => {
    if (!user || !community || !signupName) return;
    let active = true;
    call("em_register_member", { p_token: token, p_name: signupName })
      .then(() => { if (active) setRegistered(true); })
      .catch((e) => { if (active) setError(e.message); })
      .finally(() => { if (active) setAutomaticFinished(true); });
    return () => { active = false; };
  }, [user, community, signupName, token]);
  function finish() {
    window.history.replaceState(null, "", window.location.pathname);
    onComplete();
  }
  if (ready && community && !user) return <>
    <div className="registration-heading"><span className="eyebrow">COMMUNITY REGISTRATION</span><h1>Join {community.name}</h1><p>Create an account or sign in. After email verification, you’ll join the member list. You can read community information, your messages and community announcements. Your leader controls reply permission and access to other content.</p></div>
    <Auth invitationToken={token} invitationKind="join" initialMode="register" collectName />
  </>;
  return <div className="auth-page"><section className="auth-card">
    <div className="auth-logo">E</div>
    <h1>{registered ? "You’re on the member list" : community ? `Join ${community.name}` : "Community registration"}</h1>
    {error && <p role="alert" className="message-error">{error}</p>}
    {!ready && <p role="status">Loading community…</p>}
    {registered ? <><p>You can view community information, your messages and community announcements when portal access is enabled. Your leader can permit replies and access to other content.</p><button className="primary-button" onClick={finish}>Continue to EMPLEADER</button></> : user && community ? <>
      <p>Joining as {user.email}. Verify your email before joining.</p>
      {joining && <p role="status">Completing your community registration…</p>}
      <form onSubmit={async (e) => { e.preventDefault(); if (busy || joining) return; setBusy(true); setError(""); try { await call("em_register_member", { p_token: token, p_name: name }); setRegistered(true); } catch(e) { setError(e.message); } finally { setBusy(false); } }}>
        <label>Your full name<input disabled={busy || joining} required maxLength={200} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <button disabled={busy || joining}>{busy ? "Joining…" : "Join community"}</button>
      </form>
    </> : null}
    <div className="auth-links"><button onClick={finish}>Back to EMPLEADER</button>{user && <button onClick={async () => { const e = await onSignOut(); if(e) setError(e.message); }}>Use another account</button>}</div>
  </section></div>;
}
