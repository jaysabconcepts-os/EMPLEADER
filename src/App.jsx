import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import Auth from "./Auth";
import DashboardOverview, { MemberDirectory } from "./DashboardOverview";
import WorkspaceAccess from "./features/access/WorkspaceAccess";
import PasswordRecovery from "./features/access/PasswordRecovery.jsx";
import { useAccess } from "./features/access/accessContext";
import { readAll } from "./data/readAll.mjs";
import Messages from "./features/messaging/Messages";
import { CommunityAccessSettings } from "./features/access/MemberAccess";
import SessionGate from "./features/access/SessionGate";
import { observeSession } from "./features/access/observeSession.mjs";
import { readInvitationToken } from "./features/access/invitationToken";
import WorkspaceManager from "./WorkspaceManager";
import "./Auth.css";
import { supabase } from "./supabase";
import "./App.css";
import "./Dashboard.css";
import MemberManager from "./MemberManager";
import GroupManager from "./GroupManager";
import LeadershipManager from "./LeadershipManager.jsx";

/* =========================================
   EMPLEADER — ICONS
========================================= */

const icons = {
  home: (
    <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" />
  ),

  communities: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="2" />
      <rect x="14" y="3" width="7" height="7" rx="2" />
      <rect x="3" y="14" width="7" height="7" rx="2" />
      <rect x="14" y="14" width="7" height="7" rx="2" />
    </>
  ),

  members: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20v-2a6 6 0 0 1 12 0v2" />
      <path d="M17 5a3 3 0 0 1 0 6M19 14a5 5 0 0 1 2 4v2" />
    </>
  ),

  activity: <path d="M3 12h4l3-8 4 16 3-8h4" />,

  more: (
    <>
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </>
  ),

  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M7 3v4M17 3v4M3 10h18" />
    </>
  ),

  chart: (
    <path d="M4 20V13M10 20V8M16 20V4M22 20V11" />
  ),

  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2" />
    </>
  ),

  plus: <path d="M12 5v14M5 12h14" />,

  chevron: <path d="m9 18 6-6-6-6" />,

  menu: <path d="M4 6h16M4 12h16M4 18h16" />,

  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </>
  ),

  bell: (
    <>
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
      <path d="M10 21h4" />
    </>
  ),

  arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,

  users: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3 20v-2a6 6 0 0 1 12 0v2" />
    </>
  ),

  close: <path d="M18 6 6 18M6 6l12 12" />,

  back: <path d="m15 18-6-6 6-6" />,
};

function Icon({ name, size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icons[name] || icons.communities}
    </svg>
  );
}

/* =========================================
   NAVIGATION
========================================= */

const primaryNavigation = [
  { id: "home", label: "Dashboard", icon: "home" },
  {
    id: "communities",
    label: "Communities",
    icon: "communities",
  },
  { id: "messages", label: "Messages", icon: "bell" },
  { id: "activity", label: "Activities", icon: "activity" },
];

const secondaryNavigation = [
  { id: "reports", label: "Reports", icon: "chart" },
  {
    id: "settings",
    label: "Settings",
    icon: "settings",
  },
];

/* =========================================
   COMMUNITY DATA
========================================= */

function getInitials(name) {
  return String(name || "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0] || "")
    .join("")
    .toUpperCase();
}

/* =========================================
   MODAL STYLING
========================================= */

const modalStyles = `
  .empleader-modal-overlay {
    position: fixed;
    inset: 0;
    z-index: 9999;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    background: rgba(15, 23, 42, 0.38);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
  }

  .empleader-modal {
    width: 100%;
    max-width: 460px;
    max-height: 90dvh;
    overflow-y: auto;
    box-sizing: border-box;
    padding: 32px;
    border-radius: 24px;
    background: #ffffff;
    box-shadow: 0 24px 80px rgba(0, 0, 0, 0.15);
    color: #1d1d1f;
    text-align: left;
  }

  .empleader-modal-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 8px;
  }

  .empleader-modal h2 {
    margin: 0;
    font-size: 26px;
    font-weight: 650;
    letter-spacing: -0.8px;
    color: #1d1d1f;
  }

  .empleader-modal-description {
    margin: 0 0 28px;
    color: #86868b;
    font-size: 14px;
    line-height: 1.6;
  }

  .empleader-modal-close {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    flex-shrink: 0;
    border: none;
    border-radius: 50%;
    background: #f2f2f7;
    color: #636366;
    cursor: pointer;
  }

  .empleader-modal form {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .empleader-modal label {
    font-size: 13px;
    font-weight: 600;
    color: #3a3a3c;
  }

  .empleader-modal input,
  .empleader-modal textarea {
    width: 100%;
    box-sizing: border-box;
    padding: 14px 16px;
    border: 1px solid #e5e5ea;
    border-radius: 12px;
    background: #f9f9fb;
    color: #1d1d1f;
    font: inherit;
    font-size: 14px;
    outline: none;
  }

  .empleader-modal input:focus,
  .empleader-modal textarea:focus {
    border-color: #007aff;
    box-shadow: 0 0 0 3px rgba(0, 122, 255, 0.1);
  }

  .empleader-modal textarea {
    resize: vertical;
  }

  .empleader-modal-actions {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    gap: 12px;
    margin-top: 20px;
  }

  .empleader-modal-cancel {
    padding: 12px 20px;
    border: none;
    border-radius: 12px;
    background: #f2f2f7;
    color: #1d1d1f;
    font: inherit;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
  }

  .empleader-modal .primary-button {
    border-radius: 12px;
  }

  .empleader-detail-back {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    border: none;
    background: transparent;
    color: #007aff;
    font: inherit;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    padding: 0;
    margin-bottom: 28px;
  }

  .empleader-detail-header {
    display: flex;
    align-items: center;
    gap: 18px;
    margin-bottom: 30px;
  }

  .empleader-detail-header h1 {
    margin: 0 0 8px;
  }

  .empleader-detail-header p {
    margin: 0;
    color: #86868b;
  }

  .empleader-detail-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 20px;
    margin-top: 24px;
  }

  .empleader-detail-card {
    background: #fff;
    border: 1px solid #e5e5ea;
    border-radius: 20px;
    padding: 26px;
    min-width: 0;
  }

  .empleader-detail-card h2 {
    font-size: 18px;
    margin: 0 0 10px;
    letter-spacing: -0.4px;
  }

  .empleader-detail-card p {
    color: #86868b;
    font-size: 14px;
    line-height: 1.7;
    margin: 0;
  }

  .empleader-detail-number {
    font-size: 38px;
    font-weight: 700;
    letter-spacing: -1.5px;
    margin-bottom: 10px;
  }

  .empleader-detail-full {
    grid-column: 1 / -1;
  }

  /* Full-width community panels: give member profiles room to breathe. */
  .empleader-detail-grid > .empleader-detail-card {
    grid-column: 1 / -1;
  }

  .empleader-detail-card .empleader-member-card {
    display: grid;
    grid-template-columns: 48px minmax(0, 1fr) auto;
    align-items: center;
    gap: 18px;
  }

  .empleader-detail-card .empleader-member-info {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .empleader-detail-card .empleader-member-actions {
    width: auto;
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  @media (max-width: 680px) {
    .empleader-detail-card .empleader-member-card {
      grid-template-columns: 46px minmax(0, 1fr);
    }

    .empleader-detail-card .empleader-member-actions {
      grid-column: 1 / -1;
      width: 100%;
    }
  }

  .empleader-detail-placeholder {
    padding: 24px 0;
    text-align: center;
    color: #86868b;
  }

  @media (max-width: 600px) {
    .empleader-modal {
      padding: 24px;
      border-radius: 20px;
    }

    .empleader-modal-actions {
      flex-direction: column-reverse;
      align-items: stretch;
    }

    .empleader-modal-actions button {
      width: 100%;
      justify-content: center;
    }

    .empleader-detail-grid {
      grid-template-columns: 1fr;
    }

    .empleader-detail-header {
      align-items: flex-start;
    }

    .empleader-detail-card {
      padding: 22px;
    }
  }
`;


/* =========================================
   PHASE 13 — LIVE LEADERSHIP ANALYTICS
========================================= */

function LeadershipAnalytics({ workspace, community = null }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const refresh = () => setRefreshKey((value) => value + 1);
    window.addEventListener("empleader-groups-changed", refresh);
    window.addEventListener("empleader-leadership-changed", refresh);
    window.addEventListener("empleader-members-changed", refresh);
    return () => {
      window.removeEventListener("empleader-groups-changed", refresh);
      window.removeEventListener("empleader-leadership-changed", refresh);
      window.removeEventListener("empleader-members-changed", refresh);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const scope = (query) => readAll(query.eq("workspace_id", workspace.id));
        const [membersRes, groupsRes, rolesRes, appointmentsRes, membershipsRes, communitiesRes] =
          await Promise.all([
            scope(supabase.from("members").select("id, community_id, full_name")),
            scope(supabase.from("groups").select("id, community_id, name")),
            scope(supabase.from("leadership_roles").select("id, name, scope")),
            scope(supabase.from("leadership_appointments").select("id, member_id, role_id, group_id, status, appointed_at, start_date")),
            scope(supabase.from("group_members").select("group_id, member_id, is_leader")),
            scope(supabase.from("communities").select("id, name")),
          ]);
        const results = [membersRes, groupsRes, rolesRes, appointmentsRes, membershipsRes, communitiesRes];
        const failed = results.find((result) => result.error);
        if (failed) throw failed.error;
        if (cancelled) return;

        const members = membersRes.data || [];
        const groups = groupsRes.data || [];
        const roles = rolesRes.data || [];
        const appointments = appointmentsRes.data || [];
        const memberships = membershipsRes.data || [];
        const communities = communitiesRes.data || [];
        const memberMap = new Map(members.map((m) => [m.id, m]));
        const groupMap = new Map(groups.map((g) => [g.id, g]));
        const roleMap = new Map(roles.map((r) => [r.id, r]));
        const relevantMembers = community
          ? members.filter((m) => m.community_id === community.id)
          : members;
        const relevantGroups = community
          ? groups.filter((g) => g.community_id === community.id)
          : groups;
        const memberIds = new Set(relevantMembers.map((m) => m.id));
        const groupIds = new Set(relevantGroups.map((g) => g.id));
        const relevantAppointments = appointments.filter((a) => {
          if (!community) return true;
          return a.group_id
            ? groupIds.has(a.group_id)
            : memberIds.has(a.member_id);
        });
        const active = relevantAppointments.filter((a) => a.status === "active");
        const groupLeaderRoleIds = new Set(
          roles.filter((r) => r.name?.toLowerCase() === "group leader" &&
            r.scope?.toLowerCase() === "group").map((r) => r.id)
        );
        const ledGroups = new Set(active
          .filter((a) => groupLeaderRoleIds.has(a.role_id) && a.group_id)
          .map((a) => a.group_id));
        const recent = [...relevantAppointments]
          .sort((a, b) => new Date(b.appointed_at || b.start_date || 0) -
            new Date(a.appointed_at || a.start_date || 0))
          .slice(0, 6);
        const byRole = active.reduce((acc, a) => {
          const label = roleMap.get(a.role_id)?.name || "Unspecified role";
          acc[label] = (acc[label] || 0) + 1;
          return acc;
        }, {});
        const groupOverview = relevantGroups.map((g) => ({
          ...g,
          members: new Set(memberships.filter((m) => m.group_id === g.id).map((m) => m.member_id)).size,
          leaders: new Set(active.filter((a) => a.group_id === g.id &&
            groupLeaderRoleIds.has(a.role_id)).map((a) => a.member_id)).size,
        })).sort((a, b) => b.members - a.members);
        const communityMap = new Map(communities.map((c) => [c.id, c.name]));
        if (!cancelled) setData({
          memberCount: relevantMembers.length,
          groupCount: relevantGroups.length,
          activeLeaderCount: new Set(active.map((a) => a.member_id)).size,
          openGroupLeadership: relevantGroups.length - ledGroups.size,
          recent: recent.map((a) => ({
            ...a,
            memberName: memberMap.get(a.member_id)?.full_name || "Unknown member",
            roleName: roleMap.get(a.role_id)?.name || "Leadership role",
            groupName: groupMap.get(a.group_id)?.name || "",
          })),
          byRole: Object.entries(byRole).sort((a, b) => b[1] - a[1]),
          groupOverview,
          communityMap,
        });
      } catch (err) {
        if (!cancelled) setError(err.message || "Unable to load analytics.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [workspace.id, community, refreshKey]);

  const panel = {
    background: "#fff", border: "1px solid #e5e5ea",
    borderRadius: 20, padding: 24, minWidth: 0,
  };
  const grid = {
    display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
    gap: 16, marginBottom: 20,
  };
  const button = {
    border: "1px solid #d8e6fb", borderRadius: 10,
    padding: "8px 12px", background: "#f4f8ff", color: "#1769c2",
    cursor: "pointer", fontWeight: 600,
  };

  return (
    <section style={{ margin: "28px 0 32px" }} aria-label="Leadership analytics">
      <div style={{
        display: "flex", justifyContent: "space-between", alignItems: "center",
        gap: 16, flexWrap: "wrap", marginBottom: 18,
      }}>
        <div>
          <div className="eyebrow">LIVE INSIGHTS</div>
          <h2 style={{ margin: "5px 0 6px", fontSize: 25 }}>Leadership analytics</h2>
          <p style={{ margin: 0, color: "#86868b", fontSize: 14 }}>
            {community ? `Insights for ${community.name}` : "Across your workspace communities"}
          </p>
        </div>
        <button type="button" style={button}
          onClick={() => setRefreshKey((value) => value + 1)}
          disabled={loading}>
          {loading ? "Updating…" : "↻ Refresh data"}
        </button>
      </div>

      {error && <div role="alert" style={{ ...panel, color: "#b42318", marginBottom: 16 }}>
        Could not load analytics: {error}
      </div>}
      {loading && !data && <div style={panel} role="status">Loading leadership insights…</div>}
      {data && <>
        <div style={grid}>
          {[
            ["Total members", data.memberCount, "Registered members"],
            ["Total groups", data.groupCount, "Created groups"],
            ["Active leaders", data.activeLeaderCount, "Unique appointed members"],
            ["Groups without a leader", data.openGroupLeadership, "No active Group Leader appointment"],
          ].map(([label, value, note]) => (
            <div key={label} style={panel}>
              <div style={{ fontSize: 13, color: "#636366", fontWeight: 600 }}>{label}</div>
              <div style={{ fontSize: 37, fontWeight: 750, letterSpacing: -1, margin: "10px 0 5px" }}>
                {value}
              </div>
              <div style={{ fontSize: 12, color: "#86868b" }}>{note}</div>
            </div>
          ))}
        </div>
        <div style={{
          display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          gap: 18, marginBottom: 18,
        }}>
          <div style={panel}>
            <h3 style={{ margin: "0 0 16px" }}>Leadership distribution</h3>
            {data.byRole.length === 0
              ? <p style={{ color: "#86868b" }}>No active appointments yet.</p>
              : data.byRole.map(([name, count]) => (
                <div key={name} style={{ marginBottom: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 7 }}>
                    <span>{name}</span><strong>{count}</strong>
                  </div>
                  <div style={{ height: 8, borderRadius: 10, background: "#edf1f7", overflow: "hidden" }}>
                    <div style={{
                      height: "100%", borderRadius: 10, background: "#007aff",
                      width: `${Math.round(count / data.byRole[0][1] * 100)}%`,
                    }} />
                  </div>
                </div>
              ))}
          </div>
          <div style={panel}>
            <h3 style={{ margin: "0 0 16px" }}>Recent appointments</h3>
            {data.recent.length === 0
              ? <p style={{ color: "#86868b" }}>No leadership appointments recorded.</p>
              : data.recent.map((a) => (
                <div key={a.id} style={{
                  padding: "11px 0", borderBottom: "1px solid #f2f2f7",
                  display: "flex", justifyContent: "space-between", gap: 12,
                }}>
                  <div>
                    <strong style={{ fontSize: 13 }}>{a.memberName}</strong>
                    <div style={{ fontSize: 12, color: "#86868b", marginTop: 4 }}>
                      {a.roleName}{a.groupName ? ` · ${a.groupName}` : ""}
                    </div>
                  </div>
                  <span style={{
                    fontSize: 11, alignSelf: "flex-start", padding: "5px 8px",
                    borderRadius: 20, background: a.status === "active" ? "#e8f8ee" : "#f2f2f7",
                    color: a.status === "active" ? "#167443" : "#636366",
                  }}>{a.status}</span>
                </div>
              ))}
          </div>
        </div>
        <div style={panel}>
          <h3 style={{ margin: "0 0 16px" }}>Group overview</h3>
          {data.groupOverview.length === 0
            ? <p style={{ color: "#86868b" }}>No groups created yet.</p>
            : <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 13 }}>
                <thead><tr style={{ color: "#86868b" }}>
                  <th style={{ padding: "10px 8px" }}>Group</th>
                  {!community && <th style={{ padding: "10px 8px" }}>Community</th>}
                  <th style={{ padding: "10px 8px" }}>Members</th>
                  <th style={{ padding: "10px 8px" }}>Group leaders</th>
                </tr></thead>
                <tbody>{data.groupOverview.map((g) => (
                  <tr key={g.id} style={{ borderTop: "1px solid #f2f2f7" }}>
                    <td style={{ padding: "12px 8px", fontWeight: 600 }}>{g.name}</td>
                    {!community && <td style={{ padding: "12px 8px" }}>
                      {data.communityMap.get(g.community_id) || "—"}
                    </td>}
                    <td style={{ padding: "12px 8px" }}>{g.members}</td>
                    <td style={{ padding: "12px 8px" }}>{g.leaders}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>}
        </div>
        <p style={{ fontSize: 12, color: "#86868b", marginTop: 12 }}>
          “Groups without a leader” counts groups with no active Group Leader appointment;
          it is not a count of all vacant organizational positions.
        </p>
      </>}
    </section>
  );
}


/* =========================================
   PHASE 14 — SECURE ACTIVITY TIMELINE
   Audit visibility is enforced by Supabase RLS.
========================================= */

const activityTitles = {
  members: "Member", groups: "Group", group_members: "Group membership",
  leadership_roles: "Leadership role", leadership_appointments: "Leadership appointment",
};

function activityHeading(item) {
  const subject = activityTitles[item.entity_type] || "Record";
  const actions = {
    created: "created", updated: "updated", deleted: "deleted",
    appointment_completed: "completed", appointment_activated: "activated",
    appointment_status_changed: "status changed",
    group_leader_assigned: "leader assigned", group_leader_removed: "leader removed",
  };
  return `${subject} ${actions[item.action] || String(item.action || "changed").replaceAll("_", " ")}`;
}

function ActivityTimeline({ workspace, community = null, compact = false, onViewAll }) {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { canManageRecords } = useAccess();
  const isOwner = canManageRecords || Boolean(community);
  const [searchTerm, setSearchTerm] = useState("");
  const [actionFilter, setActionFilter] = useState("all");
  const [communityFilter, setCommunityFilter] = useState("all");
  const [communityOptions, setCommunityOptions] = useState([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const pageSize = compact ? 5 : 50;

  useEffect(() => {
    const refresh = () => setRefreshKey((key) => key + 1);
    ["empleader-members-changed", "empleader-groups-changed", "empleader-leadership-changed", "empleader-access-changed", "empleader-messages-changed"]
      .forEach((eventName) => window.addEventListener(eventName, refresh));
    return () => ["empleader-members-changed", "empleader-groups-changed", "empleader-leadership-changed", "empleader-access-changed", "empleader-messages-changed"]
      .forEach((eventName) => window.removeEventListener(eventName, refresh));
  }, []);


  useEffect(() => {
    let cancelled = false;
    async function fetchActivity() {
      setLoading(true);
      setError("");
      try {
        if (!canManageRecords && !community) { setEntries([]); setHasMore(false); return; }
        let query = supabase.from("activity_logs")
          .select("id, workspace_id, community_id, actor_id, entity_type, entity_id, action, created_at")
          .eq("workspace_id", workspace.id)
          .order("created_at", { ascending: false })
          .range(page * pageSize, (page + 1) * pageSize - 1);
        if (community?.id) query = query.eq("community_id", community.id);
        const [activityResult, communitiesResult, featureActivityResult] = await Promise.all([
          query,
          community ? Promise.resolve({ data: [], error: null }) : supabase.from("communities")
            .select("id, name").eq("workspace_id", workspace.id),
          page === 0 && canManageRecords ? supabase.rpc("em_feature_activity", { p_workspace: workspace.id, p_community: community?.id || null }) : Promise.resolve({ data: [], error: null }),
        ]);
        if (activityResult.error) throw activityResult.error;
        if (communitiesResult.error) throw communitiesResult.error;
        if (cancelled) return;
        const originalBatch = activityResult.data || [];
        const combinedBatch = [...originalBatch, ...(featureActivityResult.data || [])].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        const batch = compact ? combinedBatch.slice(0, pageSize) : combinedBatch;
        if (featureActivityResult.error && !["PGRST202", "42883"].includes(featureActivityResult.error.code)) setError("New member-access activity could not be loaded. Existing activity is shown below.");
        setEntries((prev) => page === 0 ? batch : [
          ...prev, ...batch.filter((item) => !prev.some((old) => old.id === item.id)),
        ]);
        setHasMore(originalBatch.length === pageSize);
        setCommunityOptions(communitiesResult.data || []);
      } catch (err) {
        if (!cancelled) setError(err?.message || "Unable to load activity.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchActivity();
    return () => { cancelled = true; };
  }, [workspace.id, community, compact, canManageRecords, page, pageSize, refreshKey]);

  const communityNames = new Map(communityOptions.map((item) => [item.id, item.name]));
  const visible = entries.filter((item) => {
    if (actionFilter !== "all" && item.action !== actionFilter) return false;
    if (!community && communityFilter !== "all" && item.community_id !== communityFilter) return false;
    const text = [activityHeading(item), item.action, item.entity_type,
      communityNames.get(item.community_id) || "", item.actor_id || ""].join(" ").toLowerCase();
    return text.includes(searchTerm.trim().toLowerCase());
  });
  const card = { border: "1px solid #e5e5ea", borderRadius: 18, background: "#fff", padding: compact ? 18 : 24 };
  const control = { padding: "10px 12px", borderRadius: 10, border: "1px solid #dedee3", background: "white", color: "#24242a", font: "inherit", fontSize: 13, minWidth: 0 };
  const button = { ...control, cursor: "pointer", fontWeight: 600 };

  return (
    <section style={card} aria-label={community ? "Community activity" : "Workspace activity"}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
        <div>
          <h2 style={{ margin: "0 0 5px", fontSize: compact ? 18 : 23 }}>
            {community ? "Community activity" : compact ? "Recent activity" : "Activity timeline"}
          </h2>
          <p style={{ margin: 0, fontSize: 13, color: "#77777e" }}>
            {community ? `Recorded changes in ${community.name}` : "Recorded changes across your workspace"}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {compact && onViewAll && <button type="button" style={button} onClick={onViewAll}>View all</button>}
          <button type="button" style={button} disabled={loading} onClick={() => { setPage(0); setRefreshKey((key) => key + 1); }}>
            {loading ? "Loading…" : "↻ Refresh"}
          </button>
        </div>
      </div>
      {error && <p role="alert" style={{ color: "#b42318", fontSize: 13 }}>Unable to load activity: {error}</p>}
      {!error && !loading && !isOwner && <p style={{ color: "#77777e", fontSize: 14 }}>
        Audit history is available to authorized workspace owners and administrators.
      </p>}
      {isOwner && !compact && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10, marginBottom: 18 }}>
          <input type="search" aria-label="Search activity" placeholder="Search activity…" value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)} style={control} />
          <select aria-label="Filter by action" value={actionFilter} onChange={(event) => setActionFilter(event.target.value)} style={control}>
            <option value="all">All actions</option>
            {[...new Set(entries.map((item) => item.action))].sort().map((action) => (
              <option key={action} value={action}>{action.replaceAll("_", " ")}</option>
            ))}
          </select>
          {!community && <select aria-label="Filter by community" value={communityFilter}
            onChange={(event) => setCommunityFilter(event.target.value)} style={control}>
            <option value="all">All communities</option>
            {communityOptions.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select>}
        </div>
      )}
      {loading && entries.length === 0 && <p role="status" style={{ color: "#77777e" }}>Loading activity records…</p>}
      {isOwner && !loading && visible.length === 0 && <p style={{ color: "#77777e", fontSize: 14 }}>
        {entries.length ? "No activity matches these filters in the loaded records." : "No activity recorded yet."}
      </p>}
      {isOwner && visible.map((item) => (
        <div key={item.id} style={{ display: "flex", gap: 12, padding: "15px 0", borderTop: "1px solid #f0f0f3" }}>
          <div aria-hidden="true" style={{ width: 35, height: 35, borderRadius: 11, background: "#eef5ff", color: "#1769c2", display: "grid", placeItems: "center", flexShrink: 0 }}>
            <Icon name="activity" size={17} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <strong style={{ fontSize: 14 }}>{activityHeading(item)}</strong>
            <div style={{ fontSize: 12, color: "#77777e", marginTop: 5, lineHeight: 1.6 }}>
              {community ? community.name : communityNames.get(item.community_id) || "Workspace"}
              {" · "}{item.actor_id ? `User ${item.actor_id.slice(0, 8)}…` : "System / unidentified actor"}
            </div>
            <time dateTime={item.created_at} style={{ display: "block", fontSize: 12, color: "#77777e", marginTop: 4 }}>
              {new Date(item.created_at).toLocaleString()}
            </time>
          </div>
        </div>
      ))}
      {isOwner && hasMore && !compact && <button type="button" style={{ ...button, width: "100%", marginTop: 14 }}
        disabled={loading} onClick={() => setPage((value) => value + 1)}>
        {loading ? "Loading…" : "Load more activity"}
      </button>}
      {isOwner && !compact && <p style={{ color: "#8a8a91", fontSize: 12, margin: "15px 0 0" }}>
        Search and filters apply to loaded records. Load more to include older activity.
      </p>}
    </section>
  );
}

/* =========================================
   PHASE 15 — WORKSPACE ACCESS MANAGEMENT
   Supabase RPC enforces owner-only role changes.
========================================= */
function AccessManagement({ workspace, user }) {
  const isOwner = workspace.created_by === user.id;
  const [admins, setAdmins] = useState([]);
  const [targetId, setTargetId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function refresh() {
    if (!isOwner) { setAdmins([]); setLoading(false); return; }
    setLoading(true);
    const { data, error: fetchError } = await readAll(supabase.from("workspace_members")
      .select("id, user_id, role, created_at")
      .eq("workspace_id", workspace.id).eq("role", "admin")
      .order("created_at", { ascending: false }));
    if (fetchError) setError(fetchError.message);
    else { setAdmins(data || []); setError(""); }
    setLoading(false);
  }

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!isOwner) { setAdmins([]); setLoading(false); return; }
      setLoading(true);
      const { data, error: fetchError } = await readAll(supabase.from("workspace_members")
        .select("id, user_id, role, created_at")
        .eq("workspace_id", workspace.id).eq("role", "admin")
        .order("created_at", { ascending: false }));
      if (cancelled) return;
      if (fetchError) setError(fetchError.message);
      else { setAdmins(data || []); setError(""); }
      setLoading(false);
    }
    load();
    return () => { cancelled = true; };
  }, [workspace.id, isOwner]);

  async function changeAdmin(userId, makeAdmin) {
    if (!isOwner || saving) return;
    setSaving(true); setError(""); setNotice("");
    const { error: rpcError } = await supabase.rpc("em_set_workspace_admin", {
      p_workspace_id: workspace.id,
      p_user_id: userId,
      p_make_admin: makeAdmin,
    });
    if (rpcError) setError(rpcError.message);
    else {
      setNotice(makeAdmin ? "Administrator appointed successfully." : "Administrator access removed.");
      setTargetId("");
      await refresh();
    }
    setSaving(false);
  }

  async function appoint(event) {
    event.preventDefault();
    const id = targetId.trim().toLowerCase();
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuid.test(id)) { setError("Enter a valid registered user's Supabase Auth UUID."); return; }
    if (id === user.id) { setError("The workspace owner cannot be reassigned."); return; }
    await changeAdmin(id, true);
  }

  const panel = { background: "#fff", border: "1px solid #e5e5ea", borderRadius: 20, padding: 24, marginBottom: 20 };
  return (
    <section className="page-section">
      <div className="page-heading"><div>
        <div className="eyebrow">WORKSPACE SECURITY</div>
        <h1>Access Management</h1>
        <p>Control administrative access to {workspace.name}.</p>
      </div></div>
      <div style={panel}>
        <h2 style={{ marginTop: 0 }}>Workspace owner</h2>
        <p>{isOwner ? user.email : "Only the workspace creator can assign administrators."}</p>
        <span style={{ fontSize: 12, fontWeight: 700, color: "#167443" }}>OWNER</span>
      </div>
      {!isOwner ? <div style={panel}><h2>Restricted access</h2><p>Administrator assignments are managed by the workspace owner.</p></div> : <>
        <div style={panel}>
          <h2 style={{ marginTop: 0 }}>Appoint administrator</h2>
          <p style={{ color: "#77777e", fontSize: 14 }}>Enter the Supabase Auth User ID (UUID) of an existing registered account. This is not a community member ID.</p>
          <form onSubmit={appoint}>
            <label htmlFor="em-admin-uuid" style={{ display: "block", fontWeight: 600, marginBottom: 8 }}>Registered user UUID</label>
            <input id="em-admin-uuid" value={targetId} onChange={(e) => setTargetId(e.target.value)} required
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              style={{ width: "100%", boxSizing: "border-box", padding: 13, border: "1px solid #dedee3", borderRadius: 12, marginBottom: 14 }} />
            <button className="primary-button" type="submit" disabled={saving}>{saving ? "Saving…" : "Appoint administrator"}</button>
          </form>
        </div>
        <div style={panel}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
            <h2>Administrators ({admins.length})</h2>
            <button type="button" onClick={refresh} disabled={loading || saving}>Refresh</button>
          </div>
          {loading && <p role="status">Loading administrators…</p>}
          {!loading && !admins.length && <p>No administrators appointed yet.</p>}
          {admins.map((admin) => <div key={admin.id} style={{ display: "flex", gap: 16, justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", padding: "16px 0", borderTop: "1px solid #eee" }}>
            <div style={{ minWidth: 0 }}><strong>Administrator</strong><div style={{ fontSize: 12, color: "#77777e", overflowWrap: "anywhere" }}>{admin.user_id}</div></div>
            <button type="button" disabled={saving} onClick={() => {
              if (window.confirm("Remove this user's administrator privileges?")) changeAdmin(admin.user_id, false);
            }} style={{ border: "1px solid #ffd5d5", background: "#fff1f1", color: "#b42318", borderRadius: 10, padding: "10px 14px", cursor: "pointer" }}>Remove access</button>
          </div>)}
        </div>
      </>}
      {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}
      {notice && <p role="status" style={{ color: "#167443" }}>{notice}</p>}
    </section>
  );
}

/* =========================================
   PHASE 16 — COMMUNITY ACCESS ASSIGNMENTS
   Uses the signed-in client and existing RLS.
   Assignment records do not enable Stage 3 data permissions.
========================================= */

function CommunityAccessManagement({ workspace, community, user }) {
  const isOwner = Boolean(user?.id && workspace.created_by === user.id);
  const [assignments, setAssignments] = useState([]);
  const [targetId, setTargetId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const active = useRef(false);
  const busy = useRef(false);

  function scoped(query) {
    return query.eq("workspace_id", workspace.id).eq("community_id", community.id);
  }

  function explainError(err) {
    if (err.code === "23505") return "This user is already assigned to this community.";
    if (err.code === "23503") return "The user or community no longer exists. Enter an existing registered account's Supabase Auth User ID.";
    return err.message || "Unable to update community access. Please try again.";
  }

  async function loadAssignments() {
    const { data, error: fetchError } = await readAll(scoped(supabase
      .from("community_access").select("id, user_id, role, created_at"))
      .order("created_at", { ascending: false }));
    if (fetchError) throw fetchError;
    if (active.current) setAssignments(data || []);
  }

  useEffect(() => {
    active.current = true;
    busy.current = true;
    async function load() {
      try {
        await loadAssignments();
      } catch (err) {
        if (active.current) setError(explainError(err));
      } finally {
        busy.current = false;
        if (active.current) setLoading(false);
      }
    }
    load();
    return () => { active.current = false; };
    // The parent keys this component by workspace, community and signed-in user.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function refresh() {
    if (busy.current) return;
    busy.current = true;
    setLoading(true); setError(""); setNotice("");
    try {
      await loadAssignments();
    } catch (err) {
      if (active.current) setError(explainError(err));
    } finally {
      busy.current = false;
      if (active.current) setLoading(false);
    }
  }

  async function changeAssignment(userId, assignmentId = null) {
    if (!isOwner || busy.current) return;
    busy.current = true;
    setSaving(true); setError(""); setNotice("");
    try {
      if (assignmentId) {
        const { data, error: deleteError } = await scoped(supabase
          .from("community_access").delete()).eq("id", assignmentId)
          .eq("user_id", userId).eq("role", "leader").select("id");
        if (deleteError) throw deleteError;
        if (!data?.length) throw new Error("No assignment was removed. It may have changed or your access may have been revoked. Refresh and try again.");
      } else {
        const { error: insertError } = await supabase.from("community_access")
          .insert({ workspace_id: workspace.id, community_id: community.id, user_id: userId, role: "leader" })
          .select("id").single();
        if (insertError) throw insertError;
      }
      if (!active.current) return;
      setTargetId("");
      setNotice(assignmentId ? "Community leader assignment revoked." : "Community leader assigned successfully.");
      try {
        await loadAssignments();
      } catch (err) {
        if (active.current) setError(`The change was saved, but the list could not refresh: ${explainError(err)} Use Refresh before making another change.`);
      }
    } catch (err) {
      if (active.current) setError(explainError(err));
    } finally {
      busy.current = false;
      if (active.current) setSaving(false);
    }
  }

  function assign(event) {
    event.preventDefault();
    if (!isOwner || busy.current) return;
    const id = targetId.trim().toLowerCase();
    setError(""); setNotice("");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      setError("Enter a valid registered user's Supabase Auth UUID, not a member ID or email address.");
      return;
    }
    if (assignments.some((assignment) => assignment.user_id.toLowerCase() === id)) {
      setError("This user is already assigned to this community.");
      return;
    }
    changeAssignment(id);
  }

  return (
    <section aria-label="Community Access Management" aria-busy={loading || saving}>
      <h2>Community Access Management</h2>
      <p>Assign registered accounts as community leaders for {community.name}. These assignments are separate from leadership appointments. Assigned leaders can read community records and manage member invitations; record changes require a workspace administrator.</p>
      {!isOwner && <p style={{ marginTop: 14 }}>View only. The workspace owner manages community leader assignments.</p>}
      {isOwner && <form onSubmit={assign} style={{ marginTop: 20 }}>
        <label htmlFor="em-community-user-uuid" style={{ display: "block", fontWeight: 600, marginBottom: 8 }}>Registered user's Supabase Auth UUID</label>
        <input id="em-community-user-uuid" value={targetId} onChange={(event) => setTargetId(event.target.value)}
          placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" required disabled={loading || saving}
          autoCapitalize="none" spellCheck={false} autoComplete="off"
          style={{ width: "100%", boxSizing: "border-box", padding: 13, border: "1px solid #dedee3", borderRadius: 12, marginBottom: 12 }} />
        <button type="submit" className="primary-button" disabled={loading || saving || !targetId.trim()}>{saving ? "Saving…" : "Assign community leader"}</button>
      </form>}
      {error && <div role="alert" style={{ color: "#b42318", marginTop: 16 }}>{error}</div>}
      {notice && <div role="status" style={{ color: "#167443", marginTop: 16 }}>{notice}</div>}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginTop: 24 }}>
        <h3>Assigned leaders ({assignments.length})</h3>
        <button type="button" onClick={refresh} disabled={loading || saving}>Refresh</button>
      </div>
      {loading && <div role="status">Loading community assignments…</div>}
      {!loading && !error && assignments.length === 0 && <p>No community leaders assigned yet.</p>}
      {!loading && assignments.map((assignment) => <div key={assignment.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 16, borderTop: "1px solid #eee", padding: "16px 0" }}>
        <div style={{ minWidth: 0 }}>
          <strong>Community leader</strong>
          <div style={{ overflowWrap: "anywhere", fontSize: 13, marginTop: 4 }}>{assignment.user_id}</div>
          <div style={{ fontSize: 12, color: "#77777e", marginTop: 4 }}>Assigned {new Date(assignment.created_at).toLocaleString()}</div>
        </div>
        {isOwner && <button type="button" disabled={saving} onClick={() => {
          if (window.confirm(`Revoke the community leader assignment for ${assignment.user_id} in ${community.name}?`)) changeAssignment(assignment.user_id, assignment.id);
        }} style={{ border: "1px solid #ffd5d5", background: "#fff1f1", color: "#b42318", borderRadius: 10, padding: "10px 14px", cursor: "pointer" }}>Revoke assignment</button>}
      </div>)}
    </section>
  );
}

/* =========================================
   MAIN APPLICATION
========================================= */

  /* NAVIGATION BUTTON */

function NavButton({ item, mobile = false, activePage, navigate }) {
    const isActive =
      activePage === item.id ||
      (item.id === "communities" &&
        ["community-details", "members"].includes(activePage));

    return (
      <button
        type="button"
        aria-current={isActive ? "page" : undefined}
        className={[
          "nav-item",
          isActive ? "active" : "",
          mobile ? "mobile-nav-item" : "",
        ].join(" ")}
        onClick={() => navigate(item.id)}
      >
        <Icon
          name={item.icon}
          size={mobile ? 21 : 19}
        />

        <span>{item.label}</span>
      </button>
    );
  }

  /* COMMUNITY AVATAR */

function CommunityAvatar({
    community,
    large = false,
  }) {
    return (
      <div
        className={`community-avatar ${
          large ? "large" : ""
        }`}
        style={{
          background: "#e8f1ff",
          color: "#2874d0",
        }}
      >
        {getInitials(community.name)}
      </div>
    );
  }


function Dashboard({ user, workspace, onSwitchWorkspace, onSignOut, signingOut }) {
  const access = useAccess();
  const [activePage, setActivePage] = useState("home");

  const [sidebarCollapsed, setSidebarCollapsed] =
    useState(false);

  const [search, setSearch] = useState("");

  const [communityRows, setCommunities] = useState([]);
  const communities = useMemo(() => communityRows.filter(c => access.canManageCommunity(c.id)), [communityRows, access]);
  const updateCommunityCount = useCallback((members, communityId) => {
    setCommunities(previous => previous.map(c => c.id === communityId ? { ...c, members: members.length } : c));
  }, []);
  const [communitiesLoading, setCommunitiesLoading] = useState(true);
  const [communitiesError, setCommunitiesError] = useState("");
  const [creatingCommunity, setCreatingCommunity] = useState(false);

  const [selectedCommunityId, setSelectedCommunityId] =
    useState(null);

  const [showCommunityModal, setShowCommunityModal] =
    useState(false);

  const [communityName, setCommunityName] =
    useState("");

  const [
    communityDescription,
    setCommunityDescription,
  ] = useState("");

  /* LOAD COMMUNITIES FOR THE SELECTED WORKSPACE */
  useEffect(() => {
    let active = true;
    async function fetchCommunities() {
      setCommunities([]);
      setCommunitiesLoading(true);
      setCommunitiesError("");
      const { data, error } = await readAll(supabase
        .from("communities")
        .select("id, name, description, created_at")
        .eq("workspace_id", workspace.id)
        .order("created_at", { ascending: false }));
      if (!active) return;
      if (error) {
        setCommunitiesError(error.message);
      } else {
        const { data: memberRows, error: membersError } = await readAll(supabase
          .from("members")
          .select("community_id")
          .eq("workspace_id", workspace.id));

        if (!active) return;

        if (membersError) {
          setCommunitiesError(
            `Unable to load member counts: ${membersError.message}`
          );
        }

        const counts = {};

        for (const member of memberRows || []) {
          counts[member.community_id] =
            (counts[member.community_id] || 0) + 1;
        }

        setCommunities(
          (data || []).map((row) => ({
            ...row,
            members: counts[row.id] || 0,
          }))
        );
      }

      setCommunitiesLoading(false);
    }
    fetchCommunities();
    return () => { active = false; };
  }, [workspace.id]);

  const allNavigation = [
    ...primaryNavigation,
    ...secondaryNavigation,
    { id: "members", label: "Members", icon: "members" },
  ];

  const currentPage = allNavigation.find(
    (item) => item.id === activePage
  );

  const selectedCommunity = communities.find(
    (community) =>
      String(community.id) === String(selectedCommunityId)
  );

  /* NAVIGATION */

  function navigate(page) {
    setActivePage(page);

    if (page !== "community-details") {
      setSelectedCommunityId(null);
    }

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  function openCommunityDetails(community) {
    setSelectedCommunityId(community.id);
    setActivePage("community-details");

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  /* COMMUNITY CREATION */

  function openCommunityModal() {
    if (!access.canManageRecords) return;
    setCommunityName("");
    setCommunityDescription("");
    setShowCommunityModal(true);
  }

  function closeCommunityModal() {
    setShowCommunityModal(false);
  }

  async function createCommunity(event) {
    event.preventDefault();
    if (!access.canManageRecords) return;
    const name = communityName.trim();
    if (!name || creatingCommunity) return;
    setCreatingCommunity(true);
    setCommunitiesError("");
    const { data, error } = await supabase
      .from("communities")
      .insert({
        workspace_id: workspace.id,
        owner_id: user.id,
        name,
        description: communityDescription.trim(),
      })
      .select("id, name, description, created_at")
      .single();
    setCreatingCommunity(false);
    if (error) {
      setCommunitiesError(error.message);
      return;
    }
    setCommunities((previous) => [{ ...data, members: 0 }, ...previous]);
    closeCommunityModal();
    navigate("communities");
  }

  /* =========================================
     APPLICATION INTERFACE
  ========================================= */

  return (
    <div className="app-shell">
      <style>{modalStyles}</style>

      {/* DESKTOP SIDEBAR */}

      <aside
        className={`sidebar ${
          sidebarCollapsed ? "sidebar-collapsed" : ""
        }`}
      >
        <div className="sidebar-top">
          <button
            type="button"
            className="brand"
            onClick={() => navigate("home")}
            aria-label="EMPLEADER Home"
          >
            <span className="brand-symbol">E</span>

            {!sidebarCollapsed && (
              <span className="brand-name">
                EMPLEADER
              </span>
            )}
          </button>

          <button
            type="button"
            className="sidebar-toggle icon-button"
            onClick={() =>
              setSidebarCollapsed(!sidebarCollapsed)
            }
            aria-label={
              sidebarCollapsed
                ? "Expand sidebar"
                : "Collapse sidebar"
            }
          >
            <Icon name="menu" size={19} />
          </button>
        </div>

        <div className="sidebar-content">
          {!sidebarCollapsed && (
            <div className="nav-section-label">
              WORKSPACE
            </div>
          )}

          <nav className="sidebar-nav">
            {primaryNavigation.filter(item => item.id !== "messages" || access.canCompose).map((item) => (
              <NavButton activePage={activePage} navigate={navigate}
                key={item.id}
                item={item}
              />
            ))}
          </nav>

          {!sidebarCollapsed && (
            <div className="nav-section-label secondary-label">
              MANAGEMENT
            </div>
          )}

          <nav className="sidebar-nav">
            {secondaryNavigation.map((item) => (
              <NavButton activePage={activePage} navigate={navigate}
                key={item.id}
                item={item}
              />
            ))}
          </nav>
        </div>

        <div className="sidebar-footer">
          <div className="profile-avatar">L</div>

          {!sidebarCollapsed && (
            <div className="profile-details">
              <strong title={user?.email || ""}>{user?.email || "Signed in"}</strong>
              <span>{access.role}</span>
              <button type="button" onClick={onSignOut} disabled={signingOut} style={{marginTop: 8, border: 0, background: "transparent", color: "#007aff", cursor: "pointer", padding: 0, textAlign: "left"}}>
                {signingOut ? "Signing out…" : "Sign out"}
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* MAIN APPLICATION */}

      <div className="main-layout">
        <header className="topbar">
          <div className="topbar-left">
            <span className="mobile-brand">
              EMPLEADER
            </span>

            <span className="desktop-breadcrumb">
              Workspace

              <Icon name="chevron" size={14} />

              {activePage === "community-details"
                ? selectedCommunity?.name ||
                  "Community"
                : currentPage?.label || "More"}
            </span>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="icon-button"
              aria-label="View recent activity"
              onClick={() => navigate("activity")}
              title="View recent activity"
            >
              <Icon name="bell" size={20} />
            </button>

            <button type="button" onClick={onSwitchWorkspace} title="Switch workspace" style={{border: "1px solid #e5e5ea", borderRadius: 12, background: "white", padding: "9px 12px", cursor: "pointer", color: "#1d1d1f", maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap"}}>⇄ {workspace.name}</button>
            <button type="button" onClick={onSignOut} disabled={signingOut} title="Sign out" aria-label="Sign out" style={{border: "1px solid #e5e5ea", borderRadius: 12, background: "white", padding: "9px 12px", cursor: "pointer", color: "#1d1d1f"}}>
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
            <div className="topbar-avatar">{getInitials(user?.email || "U").slice(0, 1)}</div>
          </div>
        </header>

        <main className="main-content">
          {!access.canManageRecords && <p className="message-availability">Community leader access: browse records and manage member invitations in your assigned communities. Record changes and new messages require a workspace administrator.</p>}
          {communitiesError && (
            <div role="alert" style={{padding: 16, marginBottom: 16, background: "#fff1f1", color: "#b42318", borderRadius: 12}}>
              Community database error: {communitiesError}
            </div>
          )}
          {communitiesLoading && <p role="status">Loading communities…</p>}

          {/* =====================================
              HOME
          ===================================== */}

          {activePage === "home" && (
            <>
              <DashboardOverview canManage={access.canManageRecords} workspace={workspace} communities={communities} communitiesLoading={communitiesLoading} communitiesError={communitiesError} navigate={navigate} onCreate={openCommunityModal} />

              <section className="content-grid">
                <div className="content-card">
                  <div className="card-heading">
                    <div>
                      <h2>Your communities</h2>

                      <p>
                        Manage the spaces you lead.
                      </p>
                    </div>

                    <button
                      type="button"
                      className="text-button"
                      onClick={() =>
                        navigate("communities")
                      }
                    >
                      View all

                      <Icon
                        name="arrow"
                        size={16}
                      />
                    </button>
                  </div>

                  {!communitiesLoading && !communities.length && <p>No communities yet. Create a community to get started.</p>}
                  {communities.map((community) => (
                    <button
                      type="button"
                      className="community-row"
                      key={community.id}
                      onClick={() =>
                        openCommunityDetails(community)
                      }
                    >
                      <CommunityAvatar
                        community={community}
                      />

                      <div className="community-info">
                        <strong>
                          {community.name}
                        </strong>

                        <span>
                          {community.members || 0} members
                        </span>
                      </div>

                      <Icon
                        name="chevron"
                        size={18}
                      />
                    </button>
                  ))}
                </div>

                <div className="content-card activity-card">
                  <ActivityTimeline key={workspace.id} workspace={workspace} compact onViewAll={() => navigate("activity")} />
                </div>
              </section>
            </>
          )}

          {/* =====================================
              COMMUNITIES
          ===================================== */}

          {activePage === "communities" && (
            <section className="page-section">
              <div className="page-heading">
                <div>
                  <div className="eyebrow">
                    MANAGEMENT
                  </div>

                  <h1>Communities</h1>

                  <p>
                    Organise and manage every community
                    you lead.
                  </p>
                </div>

                <button
                  type="button"
                  className="primary-button"
                  disabled={!access.canManageRecords} onClick={openCommunityModal}
                >
                  <Icon name="plus" size={18} />

                  New community
                </button>
              </div>

              <div className="search-field">
                <Icon
                  name="search"
                  size={19}
                />

                <input
                  type="search"
                  placeholder="Search communities..."
                  value={search}
                  onChange={(event) =>
                    setSearch(event.target.value)
                  }
                />
              </div>

              <div className="community-list">
                {communities
                  .filter((community) =>
                    community.name
                      .toLowerCase()
                      .includes(
                        search.toLowerCase()
                      )
                  )
                  .map((community) => (
                    <div
                      className="community-list-card"
                      key={community.id}
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        openCommunityDetails(community)
                      }
                      onKeyDown={(event) => {
                        if (
                          event.key === "Enter" ||
                          event.key === " "
                        ) {
                          event.preventDefault();
                          openCommunityDetails(
                            community
                          );
                        }
                      }}
                      style={{
                        cursor: "pointer",
                      }}
                    >
                      <CommunityAvatar
                        community={community}
                        large
                      />

                      <div className="community-list-info">
                        <h3>
                          {community.name}
                        </h3>

                        <p>
                          {community.description}
                        </p>

                        <span className="member-count">
                          <Icon
                            name="users"
                            size={15}
                          />

                          {community.members || 0} members
                        </span>
                      </div>

                      <Icon
                        name="chevron"
                        size={20}
                      />
                    </div>
                  ))}
              </div>
            </section>
          )}

          {/* =====================================
              COMMUNITY DETAILS — NEW FEATURE
          ===================================== */}

          {activePage === "community-details" && !communitiesLoading && !selectedCommunity && <section className="directory-panel"><h1>Community unavailable</h1><p>This community may have been removed or your access may have changed.</p><button className="primary-button" onClick={() => navigate('communities')}>Back to communities</button></section>}

          {activePage === "community-details" &&
            selectedCommunity && access.canManageCommunity(selectedCommunity.id) && (
              <section className="page-section">

                <button
                  type="button"
                  className="empleader-detail-back"
                  onClick={() =>
                    navigate("communities")
                  }
                >
                  <Icon name="back" size={18} />

                  All communities
                </button>

                <div className="empleader-detail-header">
                  <CommunityAvatar
                    community={selectedCommunity}
                    large
                  />

                  <div>
                    <div className="eyebrow">
                      COMMUNITY WORKSPACE
                    </div>

                    <h1>
                      {selectedCommunity.name}
                    </h1>

                    <p>
                      {selectedCommunity.description ||
                        "Your leadership community"}
                    </p>
                  </div>
                </div>

                <LeadershipAnalytics workspace={workspace} community={selectedCommunity} />

                <div className="empleader-detail-card" style={{ marginTop: 24 }}>
                  <CommunityAccessManagement
                    key={`${workspace.id}-${selectedCommunity.id}-${user.id}`}
                    workspace={workspace}
                    community={selectedCommunity}
                    user={user}
                  />
                </div>

                <div className="empleader-detail-card" style={{ marginTop: 24 }}>
                  <CommunityAccessSettings key={selectedCommunity.id} workspace={workspace} community={selectedCommunity} />
                </div>

                {/* COMMUNITY MANAGEMENT */}

                <div className="empleader-detail-grid">

                  <div className="empleader-detail-card">
                    <MemberManager
                      key={`${workspace.id}-${selectedCommunity.id}`}
                      community={selectedCommunity}
                      workspace={workspace}
                      onMembersChanged={updateCommunityCount}
                    />
                  </div>

                  <div className="empleader-detail-card">
                    <GroupManager community={selectedCommunity} workspace={workspace} />
                  </div>

                  {/* LEADERSHIP MANAGEMENT */}
                  <div className="empleader-detail-card empleader-detail-full">
                    <LeadershipManager community={selectedCommunity} workspace={workspace} />
                  </div>

                  <div className="empleader-detail-card empleader-detail-full">
                    <ActivityTimeline key={selectedCommunity.id} workspace={workspace} community={selectedCommunity} compact />
                  </div>

                </div>
              </section>
            )}

          {/* =====================================
              MEMBERS
          ===================================== */}

          {activePage === "members" && <MemberDirectory key={workspace.id} canManage={access.canManageRecords} workspace={workspace} communities={communities} onOpenCommunity={openCommunityDetails} />}

          {activePage === "messages" && (
            <Messages key={workspace.id} workspace={workspace} communities={communities} />
          )}

          {/* =====================================
              ACTIVITY
          ===================================== */}

          {activePage === "activity" && (
            <section className="page-section">
              <div className="page-heading">
                <div><div className="eyebrow">INSIGHTS</div><h1>Activities</h1>
                  <p>Review the latest changes across your leadership workspace.</p>
                </div>
              </div>
              <ActivityTimeline workspace={workspace} />
            </section>
          )}

          {/* =====================================
              MOBILE MORE PAGE
          ===================================== */}

          {activePage === "more" && (
            <section className="page-section">
              <div className="page-heading">
                <div>
                  <div className="eyebrow">
                    WORKSPACE
                  </div>

                  <h1>More</h1>

                  <p>
                    Explore additional management tools.
                  </p>
                </div>
              </div>

              <div className="more-list">
                {secondaryNavigation.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className="more-row"
                    onClick={() =>
                      navigate(item.id)
                    }
                  >
                    <Icon
                      name={item.icon}
                      size={21}
                    />

                    <span>
                      {item.label}
                    </span>

                    <Icon
                      name="chevron"
                      size={18}
                    />
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* =====================================
              COMING SOON
          ===================================== */}

          {activePage === "reports" && <LeadershipAnalytics workspace={workspace} />}

          {activePage === "settings" && (
            <AccessManagement workspace={workspace} user={user} />
          )}

          {[
            "events",
            "engagement",
            "polls",
            "contributions",
          ].includes(activePage) && (
            <section className="page-section">
              <div className="page-heading">
                <div>
                  <div className="eyebrow">
                    WORKSPACE
                  </div>

                  <h1>
                    {currentPage?.label}
                  </h1>

                  <p>
                    Manage this part of your leadership
                    workspace.
                  </p>
                </div>
              </div>

              <div className="empty-page-card">
                <div className="empty-icon">
                  <Icon
                    name={currentPage?.icon}
                    size={28}
                  />
                </div>

                <h2>Coming soon</h2>

                <p>
                  We're preparing this feature for
                  your workspace.
                </p>
              </div>
            </section>
          )}

        </main>
      </div>

      {/* =====================================
          MOBILE BOTTOM NAVIGATION
      ===================================== */}

      <nav
        className="mobile-bottom-nav"
        aria-label="Mobile navigation"
      >
        {primaryNavigation.filter(item => item.id !== "messages" || access.canCompose).map((item) => (
          <NavButton activePage={activePage} navigate={navigate}
            key={item.id}
            item={item}
            mobile
          />
        ))}

        <NavButton activePage={activePage} navigate={navigate}
          item={{
            id: "more",
            label: "More",
            icon: "more",
          }}
          mobile
        />
      </nav>

      {/* =====================================
          CREATE COMMUNITY MODAL
      ===================================== */}

      {showCommunityModal && (
        <div
          className="empleader-modal-overlay"
          onClick={closeCommunityModal}
        >
          <div
            className="empleader-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="community-modal-title"
            onClick={(event) =>
              event.stopPropagation()
            }
          >
            <div className="empleader-modal-header">
              <h2 id="community-modal-title">
                Create a community
              </h2>

              <button
                type="button"
                className="empleader-modal-close"
                onClick={closeCommunityModal}
                aria-label="Close"
              >
                <Icon
                  name="close"
                  size={18}
                />
              </button>
            </div>

            <p className="empleader-modal-description">
              Bring your people together in one place.
            </p>

            <form onSubmit={createCommunity}>
              <label htmlFor="community-name">
                Community name
              </label>

              <input
                id="community-name"
                type="text"
                placeholder="Enter community name"
                value={communityName}
                onChange={(event) =>
                  setCommunityName(
                    event.target.value
                  )
                }
                maxLength={100}
                required
                autoFocus
              />

              <label htmlFor="community-description">
                Description
              </label>

              <textarea
                id="community-description"
                placeholder="What is this community about?"
                value={communityDescription}
                onChange={(event) =>
                  setCommunityDescription(
                    event.target.value
                  )
                }
                rows={4}
                maxLength={500}
              />

              <div className="empleader-modal-actions">
                <button
                  type="button"
                  className="empleader-modal-cancel"
                  onClick={closeCommunityModal}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="primary-button"
                  disabled={creatingCommunity}
                >
                  {creatingCommunity ? "Creating…" : "Create community"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}

function App() {
  const [invitationToken, setInvitationToken] = useState(readInvitationToken);
  const [session, setSession] = useState(null);
  const [recovering, setRecovering] = useState(() => new URLSearchParams(window.location.search).get("recovery") === "1");
  const [passwordNotice, setPasswordNotice] = useState("");
  const [checkingSession, setCheckingSession] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [authError, setAuthError] = useState("");
  const [workspace, setWorkspace] = useState(null);
  const [checkingWorkspace, setCheckingWorkspace] = useState(true);

  useEffect(() => observeSession(supabase.auth, {
    onSession: nextSession => { setSession(nextSession); setCheckingSession(false); },
    onRecovery: () => setRecovering(true),
    onError: error => { setAuthError(error.message || "Unable to check your session."); setCheckingSession(false); },
  }), []);

  useEffect(() => {
    let active = true;
    if (!session?.user?.id) {
      return () => { active = false; };
    }
    const userId = session.user.id;
    const key = `empleader_last_workspace_${userId}`;
    async function restoreWorkspace() {
      setWorkspace(null);
      setCheckingWorkspace(true);
      try {
        const { data, error } = await readAll(supabase
          .from("workspaces")
          .select("id, name, description, created_by"));
        if (!active) return;
        if (error) throw error;
        const savedId = localStorage.getItem(key);
        const selected = (data || []).find((item) => item.id === savedId) ||
          ((data || []).length === 1 ? data[0] : null);
        setWorkspace(selected);
      } catch (error) {
        if (active) setAuthError(error.message || "Unable to load workspaces.");
      } finally {
        if (active) setCheckingWorkspace(false);
      }
    }
    restoreWorkspace();
    return () => { active = false; };
  }, [session?.user?.id]);

  function selectWorkspace(nextWorkspace) {
    if (!session?.user?.id || !nextWorkspace?.id) return;
    localStorage.setItem(`empleader_last_workspace_${session.user.id}`, nextWorkspace.id);
    setWorkspace(nextWorkspace);
    setAuthError("");
  }

  async function handleSignOut() {
    setSigningOut(true);
    setAuthError("");
    const { error } = await supabase.auth.signOut();
    if (error) setAuthError(error.message);
    else { setWorkspace(null); setRecovering(false); setPasswordNotice(""); if (new URLSearchParams(window.location.search).has("recovery")) window.history.replaceState(null, "", window.location.pathname); }
    setSigningOut(false);
    return error;
  }

  if (checkingSession) {
    return <div style={{minHeight: "100vh", display: "grid", placeItems: "center", fontFamily: "system-ui", color: "#555"}}>Loading EMPLEADER…</div>;
  }

  if (session && recovering) return <PasswordRecovery onSignOut={handleSignOut} onComplete={() => { setRecovering(false); setPasswordNotice("Password updated successfully."); window.history.replaceState(null, "", window.location.pathname); }} />;

  if (!session) return <>{invitationToken && <div className="invitation-banner">You have a community invitation. Sign in or create an account with the email address your leader invited, then accept the invitation.</div>}<Auth invitationToken={invitationToken} />{authError && <p role="alert" style={{textAlign: "center", color: "#b42318"}}>{authError}</p>}</>;

  if (checkingWorkspace) {
    return <SessionGate key={session.user.id} clearInvitation={() => setInvitationToken(null)} user={session.user} onSignOut={handleSignOut} invitationToken={invitationToken}><div className="auth-page">Loading workspaces…</div></SessionGate>;
  }

  if (!workspace) {
    return <SessionGate key={session.user.id} clearInvitation={() => setInvitationToken(null)} user={session.user} onSignOut={handleSignOut} invitationToken={invitationToken}><WorkspaceManager user={session.user} onSelectWorkspace={selectWorkspace} />{authError && <p role="alert" style={{textAlign: "center", color: "#b42318"}}>{authError}</p>}</SessionGate>;
  }

  return <SessionGate key={session.user.id} clearInvitation={() => setInvitationToken(null)} user={session.user} onSignOut={handleSignOut} invitationToken={invitationToken}><WorkspaceAccess key={`${session.user.id}-${workspace.id}`} user={session.user} workspace={workspace} onBack={() => setWorkspace(null)}>{passwordNotice && <p role="status">{passwordNotice}</p>}<Dashboard user={session.user} workspace={workspace} onSwitchWorkspace={() => setWorkspace(null)} onSignOut={handleSignOut} signingOut={signingOut} /></WorkspaceAccess>{authError && <div role="alert" style={{position: "fixed", bottom: 20, right: 20, background: "#fff1f1", padding: 16, zIndex: 99999}}>{authError}</div>}</SessionGate>;
}

export default App;
