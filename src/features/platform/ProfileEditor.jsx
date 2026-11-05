import { useState } from "react";
import ProfilePictureSettings from "./ProfilePictureSettings";
import { call } from "../messaging/api";
export default function ProfileEditor({ profile, onSaved, expanded = false }) {
  const [name, setName] = useState(profile.name || ""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  return (
    <details className="platform-card profile-editor" open={expanded || undefined}>
      <summary>Your profile</summary>
      <ProfilePictureSettings key={profile.email || "account"} profile={profile} onSaved={onSaved} />
      {profile.email && <p className="profile-email">Sign-in email: {profile.email}</p>}
      <form
        className="platform-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setBusy(true);
          setMessage("");
          try {
            if (!name.trim()) throw new Error("Enter your display name.");
            await call("em_save_profile", { p_name: name.trim() });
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
            autoComplete="name"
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
