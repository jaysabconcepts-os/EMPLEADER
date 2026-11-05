import PlatformIcon from "./PlatformIcon";
export default function DashboardStat({ label, value, onOpen }) {
  const clickable = typeof value === "number" && value > 0 && Boolean(onOpen);
  const contents = <><span className="metric-top"><span>{label}</span><span className="metric-symbol"><PlatformIcon name={{ Communities: "Communities", Members: "Profile", Groups: "Groups", "Active polls": "Polls" }[label]} /></span></span><strong>{value}</strong></>;
  return clickable
    ? <button type="button" className="overview-stat dashboard-stat-link" data-metric={label} onClick={onOpen} aria-label={`View ${label.toLowerCase()} (${value})`}>{contents}</button>
    : <article className="overview-stat" data-metric={label}>{contents}</article>;
}
