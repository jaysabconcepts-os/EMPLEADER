import { useState } from "react";
import { call } from "../messaging/api";

export default function Invitation({
  kind = "invite",
  token,
  user,
  onAccepted,
  onSignOut,
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function accept() {
    setBusy(true);
    setError("");
    try {
      await call(
        kind === "admin_invite"
          ? "em_accept_admin_invitation"
          : "em_accept_invitation",
        { p_token: token },
      );
      window.history.replaceState(null, "", window.location.pathname);
      onAccepted();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-logo">E</div>
        <h1>Community invitation</h1>
        <p>
          Signed in as {user.email}. Accept using the verified email address
          your leader invited.
        </p>
        {error && (
          <p role="alert" className="message-error">
            {error}
          </p>
        )}
        <button className="primary-button" disabled={busy} onClick={accept}>
          {busy ? "Accepting…" : "Accept invitation"}
        </button>
        <div className="auth-links">
          <button
            onClick={async () => {
              const error = await onSignOut();
              if (error) setError(error.message);
            }}
          >
            Use a different account
          </button>
          <button
            onClick={() => {
              window.history.replaceState(null, "", window.location.pathname);
              onAccepted();
            }}
          >
            Dismiss invitation
          </button>
        </div>
      </div>
    </div>
  );
}
