import NotificationBell from "../activities/NotificationBell";
import PlatformIcon from "./PlatformIcon";
export default function CommunityHeader({ page, community, communities, canCreate, creating, onSelect, onCreate, onSignOut, onNotifications }) {
  return <header className="topbar">
    <div className="desktop-breadcrumb"><span className="header-page">{page}{community && <small>{community.name}</small>}</span></div>
    <div className="topbar-actions">
      {community && ["owner","administrator"].includes(community.role) && onNotifications && <NotificationBell key={community.id} community={community} onOpen={onNotifications} />}
      {communities.length > 0 && <div className="community-switcher">
        <select aria-label="Selected community" value={community?.id || ""} onChange={(e) => onSelect(e.target.value)}>
          <option value="">All Communities</option>
          {communities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>}
      {canCreate && <button onClick={onCreate} className="primary-button header-create-community" aria-label="Create community" title="Create community" aria-haspopup="dialog" aria-expanded={creating}>
        <PlatformIcon name="Plus" /><span className="header-create-label">Create community</span>
      </button>}
      <button className="header-sign-out" onClick={onSignOut}>Sign out</button>
    </div>
  </header>;
}
