import { useEffect, useState } from "react";
import Auth from "./Auth";
import { authRedirect } from "./features/access/authRedirect.mjs";
import { supabase } from "./supabase";
import { observeSession } from "./features/access/observeSession.mjs";
import PasswordRecovery from "./features/access/PasswordRecovery";
import Invitation from "./features/access/Invitation";
import RegistrationPortal from "./features/platform/RegistrationPortal";
import PlatformShell from "./features/platform/PlatformShell";
import "./Auth.css";
import "./App.css";
import "./Dashboard.css";
import "./features/messaging/Messages.css";
import "./features/platform/Platform.css";
import "./features/platform/Design.css";
function invitation() {
  const hash = new URLSearchParams(window.location.hash.slice(1)),
    query = new URLSearchParams(window.location.search);
  for (const kind of ["admin_invite", "invite", "join"]) {
    const token = hash.get(kind) || query.get(kind);
    if (token && /^[a-f0-9]{64}$/.test(token)) return { kind, token };
  }
  return null;
}
export default function App() {
  const [session, setSession] = useState(null),
    [checking, setChecking] = useState(true),
    [error, setError] = useState(""),
    [invite, setInvite] = useState(invitation),
    [recovery, setRecovery] = useState(
      () => new URLSearchParams(window.location.search).get("recovery") === "1",
    ),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    const updateInvitation = () => setInvite(invitation());
    window.addEventListener("hashchange", updateInvitation);
    window.addEventListener("popstate", updateInvitation);
    return () => {
      window.removeEventListener("hashchange", updateInvitation);
      window.removeEventListener("popstate", updateInvitation);
    };
  }, []);
  useEffect(
    () =>
      observeSession(supabase.auth, {
        onSession: (value) => {
          setSession(value);
          setChecking(false);
        },
        onRecovery: () => setRecovery(true),
        onError: (error) => {
          setError(error.message);
          setChecking(false);
        },
      }),
    [],
  );
  async function signOut() {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        setError(error.message);
        return error;
      }
      setRecovery(false);
      setError("");
      return null;
    } catch (error) {
      setError(error.message);
      return error;
    }
  }
  if (checking)
    return (
      <div className="auth-page" role="status">
        Loading EMPLEADER…
      </div>
    );
  if (invite?.kind === "join" && !recovery)
    return <RegistrationPortal key={`${invite.token}-${session?.user.id || "guest"}`} token={invite.token} user={session?.user} onSignOut={signOut} onComplete={() => { setInvite(null); setRevision((v) => v + 1); }} />;
  if (!session)
    return (
      <>
        {invite && (
          <p className="invitation-banner">
            You have a community invitation. Sign in or register with the
            invited email.
          </p>
        )}
        <Auth invitationToken={invite?.token} invitationKind={invite?.kind} />
        {error && <p role="alert">{error}</p>}
      </>
    );
  if (recovery)
    return (
      <PasswordRecovery
        onSignOut={signOut}
        onComplete={() => {
          setRecovery(false);
          window.history.replaceState(null, "", authRedirect(window.location.origin, window.location.pathname, { kind: invite?.kind, token: invite?.token }));
        }}
      />
    );
  if (invite)
    return (
      <Invitation
        kind={invite.kind}
        token={invite.token}
        user={session.user}
        onSignOut={signOut}
        onAccepted={() => {
          setInvite(null);
          setRevision((v) => v + 1);
        }}
      />
    );
  return (
    <PlatformShell
      key={`${session.user.id}-${revision}`}
      user={session.user}
      onSignOut={signOut}
    />
  );
}
