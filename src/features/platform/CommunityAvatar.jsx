import { useState } from "react";
export default function CommunityAvatar({ community, onImageError }) {
  const [failed, setFailed] = useState("");
  const avatar = community.avatar;
  const initials = community.name.trim().split(/\s+/).slice(0,2).map(word => word[0]).join("").toUpperCase() || "C";
  return <span className="community-avatar" aria-hidden="true">
    {avatar?.kind === "image" && failed !== avatar.value ? <img src={avatar.value} alt="" onError={() => { setFailed(avatar.value); onImageError?.(); }} /> : initials}
  </span>;
}
