import { useEffect, useState } from "react";
import Auth from "./Auth";
import WorkspaceManager from "./WorkspaceManager";
import "./Auth.css";
import { supabase } from "./supabase";
import "./App.css";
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
  { id: "home", label: "Home", icon: "home" },
  {
    id: "communities",
    label: "Communities",
    icon: "communities",
  },
  { id: "members", label: "Members", icon: "members" },
  { id: "activity", label: "Activity", icon: "activity" },
];

const secondaryNavigation = [
  { id: "events", label: "Events", icon: "calendar" },
  {
    id: "engagement",
    label: "Engagement",
    icon: "chart",
  },
  {
    id: "settings",
    label: "Settings",
    icon: "settings",
  },
];

/* =========================================
   COMMUNITY DATA
========================================= */

const initialCommunities = [
  {
    id: "community-one",
    name: "Community One",
    description: "Your first leadership community",
    members: 0,
  },
];

const STORAGE_KEY = "empleader_communities";

function loadCommunities() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);

    if (saved !== null) {
      const parsed = JSON.parse(saved);

      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (error) {
    console.error("Unable to load communities:", error);
  }

  return initialCommunities;
}

function getInitials(name) {
  return String(name || "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0] || "")
    .join("")
    .toUpperCase();
}

function generateId() {
  return `community-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 10)}`;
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
   MAIN APPLICATION
========================================= */

function Dashboard({ user, workspace, onSwitchWorkspace, onSignOut, signingOut }) {
  const [activePage, setActivePage] = useState("home");

  const [sidebarCollapsed, setSidebarCollapsed] =
    useState(false);

  const [search, setSearch] = useState("");

  const [communities, setCommunities] =
    useState([]);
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
      const { data, error } = await supabase
        .from("communities")
        .select("id, name, description, created_at")
        .eq("workspace_id", workspace.id)
        .order("created_at", { ascending: false });
      if (!active) return;
      if (error) setCommunitiesError(error.message);
      else setCommunities((data || []).map((row) => ({ ...row, members: 0 })));
      setCommunitiesLoading(false);
    }
    fetchCommunities();
    return () => { active = false; };
  }, [workspace.id]);

  const allNavigation = [
    ...primaryNavigation,
    ...secondaryNavigation,
  ];

  const currentPage = allNavigation.find(
    (item) => item.id === activePage
  );

  const selectedCommunity = communities.find(
    (community) =>
      String(community.id) === String(selectedCommunityId)
  );

  const totalMembers = communities.reduce(
    (total, community) =>
      total + Number(community.members || 0),
    0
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
    setCommunityName("");
    setCommunityDescription("");
    setShowCommunityModal(true);
  }

  function closeCommunityModal() {
    setShowCommunityModal(false);
  }

  async function createCommunity(event) {
    event.preventDefault();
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

  /* NAVIGATION BUTTON */

  function NavButton({ item, mobile = false }) {
    const isActive =
      activePage === item.id ||
      (item.id === "communities" &&
        activePage === "community-details");

    return (
      <button
        type="button"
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
            {primaryNavigation.map((item) => (
              <NavButton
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
              <NavButton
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
              <span>EMPLEADER account</span>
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
              aria-label="Notifications"
              title="Notifications — coming soon"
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
              <section className="welcome-section">
                <div>
                  <div className="eyebrow">
                    YOUR LEADERSHIP WORKSPACE
                  </div>

                  <h1>Good to have you here.</h1>

                  <p>
                    Everything you need to lead your
                    communities, all in one place.
                  </p>
                </div>

                <button
                  type="button"
                  className="primary-button"
                  onClick={openCommunityModal}
                >
                  <Icon name="plus" size={18} />
                  New community
                </button>
              </section>

              <section className="stats-grid">
                <div className="stat-card">
                  <div className="stat-label">
                    Total communities

                    <Icon
                      name="communities"
                      size={19}
                    />
                  </div>

                  <div className="stat-value">
                    {communities.length}
                  </div>

                  <div className="stat-note">
                    Your leadership network
                  </div>
                </div>

                <div className="stat-card">
                  <div className="stat-label">
                    Total members

                    <Icon name="members" size={19} />
                  </div>

                  <div className="stat-value">
                    {totalMembers}
                  </div>

                  <div className="stat-note">
                    Across your communities
                  </div>
                </div>

                <div className="stat-card">
                  <div className="stat-label">
                    Recent activity

                    <Icon name="activity" size={19} />
                  </div>

                  <div className="stat-value">0</div>

                  <div className="stat-note">
                    No activity recorded yet
                  </div>
                </div>
              </section>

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
                  <div className="card-heading">
                    <div>
                      <h2>Recent activity</h2>

                      <p>
                        The latest from your communities.
                      </p>
                    </div>
                  </div>

                  <div className="empty-activity">
                    <div className="empty-icon">
                      <Icon
                        name="activity"
                        size={25}
                      />
                    </div>

                    <strong>
                      Nothing to report yet
                    </strong>

                    <p>
                      Activity will appear here as your
                      communities grow.
                    </p>
                  </div>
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
                  onClick={openCommunityModal}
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

          {activePage === "community-details" &&
            selectedCommunity && (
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

                {/* COMMUNITY STATISTICS */}

                <section className="stats-grid">
                  <div className="stat-card">
                    <div className="stat-label">
                      Total members

                      <Icon
                        name="members"
                        size={19}
                      />
                    </div>

                    <div className="stat-value">
                      {selectedCommunity.members || 0}
                    </div>

                    <div className="stat-note">
                      People in this community
                    </div>
                  </div>

                  <div className="stat-card">
                    <div className="stat-label">
                      Leadership roles

                      <Icon
                        name="users"
                        size={19}
                      />
                    </div>

                    <div className="stat-value">
                      0
                    </div>

                    <div className="stat-note">
                      No leaders assigned yet
                    </div>
                  </div>

                  <div className="stat-card">
                    <div className="stat-label">
                      Recent activity

                      <Icon
                        name="activity"
                        size={19}
                      />
                    </div>

                    <div className="stat-value">
                      0
                    </div>

                    <div className="stat-note">
                      No activity recorded yet
                    </div>
                  </div>
                </section>

                {/* COMMUNITY MANAGEMENT */}

                <div className="empleader-detail-grid">

                  <div className="empleader-detail-card">
                    <MemberManager
                      community={selectedCommunity}
                      onMembersChanged={(updatedMembers) => {
                        setCommunities((previous) =>
                          previous.map((community) => ({
                            ...community,
                            members: updatedMembers.filter(
                              (member) =>
                                String(member.communityId) ===
                                String(community.id)
                            ).length,
                          }))
                        );
                      }}
                    />
                  </div>

                  <div className="empleader-detail-card">
                    <GroupManager community={selectedCommunity} />
                  </div>

                  {/* LEADERSHIP MANAGEMENT */}
                  <div className="empleader-detail-card empleader-detail-full">
                    <LeadershipManager community={selectedCommunity} />
                  </div>

                  <div className="empleader-detail-card empleader-detail-full">
                    <h2>Recent activity</h2>

                    <p>
                      Follow updates and activities
                      within this community.
                    </p>

                    <div className="empleader-detail-placeholder">
                      <Icon
                        name="activity"
                        size={28}
                      />

                      <p>
                        Community activity will appear
                        here.
                      </p>
                    </div>
                  </div>

                </div>
              </section>
            )}

          {/* =====================================
              MEMBERS
          ===================================== */}

          {activePage === "members" && (
            <section className="page-section">
              <div className="page-heading">
                <div>
                  <div className="eyebrow">
                    PEOPLE
                  </div>

                  <h1>Members</h1>

                  <p>
                    Your people, organised across
                    communities.
                  </p>
                </div>
              </div>

              <div className="empty-page-card">
                <div className="empty-icon">
                  <Icon
                    name="members"
                    size={28}
                  />
                </div>

                <h2>Build your community</h2>

                <p>
                  Once you add members to a community,
                  you will be able to manage them here.
                </p>

                <button
                  type="button"
                  className="primary-button"
                  onClick={() =>
                    navigate("communities")
                  }
                >
                  View communities
                </button>
              </div>
            </section>
          )}

          {/* =====================================
              ACTIVITY
          ===================================== */}

          {activePage === "activity" && (
            <section className="page-section">
              <div className="page-heading">
                <div>
                  <div className="eyebrow">
                    INSIGHTS
                  </div>

                  <h1>Activity</h1>

                  <p>
                    Stay informed about what's happening
                    across your communities.
                  </p>
                </div>
              </div>

              <div className="empty-page-card">
                <div className="empty-icon">
                  <Icon
                    name="activity"
                    size={28}
                  />
                </div>

                <h2>Your activity starts here</h2>

                <p>
                  Community updates and activity
                  records will appear in this space.
                </p>
              </div>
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

          {[
            "events",
            "engagement",
            "settings",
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
        {primaryNavigation.map((item) => (
          <NavButton
            key={item.id}
            item={item}
            mobile
          />
        ))}

        <NavButton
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
  const [session, setSession] = useState(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [authError, setAuthError] = useState("");
  const [workspace, setWorkspace] = useState(null);
  const [checkingWorkspace, setCheckingWorkspace] = useState(true);

  useEffect(() => {
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setCheckingSession(false);
    });
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setAuthError(error.message);
      setSession(data?.session ?? null);
      setCheckingSession(false);
    }).catch((error) => {
      if (!active) return;
      setAuthError(error.message || "Unable to check your session.");
      setCheckingSession(false);
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    let active = true;
    setWorkspace(null);
    setCheckingWorkspace(true);
    if (!session?.user?.id) {
      setCheckingWorkspace(false);
      return () => { active = false; };
    }
    const userId = session.user.id;
    const key = `empleader_last_workspace_${userId}`;
    async function restoreWorkspace() {
      try {
        const { data, error } = await supabase
          .from("workspaces")
          .select("id, name, description, created_by")
          .eq("created_by", userId);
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
    setSigningOut(false);
  }

  if (checkingSession) {
    return <div style={{minHeight: "100vh", display: "grid", placeItems: "center", fontFamily: "system-ui", color: "#555"}}>Loading EMPLEADER…</div>;
  }

  if (!session) return <><Auth />{authError && <p role="alert" style={{textAlign: "center", color: "#b42318"}}>{authError}</p>}</>;

  if (checkingWorkspace) {
    return <div style={{minHeight: "100vh", display: "grid", placeItems: "center", fontFamily: "system-ui", color: "#555"}}>Loading workspaces…</div>;
  }

  if (!workspace) {
    return <><WorkspaceManager user={session.user} onSelectWorkspace={selectWorkspace} />{authError && <p role="alert" style={{textAlign: "center", color: "#b42318"}}>{authError}</p>}</>;
  }

  return <><Dashboard user={session.user} workspace={workspace} onSwitchWorkspace={() => setWorkspace(null)} onSignOut={handleSignOut} signingOut={signingOut} />{authError && <div role="alert" style={{position: "fixed", bottom: 20, right: 20, background: "#fff1f1", padding: 16, zIndex: 99999}}>{authError}</div>}</>;
}

export default App;