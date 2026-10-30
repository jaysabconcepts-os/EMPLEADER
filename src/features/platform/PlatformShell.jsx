import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { supabase } from "../../supabase";
import { AccessContext } from "../access/accessContext";
const MemberManager = lazy(() => import("../../MemberManager"));
const GroupManager = lazy(() => import("../../GroupManager"));
import { call } from "../messaging/api";
const Activities = lazy(() => import("./Activities"));
const CommunityMessages = lazy(() => import("./MessagesDashboard"));
const CommunitySettings = lazy(() => import("./CommunitySettings"));
import CommunityDashboard from "./CommunityDashboard";
import AccountSettings from "./AccountSettings";
import CommunityHeader from "./CommunityHeader";
import { readTheme, saveTheme } from "./appearance.mjs";
import MemberDashboard from "./MemberDashboard";
import { useMemberHome } from "./useMemberHome";
import { memberNavigation } from "./memberHome.mjs";
import MemberImport from "./MemberImport";
import {
  MAIN_NAVIGATION,
  COMMUNITY_TABS,
  isManager,
  platformAccess,
} from "./model.mjs";
import PlatformIcon from "./PlatformIcon";
function savedCommunity(userId) {
  try {
    return localStorage.getItem(`empleader_community_${userId}`);
  } catch {
    return null;
  }
}
export default function PlatformShell({ user, onSignOut }) {
  const [context, setContext] = useState(null),
    [error, setError] = useState(""),
    [missing, setMissing] = useState(false),
    [revision, setRevision] = useState(0),
    [selected, setSelected] = useState(() => savedCommunity(user.id)),
    [page, setPage] = useState("Dashboard"),
    [theme, setTheme] = useState(() => readTheme({ getItem: (key) => localStorage.getItem(key) }, user.id)),
    [density, setDensity] = useState(() => {
      try { return localStorage.getItem(`empleader_density_${user.id}`) === "compact" ? "compact" : "comfortable"; }
      catch { return "comfortable"; }
    }),
    [communitySearch, setCommunitySearch] = useState(""),
    [tab, setTab] = useState("Overview"),
    [destination, setDestination] = useState({}),
    [modal, setModal] = useState(false),
    [creating, setCreating] = useState(false),
    [form, setForm] = useState({ name: "", description: "", portal: true }),
    [memberRevision, setMemberRevision] = useState(0);
  const refresh = useCallback(() => setRevision((v) => v + 1), []);
  useEffect(() => {
    let active = true;
    async function load() {
      const [{ data, error }, identity] = await Promise.all([
        supabase.rpc("em_account_context"),
        supabase.rpc("em_has_member_identity"),
      ]);
      if (!active) return;
      if (error) {
        setContext(null);
        setMissing(["PGRST202", "42883"].includes(error.code));
        setError(error.message);
        return;
      }
      if (!data || data.version !== 2) {
        setContext(null);
        setMissing(true);
        setError("Community platform APIs are not available.");
        return;
      }
      setContext({ ...data, hasMemberIdentity: identity.error ? true : Boolean(identity.data) });
      setError("");
      setMissing(false);
      setSelected((id) =>
        id === ""
          ? ""
          : data.communities.some((c) => c.id === id)
            ? id
            : id === null
              ? data.communities[0]?.id || ""
              : "",
      );
    }
    load().catch((error) => {
      if (active) {
        setContext(null);
        setError(error.message);
      }
    });
    window.addEventListener("focus", refresh);
    const timer = setInterval(refresh, 60000);
    return () => {
      active = false;
      window.removeEventListener("focus", refresh);
      clearInterval(timer);
    };
  }, [user.id, revision, refresh]);
  useEffect(() => {
    if (selected === null) return;
    try {
      localStorage.setItem(`empleader_community_${user.id}`, selected);
    } catch {
      /* Storage is optional. */
    }
  }, [selected, user.id]);
  const communities = context?.communities || [];
  const visibleCommunities = communities.filter((c) =>
    `${c.name} ${c.description || ""}`.toLowerCase().includes(communitySearch.trim().toLowerCase()),
  );
  const community = communities.find((c) => c.id === selected);
  const access = useMemo(() => platformAccess(community), [community]);
  const manager = isManager(community?.role);
  const memberView = community ? !manager : !communities.some((c) => isManager(c.role)) && context?.hasMemberIdentity !== false;
  const memberCommunities = useMemo(() => {
    const all = context?.communities || [];
    return memberView ? all.filter((c) => !isManager(c.role) && (!selected || c.id === selected)) : [];
  }, [context, selected, memberView]);
  const memberHome = useMemberHome(memberCommunities);
  const hasActivities = Boolean(memberHome.data?.events.length || memberHome.data?.polls.length);
  const navigation = memberView ? memberNavigation(memberHome.data) : MAIN_NAVIGATION;
  const canCreateCommunity = !memberView;

  const compatibility = community
    ? { id: community.workspace_id, name: community.name }
    : null;
  const membersChanged = useCallback(() => {}, []);
  function changeTheme(value) {
    setTheme(saveTheme({ setItem: (key, next) => localStorage.setItem(key, next) }, user.id, value));
  }
  function changeDensity(value) {
    const next = value === "compact" ? "compact" : "comfortable";
    setDensity(next);
    try { localStorage.setItem(`empleader_density_${user.id}`, next); } catch { /* Device storage is optional. */ }
  }
  function select(id) {
    setSelected(id);
    setTab("Overview");
    setDestination({});
    try {
      localStorage.setItem(`empleader_community_${user.id}`, id);
    } catch {
      /* Selection still works when browser storage is unavailable. */
    }
  }
  function open(c, target = "Overview", options = {}) {
    select(c.id);
    setTab(target);
    setDestination(options);
    setPage("Communities");
  }
  async function create(event) {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    setError("");
    try {
      const id = await call("em_create_community", {
        p_name: form.name,
        p_description: form.description,
        p_portal: form.portal,
      });
      select(id);
      setModal(false);
      setForm({ name: "", description: "", portal: true });
      setPage("Communities");
      refresh();
    } catch (error) {
      setError(error.message);
    } finally {
      setCreating(false);
    }
  }
  async function signOut() {
    const error = await onSignOut();
    if (error) setError(error.message);
  }
  if (!context)
    return (
      <div className="auth-page">
        <div className="auth-card">
          <div className="auth-logo">E</div>
          <h1>EMPLEADER</h1>
          {error ? (
            <>
              <h2>
                {missing
                  ? "Community upgrade required"
                  : "Unable to load your account"}
              </h2>
              <p role="alert">
                {missing
                  ? "The community platform update is awaiting administrator setup. Your existing records are preserved. Please contact the account owner to complete setup."
                  : error}
              </p>
              <button onClick={refresh}>Retry</button>
            </>
          ) : (
            <p role="status">Loading your communities…</p>
          )}
          <button className="text-button" onClick={signOut}>
            Sign out
          </button>
        </div>
      </div>
    );
  const tabs = manager
    ? COMMUNITY_TABS
    : ["Overview", "Messages", ...(hasActivities ? ["Activities"] : [])];
  const dashboard = memberView
    ? <MemberDashboard profile={context.profile} home={memberHome} selected={community} onMessages={() => setPage("Messages")} onOpen={open} onProfileSaved={refresh} />
    : <CommunityDashboard profile={context.profile} communities={communities.filter((c) => isManager(c.role))} selected={community} onOpen={open} onBrowseCommunities={() => { select(""); setPage("Communities"); }} onProfileSaved={refresh} />;
  let content;
  if (page === "Profile")
    content = <AccountSettings profile={context.profile} communities={communities} density={density} onDensityChange={changeDensity} theme={theme} onThemeChange={changeTheme} onSaved={refresh} onOpen={open} onSignOut={signOut} />;
  else if (page === "Dashboard" || memberView && (page === "Activities" && !hasActivities))
    content = dashboard;
  else if (page === "Communities" && !community)
    content = (
      <section>
        <div className="page-heading">
          <div>
            <div className="eyebrow">YOUR COMMUNITIES</div>
            <h1>All Communities</h1>
            <p>{memberView ? "Choose your community to see your updates." : "Choose a community to manage or participate."}</p>
          </div>
          {canCreateCommunity && <button className="primary-button" onClick={() => setModal(true)}>
            ＋ Create community
          </button>}
        </div>
        <label className="community-search">
          <span>Find your community</span>
          <input type="search" placeholder="Search by name or description…" value={communitySearch} onChange={(e) => setCommunitySearch(e.target.value)} />
        </label>
        <p className="search-summary" role="status">{visibleCommunities.length} communities available</p>
        <div className="community-cards">
          {visibleCommunities.map((c) => (
            <button
              className="platform-card community-tile"
              key={c.id}
              onClick={() => open(c)}
            >
              <span className="community-avatar">{c.name.slice(0, 1)}</span>
              <h2>{c.name}</h2>
              <p>{c.description}</p>
              <span className="access-badge">{c.role}</span>
              {!memberView && <small>
                {c.member_portal_enabled
                  ? "Member portal enabled"
                  : "Managed records only"}
              </small>}
            </button>
          ))}
        </div>
        {!!communities.length && !visibleCommunities.length && (
          <div className="platform-card">
            <h2>No matching communities</h2>
            <p>Try a different name or clear your search to see all communities.</p>
            <button onClick={() => setCommunitySearch("")}>Clear search</button>
          </div>
        )}
        {!communities.length && (
          <div className="platform-card">
            <h2>Your community starts here</h2>
            <p>
              {memberView ? "Your community access will appear here when your leader grants permissions." : "Create your first community, or accept an invitation from its owner."}
            </p>
          </div>
        )}
      </section>
    );
  else if (!community)
    content = (
      <section className="platform-card">
        <h1>Select a community</h1>
        <p>Choose a community in the switcher or open All Communities.</p>
        <button onClick={() => setPage("Communities")}>All Communities</button>
      </section>
    );
  else {
    const requestedView = page === "Communities" ? tab : page;
    const view = memberView && !tabs.includes(requestedView) ? "Overview" : requestedView;
    content = (
      <>
        <header className="selected-community">
          <div>
            <div className="eyebrow">{access.role}</div>
            <h1>{community.name}</h1>
            <p>{community.description}</p>
          </div>
          <button
            onClick={() => {
              select("");
              setPage("Communities");
            }}
          >
            All Communities
          </button>
        </header>
        {page === "Communities" && (
          <nav className="platform-tabs" aria-label="Community sections">
            {tabs.map((item) => (
              <button
                key={item}
                aria-current={view === item ? "page" : undefined}
                onClick={() => setTab(item)}
              >
                {item}
              </button>
            ))}
          </nav>
        )}
        <div key={`${community.id}-${view}`}>
          {view === "Overview" && dashboard}
          {view === "Members" && manager && (
            <>
              <MemberImport
                community={community}
                onComplete={() => {
                  setMemberRevision((v) => v + 1);
                  refresh();
                }}
              />
              <MemberManager
                key={`${community.id}-${memberRevision}`}
                workspace={compatibility}
                community={community}
                onMembersChanged={membersChanged}
              />
            </>
          )}
          {view === "Groups" && manager && (
            <GroupManager workspace={compatibility} community={community} />
          )}
          {view === "Messages" && (
            <CommunityMessages key={`${community.id}-${destination.conversationId || destination.messageSpace || "community"}-${destination.groupId || "all"}`} initialConversationId={destination.conversationId} initialSpace={destination.messageSpace} initialGroupId={destination.groupId} community={community} manager={manager} onManageGroups={manager ? () => open(community, "Groups") : undefined} onManageAccess={manager ? () => open(community, "Members") : undefined} />
          )}
          {view === "Activities" && (
            <Activities key={`${community.id}-${destination.activityTab || "events"}-${destination.itemId || "all"}`} community={community} manager={manager} initialTab={destination.activityTab} focusId={destination.itemId} />
          )}
          {view === "Settings" && manager && (
            <CommunitySettings
              community={community}
              user={user}
              onSaved={refresh}
            />
          )}
        </div>
      </>
    );
  }
  return (
    <AccessContext.Provider value={access}>
      <div className="app-shell community-platform" data-density={density} data-theme={theme}>
        <a className="platform-skip-link" href="#main-content">Skip to content</a>
        <aside className="sidebar">
          <div className="sidebar-top">
            <button className="brand" onClick={() => setPage("Dashboard")}>
              <span className="brand-symbol">E</span>
              <span className="brand-name">EMPLEADER</span>
            </button>
          </div>
          <div className="sidebar-content">
            <div className="nav-section-label">{memberView ? "MY COMMUNITY" : "YOUR COMMUNITY"}</div>
            <nav className="sidebar-nav" aria-label="Main navigation">
              {navigation.map((item) => (
                <button
                  className={`nav-item ${page === item ? "active" : ""}`}
                  key={item}
                  aria-current={page === item ? "page" : undefined}
                  onClick={() => setPage(item)}
                >
                  <span aria-hidden="true" className="platform-nav-symbol">
                    <PlatformIcon name={item} />
                  </span>
                  {item}
                </button>
              ))}
            </nav>
          </div>
          <footer className="sidebar-footer">
            <button className={`sidebar-profile-button ${page === "Profile" ? "active" : ""}`} onClick={() => setPage("Profile")} aria-current={page === "Profile" ? "page" : undefined} aria-label="Open your profile and settings">
              <span className="account-avatar" aria-hidden="true">{(context.profile.name || user.email || "U").slice(0, 1).toUpperCase()}</span>
              <span className="profile-details"><strong>{context.profile.name || user.email}</strong><span>Profile &amp; settings</span></span>
              <span aria-hidden="true">↗</span>
            </button>
          </footer>
        </aside>
        <div className="main-layout">
          <CommunityHeader page={page} community={community} communities={communities} canCreate={canCreateCommunity} creating={modal} onSelect={select} onCreate={() => setModal(true)} onSignOut={signOut} />
          <main className="main-content" id="main-content" tabIndex={-1}>
            {error && (
              <p role="alert" className="message-error">
                {error}
              </p>
            )}
            <Suspense
              fallback={<div className="platform-loading" role="status"><span className="loading-orbit" />Loading community section…</div>}
            >
              {content}
            </Suspense>
          </main>
        </div>
        <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
          {navigation.map((item) => (
            <button
              key={item}
              className={`nav-item ${page === item ? "active" : ""}`}
              aria-current={page === item ? "page" : undefined}
              onClick={() => setPage(item)}
            >
              <span aria-hidden="true"><PlatformIcon name={item} /></span>
              <span>{item}</span>
            </button>
          ))}
          <button className={`nav-item ${page === "Profile" ? "active" : ""}`} aria-current={page === "Profile" ? "page" : undefined} onClick={() => setPage("Profile")}><PlatformIcon name="Profile" /><span>Profile</span></button>
        </nav>
        {modal && (
          <div className="platform-modal-overlay">
            <section
              className="platform-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="create-community-title"
            >
              <h2 id="create-community-title">Create a community</h2>
              <form className="platform-form" onSubmit={create}>
                <fieldset disabled={creating}>
                  <legend>Community details</legend>
                  <label>
                    Name
                    <input
                      autoFocus
                      required
                      maxLength={100}
                      value={form.name}
                      onChange={(e) =>
                        setForm({ ...form, name: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Description
                    <textarea
                      maxLength={2000}
                      value={form.description}
                      onChange={(e) =>
                        setForm({ ...form, description: e.target.value })
                      }
                    />
                  </label>
                  <label className="check-label">
                    <input
                      type="checkbox"
                      checked={form.portal}
                      onChange={(e) =>
                        setForm({ ...form, portal: e.target.checked })
                      }
                    />
                    Allow members to access this community?
                  </label>
                  <p>
                    Member access remains invitation-only. Disabling the portal
                    never deletes member records.
                  </p>
                  <div className="composer-actions">
                    <button className="primary-button">
                      {creating ? "Creating…" : "Create community"}
                    </button>
                    <button type="button" onClick={() => setModal(false)}>
                      Cancel
                    </button>
                  </div>
                </fieldset>
              </form>
            </section>
          </div>
        )}
      </div>
    </AccessContext.Provider>
  );
}
