import { communitySegments } from "./communityDistribution.mjs";
export default function CommunityPulse({ summaries, ready, onOpen }) {
  const { total, segments } = communitySegments(ready ? summaries : []);
  const maximum = Math.max(1, ...segments.map(segment => segment.count));
  return <section className="community-pulse" aria-label="Members by community">
    <div className="analytics-heading"><h2>Community analytics</h2><span>Current membership</span></div>
    <div className="analytics-total"><span><i />Members</span><strong>{ready ? total.toLocaleString() : "—"}</strong></div>
    {segments.length ? <>
      <div className="membership-chart" aria-label="Member totals by community">
        <div className="membership-axis" aria-hidden="true">{[1, .75, .5, .25, 0].map(fraction => <span key={fraction}>{Math.round(maximum * fraction).toLocaleString()}</span>)}</div>
        <div className="membership-bars">{segments.map(segment => <button key={segment.community.id} onClick={() => onOpen(segment.community, "Members")} aria-label={`${segment.community.name}: ${segment.count} members`}><span className="membership-bar-value">{segment.count.toLocaleString()}</span><span className="membership-bar" style={{ height: `${segment.count / maximum * 100}%`, background: segment.color }} /><span className="membership-bar-label">{segment.community.name}</span></button>)}</div>
      </div>
      <div className="analytics-legend">{segments.map(segment => <button key={segment.community.id} onClick={() => onOpen(segment.community, "Members")}><i style={{ background: segment.color }} /><span>{segment.community.name}</span><strong>{segment.count.toLocaleString()}</strong></button>)}</div>
    </> : <p className="analytics-empty">{ready ? "Member totals will appear here as your communities grow." : "Your community snapshot is loading."}</p>}
  </section>;
}
