export default function DashboardStat({ label, value, onOpen }) {
  const clickable = typeof value === "number" && value > 0 && Boolean(onOpen);
  const contents = <><span>{label}</span><strong>{value}</strong><small>{clickable ? `View ${label.toLowerCase()} →` : "Within your accessible communities"}</small></>;
  return clickable
    ? <button type="button" className="overview-stat dashboard-stat-link" onClick={onOpen} aria-label={`View ${label.toLowerCase()} (${value})`}>{contents}</button>
    : <article className="overview-stat">{contents}</article>;
}
