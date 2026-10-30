import { useEffect, useState } from "react";
import { supabase } from "./supabase";

function useWorkspaceMembers(workspaceId) {
  const [state, setState] = useState({ rows: [], loading: true, error: "" });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    async function load() {
      setState({ rows: [], loading: true, error: "" });
      try {
        const rows = [];
        // Supabase limits responses; paginate so large workspaces remain accurate.
        for (let offset = 0; ; offset += 1000) {
          const { data, error } = await supabase.from("members")
            .select("id, community_id, full_name, email, phone, date_joined")
            .eq("workspace_id", workspaceId).order("id").range(offset, offset + 999);
          if (error) throw error;
          rows.push(...data);
          if (data.length < 1000) break;
        }
        if (active) setState({ rows, loading: false, error: "" });
      } catch {
        if (active) setState({ rows: [], loading: false, error: "Unable to load members. Check your connection and workspace access." });
      }
    }
    load();
    const refresh = () => setRevision((value) => value + 1);
    window.addEventListener("empleader-members-changed", refresh);
    return () => { active = false; window.removeEventListener("empleader-members-changed", refresh); };
  }, [workspaceId, revision]);
  return { ...state, refresh: () => setRevision((value) => value + 1) };
}

export default function DashboardOverview({ workspace, communities, communitiesLoading, communitiesError, navigate, onCreate, canManage }) {
  const { rows: loadedRows, loading, error, refresh } = useWorkspaceMembers(workspace.id);
  const rows = loadedRows.filter(row => communities.some(c => c.id === row.community_id));
  const [period, setPeriod] = useState(6);
  const now = new Date();
  const months = Array.from({ length: period }, (_, index) => {
    const start = new Date(now.getFullYear(), now.getMonth() - period + index + 1, 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
    return { label: start.toLocaleDateString("en", { month: "short" }), count: rows.filter((member) => member.date_joined && new Date(member.date_joined) < end).length };
  });
  const max = Math.max(1, ...months.map((month) => month.count));
  const points = months.map((month, index) => `${45 + index * 650 / (period - 1)},${190 - month.count / max * 155}`).join(" ");
  return <section className="dashboard-overview">
    <div className="welcome-section"><div><div className="eyebrow">YOUR WORKSPACE AT A GLANCE</div><h1>Leadership starts with connection.</h1><p>Welcome back. Here’s how your community is growing.</p></div><button className="primary-button" disabled={!canManage} onClick={onCreate}>＋ New community</button></div>
    <div className="overview-toolbar"><span className="live-label"><i /> Workspace insights</span><button className="text-button" onClick={refresh} disabled={loading}>{loading ? "Updating…" : "↻ Refresh"}</button></div>
    {error && <p role="alert">{error} <button className="text-button" onClick={refresh}>Try again</button></p>}
    <div className="overview-stats" aria-busy={loading}>
      {[
        ["Total members", loading ? "…" : error ? "—" : rows.length.toLocaleString(), "Visible in your workspace access", "communities", "♧"],
        ["Members without email", loading ? "…" : error ? "—" : rows.filter(row => !row.email?.trim()).length.toLocaleString(), "Add email addresses before inviting", "members", "◎"],
        ["Total communities", communitiesLoading ? "…" : communitiesError ? "—" : communities.length.toLocaleString(), "Communities you can access", "communities", "▦"],
        ["Members without join date", loading ? "…" : error ? "—" : rows.filter(row => !row.date_joined).length.toLocaleString(), "Complete records for accurate growth", "members", "↗"],
      ].map(([label, value, note, page, symbol]) => <button className="overview-stat" key={label} onClick={() => navigate(page)}><span className="overview-stat-top">{label}<span className="metric-icon">{symbol}</span></span><strong>{value}</strong><span className="metric-note">{note}</span></button>)}
    </div>
    <div className="growth-panel"><div className="card-heading"><div><h2>Membership growth</h2><p>Cumulative membership by recorded join date</p></div><select aria-label="Growth chart period" value={period} onChange={(event) => setPeriod(Number(event.target.value))}><option value={6}>Last 6 months</option><option value={12}>Last 12 months</option></select></div>
      {loading ? <div className="chart-empty" role="status">Loading membership history…</div> : error ? <div className="chart-empty">Membership history is unavailable.</div> : !rows.some((row) => row.date_joined) ? <div className="chart-empty">No membership history yet. Add members with a join date to see growth.</div> : <><svg className="growth-chart" viewBox="0 0 740 240" role="img" aria-label={months.map((month) => `${month.label}: ${month.count} members`).join(", ")}>
        {[0, 1, 2, 3].map((line) => <g key={line}><line x1="45" x2="695" y1={35 + line * 155 / 3} y2={35 + line * 155 / 3} stroke="#e8edf4" strokeDasharray="4 5" /><text x="5" y={40 + line * 155 / 3}>{Math.round(max * (3 - line) / 3)}</text></g>)}
        <polygon points={`45,190 ${points} 695,190`} fill="#edf1ff"/><polyline points={points} fill="none" stroke="#5965d8" strokeWidth="3" strokeLinejoin="round" />
        {months.map((month, index) => <g key={index}><circle cx={45 + index * 650 / (period - 1)} cy={190 - month.count / max * 155} r="4" fill="#5965d8"><title>{month.label}: {month.count} members</title></circle><text textAnchor="middle" x={45 + index * 650 / (period - 1)} y="225">{month.label}</text></g>)}
      </svg><p className="chart-note">Based on current member records; deleted members are not included. {rows.filter((row) => !row.date_joined).length} members have no join date.</p></>}
    </div>
  </section>;
}

export function MemberDirectory({ workspace, communities, onOpenCommunity, canManage }) {
  const { rows: loadedRows, loading, error, refresh } = useWorkspaceMembers(workspace.id);
  const rows = loadedRows.filter(row => communities.some(c => c.id === row.community_id));
  const [search, setSearch] = useState("");
  const [communityId, setCommunityId] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const selected = rows.find(row => row.id === selectedId);
  const filtered = rows.filter((row) => (!communityId || String(row.community_id) === communityId) && `${row.full_name} ${row.email || ""} ${row.phone || ""}`.toLowerCase().includes(search.toLowerCase()));
  return <section><div className="page-heading"><div><div className="eyebrow">YOUR PEOPLE</div><h1>Members</h1><p>Find people across your workspace. Open a community to add or manage members.</p></div><button className="primary-button" disabled={!canManage || !communityId} onClick={() => onOpenCommunity(communities.find((item) => String(item.id) === communityId))}>＋ Add member in community</button></div>
    <div className="directory-filters"><input aria-label="Search members" placeholder="Search name, email or phone…" value={search} onChange={(event) => setSearch(event.target.value)} /><select aria-label="Filter members by community" value={communityId} onChange={(event) => { setCommunityId(event.target.value); setSelectedId(null); }}><option value="">All communities</option>{communities.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></div>
    <div className="directory-panel">{loading ? <p role="status">Loading registered members…</p> : error ? <p role="alert">{error} <button onClick={refresh}>Retry</button></p> : <><p>{filtered.length} members · Select a member to view information</p>{!filtered.length && <div className="chart-empty">{search || communityId ? "No members match your filters." : "No members yet. Choose a community to add your first member."}</div>}{filtered.map((row) => <button key={row.id} className="directory-row" onClick={() => setSelectedId(row.id)}><span className="directory-avatar">{row.full_name?.slice(0, 1) || "M"}</span><span><strong>{row.full_name}</strong><small>{row.email || "No email provided"}</small></span><span>{communities.find((item) => item.id === row.community_id)?.name || "Community unavailable"}</span><span>→</span></button>)}</>}</div>
    {selected && <div className="directory-panel member-detail"><div className="card-heading"><h2>{selected.full_name}</h2><button className="text-button" onClick={() => setSelectedId(null)}>Close details</button></div><dl><dt>Email</dt><dd>{selected.email || "Not provided"}</dd><dt>Phone</dt><dd>{selected.phone || "Not provided"}</dd><dt>Joined</dt><dd>{selected.date_joined || "Not provided"}</dd></dl>{communities.some((item) => item.id === selected.community_id) && <button className="primary-button" onClick={() => onOpenCommunity(communities.find((item) => item.id === selected.community_id))}>Open community →</button>}</div>}
  </section>;
}
