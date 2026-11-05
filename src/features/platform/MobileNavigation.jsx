import PlatformIcon from "./PlatformIcon";
export default function MobileNavigation({ navigation, page, onNavigate }) {
  return <nav className="mobile-bottom-nav" aria-label="Mobile navigation">{[...navigation, "Profile"].map((item) => <button key={item} className={`nav-item ${page === item ? "active" : ""}`} aria-current={page === item ? "page" : undefined} onClick={() => onNavigate(item)}><PlatformIcon name={item} /><span>{item}</span></button>)}</nav>;
}
