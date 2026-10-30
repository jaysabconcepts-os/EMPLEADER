import { useState } from "react";
import { call } from "../messaging/api";
export default function ProfileEditor({ profile, onSaved }) {
  const [name, setName] = useState(profile.name || ""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  return (
    <details className="platform-card">
      <summary>Your profile</summary>
      <form
        className="platform-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setMessage("");
          try {
            await call("em_save_profile", { p_name: name });
            setMessage("Profile saved.");
            onSaved?.();
          } catch (error) {
            setMessage(error.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Display name
          <input
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <button disabled={busy}>
          {busy ? "Saving…" : "Save display name"}
        </button>
        {message && <p role="status">{message}</p>}
      </form>
    </details>
  );
}
