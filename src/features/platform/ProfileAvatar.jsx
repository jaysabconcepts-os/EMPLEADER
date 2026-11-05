import CommunityAvatar from "./CommunityAvatar";
export default function ProfileAvatar({ name = "Member", image, onImageError }) {
  return <span className="profile-avatar-wrap"><CommunityAvatar community={{ name, avatar: image ? { kind: "image", value: image } : null }} onImageError={onImageError} /></span>;
}
