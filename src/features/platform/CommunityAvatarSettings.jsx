import { useRef, useState } from "react";
import { call } from "../messaging/api";
import CommunityAvatar from "./CommunityAvatar";
export default function CommunityAvatarSettings({ community, onSaved }) {
  const input = useRef(null);
  const request = useRef(0);
  const [avatar, setAvatar] = useState(community.avatar?.kind === "image" ? community.avatar : null);
  const [busy, setBusy] = useState(false), [reading, setReading] = useState(false);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [invalid, setInvalid] = useState(false);
  async function upload(file) {
    if (!file) return;
    const current = ++request.current;
    setError(""); setNotice("");
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 1.5 * 1024 * 1024) {
      setError("Choose a PNG, JPG or WebP logo up to 1.5 MB."); return;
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
      await call("em_set_community_avatar", { p_community: community.id, p_kind: avatar?.kind || "initials", p_value: avatar?.value || "" });
      setNotice("Community logo saved."); onSaved?.();
    } catch (e) {
      setError(["PGRST202", "PGRST205", "42P01", "42883"].includes(e.code)
        ? "Logo saving has not been enabled yet. Your image is still previewed here. Ask the app administrator to enable community logos, then try Save again."
        : e.message);
    }
    finally { setBusy(false); }
  }
  return <section className="platform-card community-avatar-settings" aria-label="Community logo">
    <h2>Community logo</h2>
    <div className="avatar-preview"><CommunityAvatar key={avatar?.value || "initials"} community={{ ...community, avatar }} onImageError={() => { setInvalid(true); setError("This image could not be displayed. Choose another PNG, JPG or WebP image."); setNotice(""); }} /><span>{community.name}</span></div>
    <div className="avatar-upload">
      <button type="button" disabled={busy || reading} onClick={() => input.current?.click()}>{reading ? "Reading image…" : avatar ? "Replace image" : "Upload image"}</button>
      <input ref={input} hidden aria-label="Choose community logo" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy || reading} onChange={e => { const file=e.target.files?.[0]; e.target.value=""; upload(file); }} />
      <small>PNG, JPG or WebP · up to 1.5 MB</small>
    </div>
    <div className="composer-actions"><button type="button" className="primary-button" disabled={busy || reading || invalid} onClick={save}>{busy ? "Saving…" : "Save"}</button>
      {avatar && <button type="button" disabled={busy || reading} onClick={() => { request.current += 1; setAvatar(null); setInvalid(false); setError(""); setNotice(""); }}>Use initials</button>}
    </div>
    {error && <p role="alert" className="message-error">{error}</p>}{notice && <p role="status">{notice}</p>}
  </section>;
}
