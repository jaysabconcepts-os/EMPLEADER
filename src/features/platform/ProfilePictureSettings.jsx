import { useRef, useState } from "react";
import { call } from "../messaging/api";
import ProfileAvatar from "./ProfileAvatar";
export default function ProfilePictureSettings({ profile, onSaved }) {
  const input = useRef(null);
  const request = useRef(0);
  const [avatar, setAvatar] = useState(profile.image ? { kind: "image", value: profile.image } : null);
  const [busy, setBusy] = useState(false), [reading, setReading] = useState(false);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [invalid, setInvalid] = useState(false);
  async function upload(file) {
    if (!file) return;
    const current = ++request.current;
    setError(""); setNotice("");
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 1.5 * 1024 * 1024) {
      setError("Choose a PNG, JPG or WebP picture up to 1.5 MB."); return;
    }
    setReading(true);
    try {
      const value = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Could not read the image."));
        reader.readAsDataURL(file);
      });
      if (current !== request.current) return;
      setInvalid(false); setAvatar({ kind: "image", value }); setNotice("Image selected. Save to apply.");
    } catch (e) { if (current === request.current) setError(e.message); }
    finally { if (current === request.current) setReading(false); }
  }
  async function save() {
    if (busy || reading || invalid) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await call("em_set_profile_picture", { p_image: avatar?.value || null });
      setNotice("Profile picture saved."); onSaved?.();
    } catch (e) {
      setError(["PGRST202", "PGRST205", "42P01", "42883"].includes(e.code)
        ? "Profile pictures have not been enabled yet. Your image is still previewed here. Try Save again after the account picture feature is enabled."
        : e.message);
    }
    finally { setBusy(false); }
  }
  return <section className="profile-picture-settings" aria-label="Profile picture">
    <h3>Profile picture</h3><p>Shown with your messages. Initials appear when no picture is set.</p>
    <div className="avatar-preview"><ProfileAvatar key={avatar?.value || "initials"} name={profile.name || profile.email || "Member"} image={avatar?.value} onImageError={() => { setInvalid(true); setError("This image could not be displayed. Choose another PNG, JPG or WebP image."); setNotice(""); }} /></div>
    <div className="avatar-upload">
      <button type="button" disabled={busy || reading} onClick={() => input.current?.click()}>{reading ? "Reading image…" : avatar ? "Replace image" : "Upload image"}</button>
      <input ref={input} hidden aria-label="Choose profile picture" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy || reading} onChange={e => { const file=e.target.files?.[0]; e.target.value=""; upload(file); }} />
      <small>PNG, JPG or WebP · up to 1.5 MB</small>
    </div>
    <div className="composer-actions"><button type="button" className="primary-button" disabled={busy || reading || invalid} onClick={save}>{busy ? "Saving…" : "Save picture"}</button>
      {avatar && <button type="button" disabled={busy || reading} onClick={() => { request.current += 1; setAvatar(null); setInvalid(false); setError(""); setNotice(""); }}>Use initials</button>}
    </div>
    {error && <p role="alert" className="message-error">{error}</p>}{notice && <p role="status">{notice}</p>}
  </section>;
}
