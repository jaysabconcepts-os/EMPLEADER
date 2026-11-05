import { PHONE_PATTERN, isValidPhone, isPhoneInput } from "./features/platform/phone.mjs";
import { readAll } from "./data/readAll.mjs";
import { useAccess } from "./features/access/accessContext";
import { useEffect, useMemo, useState, useCallback } from "react";
import { supabase } from "./supabase";
import MemberAccess from "./features/access/MemberAccess";
import { call } from "./features/messaging/api";

function today() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function emptyForm() {
  return {
    fullName: "",
    email: "",
    phone: "",
    dateOfBirth: "",
    birthdayMonth: "", birthdayDay: "", birthdayConsent: false,
    dateJoined: today(),
  };
}

function initials(name) {
  return String(name || "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0] || "")
    .join("")
    .toUpperCase();
}

function formatDate(value) {
  if (!value) return "Not provided";

  const parts = value.split("-");
  if (parts.length !== 3) return value;

  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function mapMember(row) {
  return {
    id: row.id,
    communityId: row.community_id,
    fullName: row.full_name,
    email: row.email || "",
    phone: row.phone || "",
    dateOfBirth: row.date_of_birth || "",
    dateJoined: row.date_joined || "",
  };
}

export default function MemberManager({
  community,
  workspace,
  onMembersChanged,
}) {
  const { canManageRecords: canManage } = useAccess();
  const workspaceId = workspace?.id || community?.workspace_id;

  const [members, setMembers] = useState([]);
  const [demoTags, setDemoTags] = useState(null);
  useEffect(() => {
    if (!canManage) return;
    let active = true;
    const load = () => call("em_demo_overview", {p_community: community.id}).then(data => {
      if (active) setDemoTags({community: community.id, ids: data.members.map(member => member.id)});
    }).catch(() => { /* Older deployments retain their existing member view. */ });
    load();
    window.addEventListener("empleader-members-changed", load);
    return () => { active = false; window.removeEventListener("empleader-members-changed", load); };
  }, [community.id, canManage]);
  const [accessStatuses, setAccessStatuses] = useState({});
  const [accessUnavailable, setAccessUnavailable] = useState(false);
  useEffect(() => {
    let active = true;
    const load = () =>
      call("em_community_member_access", { p_community: community.id })
        .then((data) => {
          if (active) {
            setAccessStatuses(data);
            setAccessUnavailable(false);
          }
        })
        .catch(() => {
          if (active) setAccessUnavailable(true);
        });
    load();
    window.addEventListener("empleader-access-changed", load);
    window.addEventListener("empleader-members-changed", load);
    return () => {
      active = false;
      window.removeEventListener("empleader-access-changed", load);
      window.removeEventListener("empleader-members-changed", load);
    };
  }, [community.id]);
  const [groups, setGroups] = useState([]);
  const [roles, setRoles] = useState([]);
  const [appointments, setAppointments] = useState([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(null);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);

  const memberColumns = "minmax(0, 1.5fr) minmax(0, 1fr) minmax(0, 1fr) 20px";

  // ========================================
  // LOAD MEMBERS FROM SUPABASE
  // ========================================

  useEffect(() => {
    let active = true;

    async function loadMembers() {
      setLoading(true);
      setError("");
      setMembers([]);
      setSelectedId(null);

      if (!workspaceId || !community?.id) {
        setError("Community information is missing.");
        setLoading(false);
        return;
      }

      try {
        const { data, error: loadError } = await readAll(
          supabase
            .from("members")
            .select(
              "id, community_id, full_name, email, phone, date_of_birth, date_joined",
            )
            .eq("workspace_id", workspaceId)
            .eq("community_id", community.id)
            .is("archived_at", null)
            .order("full_name", { ascending: true }),
        );

        if (loadError) throw loadError;
        if (!active) return;

        const loaded = (data || []).map(mapMember);

        setMembers(loaded);
        onMembersChanged?.(loaded, community.id);
      } catch (err) {
        if (active) {
          setError(err.message || "Unable to load members.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadMembers();

    return () => {
      active = false;
    };
  }, [community?.id, workspaceId, onMembersChanged]);

  // ========================================
  // Read related records from the same backend as group/leadership management.
  useEffect(() => {
    let active = true;
    async function refreshRelatedData() {
      const results = await Promise.all([
        readAll(
          supabase
            .from("groups")
            .select("id,name,community_id")
            .eq("workspace_id", workspaceId)
            .eq("community_id", community.id)
            .is("archived_at", null),
        ),
        readAll(
          supabase
            .from("group_members")
            .select("id,group_id,member_id")
            .eq("workspace_id", workspaceId),
        ),
        readAll(
          supabase
            .from("leadership_roles")
            .select("id,name")
            .eq("workspace_id", workspaceId),
        ),
        readAll(
          supabase
            .from("leadership_appointments")
            .select("id,member_id,role_id,group_id,status")
            .eq("workspace_id", workspaceId),
        ),
      ]);
      if (!active) return;
      const failed = results.find((result) => result.error);
      if (failed) {
        setGroups([]);
        setRoles([]);
        setAppointments([]);
        setError(failed.error.message);
        return;
      }
      const [groupRows, memberships, roleRows, appointmentRows] = results.map(
        (result) => result.data,
      );
      setGroups(
        groupRows.map((group) => ({
          ...group,
          communityId: group.community_id,
          memberIds: memberships
            .filter((m) => m.group_id === group.id)
            .map((m) => m.member_id),
        })),
      );
      setRoles(roleRows);
      setAppointments(
        appointmentRows.map((a) => ({
          ...a,
          memberId: a.member_id,
          roleId: a.role_id,
          groupId: a.group_id,
        })),
      );
    }
    refreshRelatedData();
    window.addEventListener("empleader-groups-changed", refreshRelatedData);
    window.addEventListener("empleader-leadership-changed", refreshRelatedData);
    return () => {
      active = false;
      window.removeEventListener(
        "empleader-groups-changed",
        refreshRelatedData,
      );
      window.removeEventListener(
        "empleader-leadership-changed",
        refreshRelatedData,
      );
    };
  }, [workspaceId, community.id]);

  const communityGroups = useMemo(() => {
    return groups.filter(
      (group) => String(group.communityId) === String(community.id),
    );
  }, [groups, community.id]);

  const getGroupNames = useCallback(
    (member) => {
      const assigned = communityGroups.filter((group) =>
        (group.memberIds || []).includes(member.id),
      );

      return assigned.length
        ? assigned.map((group) => group.name).join(", ")
        : "No group";
    },
    [communityGroups],
  );

  const getRoleNames = useCallback(
    (member) => {
      const names = appointments
        .filter(
          (appointment) =>
            String(appointment.memberId) === String(member.id) &&
            appointment.status === "active" &&
            (!appointment.groupId ||
              communityGroups.some(
                (group) => group.id === appointment.groupId,
              )),
        )
        .map((appointment) => {
          const role = roles.find(
            (item) => String(item.id) === String(appointment.roleId),
          );

          const group = communityGroups.find(
            (item) => String(item.id) === String(appointment.groupId),
          );

          if (!role) return null;

          return group ? `${role.name} — ${group.name}` : role.name;
        })
        .filter(Boolean);

      communityGroups.forEach((group) => {
        if ((group.leaderIds || []).includes(member.id)) {
          const label = `Leader — ${group.name}`;

          if (!names.includes(label)) names.push(label);
        }
      });

      return [...new Set(names)].join(", ") || "No role";
    },
    [appointments, roles, communityGroups],
  );

  const visibleMembers = useMemo(() => {
    const query = search.trim().toLowerCase();

    return members
      .filter((member) => {
        const text = [
          member.fullName,
          member.email,
          member.phone,
          getGroupNames(member),
          getRoleNames(member),
        ]
          .join(" ")
          .toLowerCase();

        return text.includes(query);
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [members, search, getGroupNames, getRoleNames]);

  const selectedMember = members.find((member) => member.id === selectedId);

  // ========================================
  // UPDATE LOCAL REACT STATE
  // ========================================

  function updateMembers(updated) {
    setMembers(updated);

    onMembersChanged?.(updated, community.id);

    window.dispatchEvent(new Event("empleader-members-changed"));
  }

  // ========================================
  // ADD MEMBER
  // ========================================

  function startAdd() {
    if (!canManage) return;
    setEditingId(null);
    setForm(emptyForm());
    setError("");
    setShowForm(true);
  }

  // ========================================
  // EDIT MEMBER
  // ========================================

  async function startEdit(member) {
    if (!canManage) return;
    setError("");
    let birthday;
    try { birthday = await call("em_get_member_birthday", {p_community: community.id, p_member: member.id}); }
    catch (e) { setError(e.message); return; }
    setEditingId(member.id);

    setForm({
      fullName: member.fullName || "",
      email: member.email || "",
      phone: member.phone || "",
      dateOfBirth: member.dateOfBirth || "",
      birthdayMonth: birthday?.month || "", birthdayDay: birthday?.day || "", birthdayConsent: birthday?.opted_in || false,
      dateJoined: member.dateJoined || today(),
    });

    setError("");
    setShowForm(true);
  }

  // ========================================
  // SAVE MEMBER TO SUPABASE
  // ========================================

  async function saveMember(event) {
    event.preventDefault();
    if (!canManage) return;

    if (saving) return;

    const fullName = form.fullName.trim();

    if (!fullName) {
      setError("Please enter the member's full name.");
      return;
    }

    if (!workspaceId) {
      setError("No community selected.");
      return;
    }

    if (form.dateOfBirth && form.dateOfBirth > today()) {
      setError("Date of birth cannot be in the future.");
      return;
    }

    if (!isValidPhone(form.phone)) {
      setError("Phone number must contain digits only, with an optional leading + (maximum 15 digits).");
      return;
    }
    setSaving(true);
    setError("");

    const values = {
      full_name: fullName,
      email: form.email.trim() || null,
      phone: form.phone.trim() || null,
      date_of_birth: form.dateOfBirth || null,
      date_joined: form.dateJoined || null,
      birthday: {month: form.birthdayMonth ? Number(form.birthdayMonth) : (form.dateOfBirth ? Number(form.dateOfBirth.slice(5,7)) : null), day: form.birthdayDay ? Number(form.birthdayDay) : (form.dateOfBirth ? Number(form.dateOfBirth.slice(8,10)) : null), opted_in: form.birthdayConsent},
    };

    try {
      if (editingId) {
        // UPDATE EXISTING MEMBER

        const data = await call("em_save_activity_member", { p_community: community.id, p_member: editingId, p_data: values });

        const updatedMember = mapMember(data);

        updateMembers(
          members.map((member) =>
            member.id === editingId ? updatedMember : member,
          ),
        );
      } else {
        // CREATE NEW MEMBER

        const data = await call("em_save_activity_member", { p_community: community.id, p_member: null, p_data: values });

        const newMember = mapMember(data);

        updateMembers([...members, newMember]);

        setSelectedId(newMember.id);
      }

      setShowForm(false);
      setEditingId(null);
    } catch (err) {
      console.error("Member save error:", err);

      setError(err.message || "Unable to save member to Supabase.");
    } finally {
      setSaving(false);
    }
  }

  // ========================================
  // ARCHIVE MEMBER WITHOUT DELETING HISTORY
  // ========================================

  async function deleteMember(member) {
    if (!canManage) return;
    if (saving) return;

    const confirmed = window.confirm(
      `Are you sure you want to remove ${member.fullName} from ${community.name}? The member will be archived and portal access revoked. Their history and relationships will be preserved.`,
    );

    if (!confirmed) return;

    setSaving(true);
    setError("");

    try {
      await call("em_archive_member", { p_member: member.id });

      updateMembers(members.filter((item) => item.id !== member.id));

      setSelectedId(null);
    } catch (err) {
      setError(
        err.code === "23503"
          ? "This member has related records or history and cannot be deleted. Their profile is preserved. Use Revoke access to remove platform access without deleting their information."
          : err.message || "Unable to delete member.",
      );
    } finally {
      setSaving(false);
    }
  }

  // ========================================
  // FORM FIELDS
  // ========================================

  const fields = [
    ["Full name", "fullName", "text", true],
    ["Email address", "email", "email", false],
    ["Phone number", "phone", "tel", false],
    ["Date of birth", "dateOfBirth", "date", false],
    ["Date joined", "dateJoined", "date", true],
  ];

  // ========================================
  // COMPONENT STYLES
  // ========================================

  const styles = {
    container: {
      width: "100%",
      minWidth: 0,
      color: "var(--account-text, #1d1d1f)",
      fontFamily: "inherit",
    },

    header: {
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      flexWrap: "wrap",
      gap: 16,
      marginBottom: 20,
    },

    title: {
      margin: "0 0 6px",
      fontSize: 21,
      fontWeight: 650,
    },

    subtitle: {
      color: "var(--account-muted, #86868b)",
      fontSize: 13,
    },

    primaryButton: {
      background: "var(--em-primary, #007aff)",
      color: "var(--em-primary-ink, #ffffff)",
      border: "none",
      borderRadius: 11,
      padding: "12px 17px",
      fontSize: 13,
      fontWeight: 600,
      cursor: "pointer",
    },

    secondaryButton: {
      background: "var(--account-secondary, #f2f2f7)",
      color: "var(--account-text, #1d1d1f)",
      border: "none",
      borderRadius: 11,
      padding: "12px 17px",
      fontSize: 13,
      fontWeight: 600,
      cursor: "pointer",
    },

    dangerButton: {
      background: "var(--account-danger-bg, #fff0ef)",
      color: "var(--account-danger-text, #d92d20)",
      border: "none",
      borderRadius: 11,
      padding: "12px 17px",
      fontSize: 13,
      fontWeight: 600,
      cursor: "pointer",
    },

    search: {
      width: "100%",
      boxSizing: "border-box",
      padding: "13px 15px",
      border: "1px solid var(--account-line, #e5e5ea)",
      borderRadius: 12,
      background: "var(--account-field, #f9f9fb)",
      fontSize: 14,
      marginBottom: 18,
      outline: "none",
    },

    columns: {
      display: "grid",
      gridTemplateColumns: memberColumns,
      gap: 12,
      padding: "0 12px 10px",
      color: "var(--account-muted, #86868b)",
      fontSize: 11,
      fontWeight: 700,
      textTransform: "uppercase",
    },

    list: {
      border: "1px solid var(--account-line, #e5e5ea)",
      borderRadius: 15,
      overflow: "hidden",
    },

    row: {
      display: "grid",
      gridTemplateColumns: memberColumns,
      alignItems: "center",
      gap: 12,
      width: "100%",
      padding: 14,
      background: "var(--account-surface, #ffffff)",
      border: "none",
      borderBottom: "1px solid var(--account-line, #f0f0f2)",
      textAlign: "left",
      cursor: "pointer",
      fontFamily: "inherit",
    },

    person: {
      display: "flex",
      alignItems: "center",
      gap: 12,
      minWidth: 0,
    },

    avatar: {
      width: 40,
      height: 40,
      flexShrink: 0,
      borderRadius: 12,
      display: "grid",
      placeItems: "center",
      background: "var(--account-selected, #e8f1ff)",
      color: "var(--account-accent, #007aff)",
      fontSize: 13,
      fontWeight: 700,
    },

    muted: {
      fontSize: 13,
      color: "var(--account-muted, #6e6e73)",
      overflowWrap: "anywhere",
    },

    overlay: {
      position: "fixed",
      inset: 0,
      zIndex: 10000,
      background: "rgba(15, 23, 42, 0.4)",
      backdropFilter: "blur(9px)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: 18,
    },

    dialog: {
      width: "100%",
      maxWidth: 510,
      maxHeight: "90vh",
      overflowY: "auto",
      boxSizing: "border-box",
      background: "var(--account-surface, #ffffff)",
      borderRadius: 23,
      padding: 27,
      boxShadow: "0 24px 80px rgba(0,0,0,.16)",
    },

    dialogHeader: {
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      marginBottom: 22,
    },

    closeButton: {
      width: 34,
      height: 34,
      border: "none",
      borderRadius: "50%",
      background: "var(--account-secondary, #f2f2f7)",
      cursor: "pointer",
      fontSize: 20,
    },

    form: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
      gap: 14,
    },

    field: {
      display: "flex",
      flexDirection: "column",
      gap: 7,
    },

    input: {
      width: "100%",
      boxSizing: "border-box",
      border: "1px solid var(--account-line, #e5e5ea)",
      borderRadius: 11,
      padding: 12,
      background: "var(--account-field, #f9f9fb)",
      fontSize: 14,
    },

    actions: {
      display: "flex",
      justifyContent: "flex-end",
      flexWrap: "wrap",
      gap: 10,
      marginTop: 24,
    },

    detail: {
      padding: 14,
      border: "1px solid var(--account-line, #eeeef1)",
      borderRadius: 12,
      minWidth: 0,
    },

    error: {
      color: "var(--account-danger-text, #d92d20)",
      background: "var(--account-danger-bg, #fff1f0)",
      padding: 12,
      borderRadius: 10,
      marginBottom: 14,
      fontSize: 13,
    },
  };

  // ========================================
  // RENDER
  // ========================================

  return (
    <div className="em-members" style={styles.container}>
      {/* HEADER */}

      <div style={styles.header}>
        <div>
          <h2 style={styles.title}>Members</h2>

          <div style={styles.subtitle}>
            {members.length} {members.length === 1 ? "member" : "members"} in{" "}
            {community.name}
          </div>
        </div>

        <button
          type="button"
          style={styles.primaryButton}
          onClick={startAdd}
          disabled={!canManage || loading || saving || !workspaceId}
        >
          + Add member
        </button>
      </div>

      {demoTags?.community === community.id && demoTags.ids.length > 0 && (
        <aside className="platform-card" aria-label="Membership data sources">
          <strong>One community roster</strong>
          <p>All {members.length} records appear together. This roster includes {demoTags.ids.length} generated sample profiles; these are not verified registrations. Prepared scenario activity is excluded from genuine participation metrics.</p>
        </aside>
      )}

      {/* ERRORS */}

      {error && !showForm && (
        <div style={styles.error} role="alert">
          {error}
        </div>
      )}

      {/* SEARCH */}

      <input
        type="search"
        aria-label="Search members"
        placeholder="Search by name, group, role, email or phone..."
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        style={styles.search}
      />

      {/* TABLE HEADERS */}

      <div style={styles.columns}>
        <span>Name</span>
        <span>Group</span>
        <span>Assigned role</span>
        <span />
      </div>

      {/* MEMBER LIST */}

      <div style={styles.list}>
        {loading ? (
          <div style={{ padding: 35, textAlign: "center" }}>
            Loading members...
          </div>
        ) : visibleMembers.length === 0 ? (
          <div
            style={{
              padding: 35,
              textAlign: "center",
              color: "var(--account-muted, #86868b)",
            }}
          >
            {search
              ? "No members match your search."
              : "No members yet. Add your first member."}
          </div>
        ) : (
          visibleMembers.map((member) => (
            <button
              key={member.id}
              type="button"
              style={styles.row}
              onClick={() => setSelectedId(member.id)}
            >
              <span style={styles.person}>
                <span style={styles.avatar}>{initials(member.fullName)}</span>

                <strong
                  style={{
                    fontSize: 14,
                    overflowWrap: "anywhere",
                  }}
                >
                  {member.fullName}
                  <small
                    style={{
                      display: "block",
                      marginTop: 5,
                      color: "#617586",
                      fontSize: 11,
                      fontWeight: 500,
                    }}
                  >
                    {accessUnavailable
                      ? "Access not configured"
                      : {
                          none: "No Access",
                          pending: "Invitation Pending",
                          granted: "Access Granted",
                          revoked: "Access Revoked",
                          expired: "Invitation Expired",
                        }[accessStatuses[member.id]] || "No Access"}
                  </small>
                </strong>
              </span>

              <span style={styles.muted}>{getGroupNames(member)}</span>

              <span style={styles.muted}>{getRoleNames(member)}</span>

              <span
                style={{
                  fontSize: 22,
                  color: "var(--account-muted, #86868b)",
                }}
              >
                ›
              </span>
            </button>
          ))
        )}
      </div>

      {/* MEMBER PROFILE */}

      {selectedMember && !showForm && (
        <div style={styles.overlay} onClick={() => setSelectedId(null)}>
          <div
            style={styles.dialog}
            role="dialog"
            aria-modal="true"
            aria-label="Member profile"
            onClick={(event) => event.stopPropagation()}
          >
            <div style={styles.dialogHeader}>
              <h2 style={styles.title}>Member profile</h2>

              <button
                type="button"
                style={styles.closeButton}
                onClick={() => setSelectedId(null)}
              >
                ×
              </button>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 14,
                marginBottom: 24,
              }}
            >
              <span
                style={{
                  ...styles.avatar,
                  width: 54,
                  height: 54,
                  fontSize: 17,
                }}
              >
                {initials(selectedMember.fullName)}
              </span>

              <div>
                <strong>{selectedMember.fullName}</strong>

                <div style={styles.subtitle}>
                  {getGroupNames(selectedMember)}
                  {" · "}
                  {getRoleNames(selectedMember)}
                </div>
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                gap: 12,
              }}
            >
              {[
                ["Full name", selectedMember.fullName],
                ["Community", community.name],
                ["Groups", getGroupNames(selectedMember)],
                ["Leadership roles", getRoleNames(selectedMember)],
                ["Email address", selectedMember.email || "Not provided"],
                ["Phone number", selectedMember.phone || "Not provided"],
                ["Date of birth", formatDate(selectedMember.dateOfBirth)],
                ["Date joined", formatDate(selectedMember.dateJoined)],
              ].map(([label, value]) => (
                <div key={label} style={styles.detail}>
                  <div
                    style={{
                      ...styles.subtitle,
                      marginBottom: 7,
                    }}
                  >
                    {label}
                  </div>

                  <strong
                    style={{
                      fontSize: 13,
                      overflowWrap: "anywhere",
                    }}
                  >
                    {value}
                  </strong>
                </div>
              ))}
            </div>

            {error && (
              <div role="alert" style={styles.error}>
                {error}
              </div>
            )}

            <MemberAccess
              key={selectedMember.id}
              member={selectedMember}
              workspace={workspace}
              community={community}
            />

            <div style={styles.actions}>
              <button
                type="button"
                style={styles.dangerButton}
                onClick={() => deleteMember(selectedMember)}
                disabled={saving || !canManage}
              >
                {saving ? "Removing..." : "Remove"}
              </button>

              <button
                type="button"
                style={styles.primaryButton}
                onClick={() => startEdit(selectedMember)}
                disabled={saving || !canManage}
              >
                Edit member
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT MEMBER MODAL */}

      {showForm && (
        <div
          style={styles.overlay}
          onClick={() => {
            if (!saving) setShowForm(false);
          }}
        >
          <div
            style={styles.dialog}
            role="dialog"
            aria-modal="true"
            aria-label={editingId ? "Edit member" : "Add member"}
            onClick={(event) => event.stopPropagation()}
          >
            <div style={styles.dialogHeader}>
              <div>
                <h2 style={styles.title}>
                  {editingId ? "Edit member" : "Add member"}
                </h2>

                <div style={styles.subtitle}>{community.name}</div>
              </div>

              <button
                type="button"
                style={styles.closeButton}
                onClick={() => setShowForm(false)}
                disabled={saving || !canManage}
              >
                ×
              </button>
            </div>

            {error && (
              <div style={styles.error} role="alert">
                {error}
              </div>
            )}

            <form onSubmit={saveMember}>
              <div style={styles.form}>
                {fields.map(([label, key, type, required]) => (
                  <div key={key} style={styles.field}>
                    <label
                      htmlFor={`member-${key}`}
                      style={{
                        fontSize: 12,
                        fontWeight: 600,
                      }}
                    >
                      {label}
                      {required ? " *" : ""}
                    </label>

                    <input
                      id={`member-${key}`}
                      type={type}
                      inputMode={key === "phone" ? "tel" : undefined}
                      autoComplete={key === "phone" ? "tel" : undefined}
                      pattern={key === "phone" ? PHONE_PATTERN : undefined}
                      maxLength={key === "phone" ? 16 : undefined}
                      title={key === "phone" ? "Digits only, optionally starting with +; maximum 15 digits" : undefined}
                      required={required}
                      value={form[key]}
                      style={styles.input}
                      max={key === "dateOfBirth" ? today() : undefined}
                      onChange={(event) => {
                        if (key === "phone" && !isPhoneInput(event.target.value)) return;
                        setForm((previous) => ({ ...previous, [key]: event.target.value, ...(key === "dateOfBirth" && event.target.value ? {birthdayMonth: Number(event.target.value.slice(5,7)), birthdayDay: Number(event.target.value.slice(8,10))} : {}) }));
                      }}
                    />
                  </div>
                ))}
              </div>

              <fieldset disabled={saving}><legend>Private birthday preferences</legend>
                <p>Birth year is optional. Enter month and day, or use the full date above. Visible only to authorized administrators.</p>
                <label>Birthday month<input type="number" min="1" max="12" value={form.birthdayMonth} onChange={e=>setForm({...form,birthdayMonth:e.target.value})}/></label>
                <label>Birthday day<input type="number" min="1" max="31" value={form.birthdayDay} onChange={e=>setForm({...form,birthdayDay:e.target.value})}/></label>
                <label><input type="checkbox" checked={form.birthdayConsent} onChange={e=>setForm({...form,birthdayConsent:e.target.checked})}/> Member explicitly consented to automatic birthday greetings</label>
              </fieldset>
              <div style={styles.actions}>
                <button
                  type="button"
                  style={styles.secondaryButton}
                  onClick={() => setShowForm(false)}
                  disabled={saving || !canManage}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  style={styles.primaryButton}
                  disabled={saving || !canManage}
                >
                  {saving
                    ? "Saving..."
                    : editingId
                      ? "Save changes"
                      : "Add member"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
