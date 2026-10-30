import PlatformIcon from "./PlatformIcon";
export default function CommunityHeader({ page, community, communities, canCreate, creating, onSelect, onCreate, onSignOut }) {
  return <header className="topbar">
    <div className="desktop-breadcrumb">{page}{community && ` / ${community.name}`}</div>
    <div className="topbar-actions">
      <label className="community-switcher">Community
        <select aria-label="Selected community" value={community?.id || ""} onChange={(e) => onSelect(e.target.value)}>
          <option value="">All Communities</option>
          {communities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      {canCreate && <button onClick={onCreate} className="primary-button header-create-community" aria-label="Create community" title="Create community" aria-haspopup="dialog" aria-expanded={creating}>
        <PlatformIcon name="Plus" /><span className="header-create-label">Create community</span>
      </button>}
      <button className="header-sign-out" onClick={onSignOut}>Sign out</button>
    </div>
  </header>;
}
