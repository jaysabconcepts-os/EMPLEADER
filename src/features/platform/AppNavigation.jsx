import ProfileAvatar from "./ProfileAvatar";
import PlatformIcon from "./PlatformIcon";
export default function AppNavigation({ navigation, page, onNavigate, name, email, image }) {
  return <><aside className="sidebar">
    <div className="sidebar-top"><button className="brand" onClick={() => onNavigate("Dashboard")} aria-label="EMPLEADER dashboard" title="EMPLEADER dashboard"><span className="brand-symbol">E<span className="brand-dot" /></span><span className="brand-name">EMPLEADER</span></button></div>
    <div className="sidebar-content"><nav className="sidebar-nav" aria-label="Main navigation">{navigation.map((item) => <button className={`nav-item ${page === item ? "active" : ""}`} key={item} aria-current={page === item ? "page" : undefined} aria-label={item} title={item} onClick={() => onNavigate(item)}><span aria-hidden="true" className="platform-nav-symbol"><PlatformIcon name={item} /></span><span className="nav-label">{item}</span></button>)}</nav></div>
    <footer className="sidebar-footer"><button className={`sidebar-profile-button ${page === "Profile" ? "active" : ""}`} onClick={() => onNavigate("Profile")} aria-current={page === "Profile" ? "page" : undefined} aria-label="Open your profile and settings" title="Profile & settings"><ProfileAvatar name={name || email || "User"} image={image} /><span className="profile-details"><strong>{name || email}</strong><span>Profile &amp; settings</span></span></button></footer>
  </aside>
  </>;
}
