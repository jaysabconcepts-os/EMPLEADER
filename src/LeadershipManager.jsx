import { readAll } from "./data/readAll.mjs";
import { useAccess } from "./features/access/accessContext";
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase";

const PERMISSIONS = [
  ["view_members", "View members"],
  ["register_members", "Register members"],
  ["edit_members", "Edit members"],
  ["remove_members", "Remove members"],
  ["create_groups", "Create groups"],
  ["manage_groups", "Manage groups"],
  ["appoint_leaders", "Appoint leaders"],
  ["manage_events", "Manage events"],
  ["view_reports", "View reports"],
  ["manage_settings", "Manage settings"],
  ["manage_roles", "Manage roles"],
];

const ALL_PERMISSIONS = PERMISSIONS.map(([key]) => key);

const DEFAULT_ROLES = [
  {
    name: "Super Admin",
    description: "Full workspace administration.",
    level: 1,
    scope: "workspace",
    permissions: ALL_PERMISSIONS,
    is_system: true,
  },
  {
    name: "Community Admin",
    description: "Manages a community and its leadership.",
    level: 2,
    scope: "community",
    permissions: ALL_PERMISSIONS.filter(
      (permission) => permission !== "manage_settings"
    ),
    is_system: true,
  },
  {
    name: "Deputy Leader",
    description: "Supports community leadership.",
    level: 3,
    scope: "community",
    permissions: [
      "view_members",
      "register_members",
      "edit_members",
      "create_groups",
      "manage_groups",
      "manage_events",
      "view_reports",
    ],
    is_system: true,
  },
  {
    name: "Group Leader",
    description: "Manages assigned groups.",
    level: 4,
    scope: "group",
    permissions: [
      "view_members",
      "register_members",
      "edit_members",
      "manage_groups",
      "manage_events",
      "view_reports",
    ],
    is_system: true,
  },
  {
    name: "Secretary",
    description: "Maintains records and documentation.",
    level: 5,
    scope: "community",
    permissions: [
      "view_members",
      "register_members",
      "edit_members",
      "manage_events",
      "view_reports",
    ],
    is_system: true,
  },
  {
    name: "Member",
    description: "Standard community participation.",
    level: 6,
    scope: "community",
    permissions: [],
    is_system: true,
  },
];

function today() {
  const date = new Date();

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function emptyRole() {
  return {
    name: "",
    description: "",
    level: 4,
    scope: "community",
    permissions: [],
  };
}

function emptyAppointment() {
  return {
    memberId: "",
    roleId: "",
    groupId: "",
    startDate: today(),
    endDate: "",
    status: "active",
    reportsTo: "",
    notes: "",
  };
}

function formatDate(value) {
  if (!value) return "Not specified";

  const date = String(value).slice(0, 10);
  const parts = date.split("-");

  if (parts.length !== 3) return date;

  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function getInitials(value) {
  return String(value || "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0] || "")
    .join("")
    .toUpperCase();
}

function same(a, b) {
  return String(a) === String(b);
}

function normaliseAppointment(row) {
  return {
    id: row.id,
    memberId: row.member_id,
    roleId: row.role_id,
    groupId: row.group_id || "",
    startDate: row.start_date || "",
    endDate: row.end_date || "",
    status: row.status || "active",
    reportsTo: row.reports_to || "",
    notes: row.notes || "",
    appointedAt: row.appointed_at,
  };
}

export default function LeadershipManager({ community, workspace }) {
  const { canManageRecords: canManage } = useAccess();
  const workspaceId =
    workspace?.id || community?.workspace_id || community?.workspaceId;

  const communityId = community?.id;

  const [roles, setRoles] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [members, setMembers] = useState([]);
  const [groups, setGroups] = useState([]);

  const [activeTab, setActiveTab] = useState("directory");

  const [showRoleForm, setShowRoleForm] = useState(false);
  const [editingRoleId, setEditingRoleId] = useState(null);
  const [roleForm, setRoleForm] = useState(emptyRole);

  const [showAppointmentForm, setShowAppointmentForm] = useState(false);
  const [editingAppointmentId, setEditingAppointmentId] = useState(null);
  const [appointmentForm, setAppointmentForm] =
    useState(emptyAppointment);

  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    if (!workspaceId || !communityId) {
      setRoles([]);
      setAppointments([]);
      setMembers([]);
      setGroups([]);
      setError("Workspace or community information is missing.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const [
        rolesResult,
        membersResult,
        groupsResult,
        appointmentsResult,
      ] = await Promise.all([
        readAll(supabase
          .from("leadership_roles")
          .select("*")
          .eq("workspace_id", workspaceId)
          .order("level")),

        readAll(supabase
          .from("members")
          .select("id, full_name, community_id")
          .eq("workspace_id", workspaceId)
          .eq("community_id", communityId)
          .order("full_name")),

        readAll(supabase
          .from("groups")
          .select("id, name, community_id")
          .eq("workspace_id", workspaceId)
          .eq("community_id", communityId)
          .order("name")),

        readAll(supabase
          .from("leadership_appointments")
          .select("*")
          .eq("workspace_id", workspaceId)
          .order("appointed_at", { ascending: false })),
      ]);

      const firstError =
        rolesResult.error ||
        membersResult.error ||
        groupsResult.error ||
        appointmentsResult.error;

      if (firstError) throw firstError;

      const loadedMembers = membersResult.data || [];
      const loadedGroups = groupsResult.data || [];

      const memberIds = new Set(
        loadedMembers.map((member) => member.id)
      );

      const groupIds = new Set(
        loadedGroups.map((group) => group.id)
      );

      setRoles(rolesResult.data || []);
      setMembers(loadedMembers);
      setGroups(loadedGroups);

      // The appointments table has workspace_id but no
      // community_id. Limit the directory to this community.
      setAppointments(
        (appointmentsResult.data || [])
          .filter((appointment) => {
            return (
              memberIds.has(appointment.member_id) &&
              (!appointment.group_id ||
                groupIds.has(appointment.group_id))
            );
          })
          .map(normaliseAppointment)
      );
    } catch (err) {
      setError(err.message || "Unable to load leadership information.");
    } finally {
      setLoading(false);
    }
  }, [workspaceId, communityId]);

  useEffect(() => {
    void Promise.resolve().then(() => loadData());
  }, [loadData]);

  useEffect(() => {
    const refresh = () => loadData();

    window.addEventListener("empleader-members-changed", refresh);
    window.addEventListener("empleader-groups-changed", refresh);
    window.addEventListener("empleader-leadership-changed", refresh);

    return () => {
      window.removeEventListener("empleader-members-changed", refresh);
      window.removeEventListener("empleader-groups-changed", refresh);
      window.removeEventListener("empleader-leadership-changed", refresh);
    };
  }, [loadData]);

  const sortedRoles = useMemo(() => {
    return [...roles].sort(
      (a, b) => Number(a.level) - Number(b.level)
    );
  }, [roles]);

  const activeAppointments = appointments.filter(
    (appointment) => appointment.status === "active"
  );

  const uniqueLeaders = new Set(
    activeAppointments.map((appointment) => appointment.memberId)
  ).size;

  const getMember = (id) =>
    members.find((member) => same(member.id, id));

  const getRole = (id) =>
    roles.find((role) => same(role.id, id));

  const getGroup = (id) =>
    groups.find((group) => same(group.id, id));

  const filteredAppointments = appointments.filter((appointment) => {
    const member = getMember(appointment.memberId);
    const role = getRole(appointment.roleId);
    const group = getGroup(appointment.groupId);

    return [
      member?.full_name,
      role?.name,
      group?.name,
      appointment.status,
    ]
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase());
  });

  async function runSave(action) {
    if (!canManage) return;
    if (saving) return false;

    setSaving(true);
    setError("");

    try {
      await action();
      // Refresh this panel and the related member/group/analytics panels.
      window.dispatchEvent(new Event('empleader-leadership-changed'));

      return true;
    } catch (err) {
      setError(err.message || "Unable to save changes.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  function startCreateRole() {
    if (!canManage) return;
    setEditingRoleId(null);
    setRoleForm(emptyRole());
    setError("");
    setShowRoleForm(true);
  }

  function startEditRole(role) {
    if (!canManage) return;
    setEditingRoleId(role.id);

    setRoleForm({
      name: role.name,
      description: role.description || "",
      level: role.level,
      scope: role.scope,
      permissions: [...(role.permissions || [])],
    });

    setError("");
    setShowRoleForm(true);
  }

  function togglePermission(permission) {
    setRoleForm((previous) => ({
      ...previous,
      permissions: previous.permissions.includes(permission)
        ? previous.permissions.filter((item) => item !== permission)
        : [...previous.permissions, permission],
    }));
  }

  async function saveRole(event) {
    event.preventDefault();

    const roleName = roleForm.name.trim();

    if (!roleName) {
      setError("Enter a role name.");
      return;
    }

    if (
      roles.some(
        (role) =>
          role.name.toLowerCase() === roleName.toLowerCase() &&
          !same(role.id, editingRoleId)
      )
    ) {
      setError("A role with this name already exists.");
      return;
    }

    const values = {
      name: roleName,
      description: roleForm.description.trim(),
      level: Number(roleForm.level),
      scope: roleForm.scope,
      permissions: roleForm.permissions,
    };

    const success = await runSave(async () => {
      if (editingRoleId) {
        const { data, error: updateError } = await supabase
          .from("leadership_roles")
          .update(values)
          .eq("id", editingRoleId)
          .eq("workspace_id", workspaceId)
          .select("id");

        if (updateError) throw updateError;

        if (!data?.length) {
          throw new Error("Role could not be updated.");
        }
      } else {
        const { error: insertError } = await supabase
          .from("leadership_roles")
          .insert({
            workspace_id: workspaceId,
            ...values,
            is_system: false,
          });

        if (insertError) throw insertError;
      }
    });

    if (success) setShowRoleForm(false);
  }

  async function deleteRole(role) {
    if (role.is_system) {
      setError("Default roles cannot be deleted.");
      return;
    }

    if (appointments.some((item) => same(item.roleId, role.id))) {
      setError(
        "This role has appointments. Preserve or reassign those appointments before deleting it."
      );
      return;
    }

    if (!window.confirm(`Delete the role "${role.name}"?`)) return;

    await runSave(async () => {
      const { data, error: deleteError } = await supabase
        .from("leadership_roles")
        .delete()
        .eq("id", role.id)
        .eq("workspace_id", workspaceId)
        .eq("is_system", false)
        .select("id");

      if (deleteError) throw deleteError;

      if (!data?.length) {
        throw new Error("Role could not be deleted.");
      }
    });
  }

  function startAppointment() {
    if (!canManage) return;
    setEditingAppointmentId(null);
    setAppointmentForm(emptyAppointment());
    setError("");
    setShowAppointmentForm(true);
  }

  function startEditAppointment(appointment) {
    if (!canManage) return;
    setEditingAppointmentId(appointment.id);

    setAppointmentForm({
      memberId: appointment.memberId,
      roleId: appointment.roleId,
      groupId: appointment.groupId || "",
      startDate: appointment.startDate || today(),
      endDate: appointment.endDate || "",
      status: appointment.status,
      reportsTo: appointment.reportsTo || "",
      notes: appointment.notes || "",
    });

    setError("");
    setShowAppointmentForm(true);
  }

  async function saveAppointment(event) {
    event.preventDefault();

    const form = appointmentForm;
    const selectedRole = getRole(form.roleId);

    if (!getMember(form.memberId) || !selectedRole) {
      setError("Select a valid community member and leadership role.");
      return;
    }

    if (selectedRole.scope === "group" && !getGroup(form.groupId)) {
      setError("Select a valid group for this leadership role.");
      return;
    }

    if (
      form.endDate &&
      form.startDate &&
      form.endDate < form.startDate
    ) {
      setError("End date cannot be before start date.");
      return;
    }

    if (form.reportsTo && same(form.reportsTo, form.memberId)) {
      setError("A leader cannot report to themselves.");
      return;
    }

    if (form.reportsTo && !getMember(form.reportsTo)) {
      setError("Select a valid supervisor.");
      return;
    }

    const values = {
      member_id: form.memberId,
      role_id: form.roleId,
      group_id:
        selectedRole.scope === "group" ? form.groupId : null,
      start_date: form.startDate || null,
      end_date: form.endDate || null,
      status: form.status,
      reports_to: form.reportsTo || null,
      notes: form.notes.trim() || null,
    };

    const success = await runSave(async () => {
      if (editingAppointmentId) {
        const { data, error: updateError } = await supabase
          .from("leadership_appointments")
          .update(values)
          .eq("id", editingAppointmentId)
          .eq("workspace_id", workspaceId)
          .select("id");

        if (updateError) throw updateError;

        if (!data?.length) {
          throw new Error("Appointment could not be updated.");
        }
      } else {
        const { error: insertError } = await supabase
          .from("leadership_appointments")
          .insert({
            workspace_id: workspaceId,
            ...values,
          });

        if (insertError) throw insertError;
      }
    });

    if (success) {
      setShowAppointmentForm(false);
    }
  }

  async function completeAppointment(appointment) {
    const member = getMember(appointment.memberId);

    if (
      !window.confirm(
        `Complete the leadership appointment for ${
          member?.full_name || "this member"
        }? The appointment history will be preserved.`
      )
    ) {
      return;
    }

    await runSave(async () => {
      const { data, error: updateError } = await supabase
        .from("leadership_appointments")
        .update({
          status: "completed",
          end_date: appointment.endDate || today(),
        })
        .eq("id", appointment.id)
        .eq("workspace_id", workspaceId)
        .select("id");

      if (updateError) throw updateError;

      if (!data?.length) {
        throw new Error("Appointment could not be completed.");
      }
    });
  }

  // Default roles are created only when explicitly requested.
  // Existing roles are never replaced or deleted.
  async function installDefaultRoles() {
    if (!canManage) return;
    if (!workspaceId) {
      setError("No workspace selected.");
      return;
    }

    const missing = DEFAULT_ROLES.filter(
      (definition) =>
        !roles.some(
          (role) =>
            role.name.toLowerCase() ===
            definition.name.toLowerCase()
        )
    );

    if (!missing.length) {
      window.alert("All six default leadership roles already exist.");
      return;
    }

    if (
      !window.confirm(
        `Create ${missing.length} missing default leadership role(s)?`
      )
    ) {
      return;
    }

    await runSave(async () => {
      // Recheck before insertion to avoid overwriting existing roles.
      const { data: existing, error: readError } = await readAll(supabase
        .from("leadership_roles")
        .select("name")
        .eq("workspace_id", workspaceId));

      if (readError) throw readError;

      const existingNames = new Set(
        (existing || []).map((role) => role.name.toLowerCase())
      );

      const toInsert = DEFAULT_ROLES.filter(
        (role) => !existingNames.has(role.name.toLowerCase())
      ).map((role) => ({
        ...role,
        workspace_id: workspaceId,
      }));

      if (!toInsert.length) return;

      const { error: insertError } = await supabase
        .from("leadership_roles")
        .insert(toInsert);

      if (insertError) throw insertError;
    });
  }

  return (
    <section className="em-leadership">
      <style>{`
        .em-leadership{
          width:100%;
          min-width:0;
          color:#1d1d1f;
        }

        .em-leadership *{
          box-sizing:border-box;
        }

        .em-leadership button,
        .em-leadership input,
        .em-leadership select,
        .em-leadership textarea{
          font:inherit;
        }

        .em-leadership button{
          cursor:pointer;
        }

        .em-leadership button:disabled{
          opacity:.5;
          cursor:not-allowed;
        }

        .em-leadership-header{
          display:flex;
          justify-content:space-between;
          align-items:flex-start;
          flex-wrap:wrap;
          gap:15px;
          margin-bottom:24px;
        }

        .em-leadership-header h2{
          font-size:22px;
          letter-spacing:-.6px;
          margin:0 0 6px;
        }

        .em-leadership-muted{
          font-size:13px;
          color:#86868b;
          line-height:1.6;
        }

        .em-leadership-primary{
          background:#007aff;
          color:white;
          border:0;
          border-radius:11px;
          padding:12px 17px;
          font-size:13px;
          font-weight:600;
        }

        .em-leadership-secondary{
          background:#f2f2f7;
          color:#1d1d1f;
          border:0;
          border-radius:10px;
          padding:10px 14px;
          font-size:12px;
        }

        .em-leadership-danger{
          background:#fff0ef;
          color:#d92d20;
          border:0;
          border-radius:10px;
          padding:10px 14px;
          font-size:12px;
        }

        .em-leadership-stats{
          display:grid;
          grid-template-columns:repeat(3,minmax(0,1fr));
          gap:12px;
          margin-bottom:25px;
        }

        .em-leadership-stat{
          background:#f9f9fb;
          border:1px solid #eeeef1;
          border-radius:15px;
          padding:18px;
        }

        .em-leadership-stat strong{
          display:block;
          font-size:28px;
          letter-spacing:-1px;
          margin-bottom:6px;
        }

        .em-leadership-stat span{
          color:#86868b;
          font-size:12px;
        }

        .em-leadership-tabs{
          display:flex;
          gap:6px;
          border-bottom:1px solid #e5e5ea;
          margin-bottom:22px;
          overflow-x:auto;
        }

        .em-leadership-tab{
          background:transparent;
          border:0;
          border-bottom:2px solid transparent;
          padding:12px 16px;
          color:#86868b;
          white-space:nowrap;
          font-size:13px;
          font-weight:600;
        }

        .em-leadership-tab.active{
          color:#007aff;
          border-bottom-color:#007aff;
        }

        .em-leadership-toolbar{
          display:flex;
          justify-content:space-between;
          align-items:center;
          flex-wrap:wrap;
          gap:12px;
          margin-bottom:17px;
        }

        .em-leadership-search{
          width:100%;
          max-width:350px;
          padding:12px 14px;
          border:1px solid #e5e5ea;
          border-radius:11px;
          background:#f9f9fb;
          outline:none;
          font-size:13px;
        }

        .em-leadership-list{
          display:grid;
          gap:12px;
        }

        .em-leadership-card{
          border:1px solid #e5e5ea;
          border-radius:15px;
          padding:17px;
          background:white;
        }

        .em-leadership-card-top{
          display:flex;
          align-items:flex-start;
          justify-content:space-between;
          gap:15px;
          flex-wrap:wrap;
        }

        .em-leadership-person{
          display:flex;
          align-items:center;
          gap:12px;
          min-width:0;
        }

        .em-leadership-avatar{
          width:43px;
          height:43px;
          border-radius:13px;
          display:grid;
          place-items:center;
          flex-shrink:0;
          background:#e8f1ff;
          color:#007aff;
          font-size:13px;
          font-weight:700;
        }

        .em-leadership-person strong{
          display:block;
          font-size:14px;
          margin-bottom:5px;
        }

        .em-leadership-person small{
          color:#86868b;
          font-size:12px;
        }

        .em-leadership-badge{
          display:inline-block;
          border-radius:7px;
          background:#e8f1ff;
          color:#007aff;
          padding:5px 9px;
          font-size:11px;
          font-weight:600;
        }

        .em-leadership-badge.active{
          background:#e9f8ee;
          color:#218447;
        }

        .em-leadership-badge.pending{
          background:#fff5e3;
          color:#a96500;
        }

        .em-leadership-badge.completed{
          background:#f2f2f7;
          color:#636366;
        }

        .em-leadership-meta{
          display:flex;
          flex-wrap:wrap;
          gap:9px 20px;
          margin:14px 0;
          color:#86868b;
          font-size:12px;
        }

        .em-leadership-actions{
          display:flex;
          flex-wrap:wrap;
          gap:8px;
          margin-top:15px;
        }

        .em-leadership-empty{
          text-align:center;
          padding:35px 15px;
          color:#86868b;
          font-size:13px;
        }

        .em-leadership-role-name{
          font-size:15px;
          font-weight:650;
          margin-bottom:7px;
        }

        .em-leadership-permission-list{
          display:flex;
          flex-wrap:wrap;
          gap:6px;
          margin-top:13px;
        }

        .em-leadership-permission-chip{
          padding:5px 8px;
          border-radius:7px;
          background:#f2f2f7;
          color:#636366;
          font-size:11px;
        }

        .em-leadership-overlay{
          position:fixed;
          inset:0;
          z-index:10000;
          display:flex;
          align-items:center;
          justify-content:center;
          padding:16px;
          background:rgba(15,23,42,.42);
          backdrop-filter:blur(10px);
        }

        .em-leadership-dialog{
          width:100%;
          max-width:570px;
          max-height:90dvh;
          overflow-y:auto;
          padding:27px;
          border-radius:22px;
          background:white;
          box-shadow:0 24px 80px rgba(0,0,0,.16);
        }

        .em-leadership-dialog-head{
          display:flex;
          justify-content:space-between;
          align-items:flex-start;
          gap:12px;
          margin-bottom:22px;
        }

        .em-leadership-dialog-head h2{
          font-size:22px;
          margin:0;
        }

        .em-leadership-close{
          border:0;
          border-radius:50%;
          background:#f2f2f7;
          width:33px;
          height:33px;
          font-size:19px;
        }

        .em-leadership-form{
          display:grid;
          grid-template-columns:1fr 1fr;
          gap:15px;
        }

        .em-leadership-field{
          display:flex;
          flex-direction:column;
          gap:7px;
          min-width:0;
        }

        .em-leadership-field.full{
          grid-column:1/-1;
        }

        .em-leadership-field label{
          font-size:12px;
          font-weight:600;
        }

        .em-leadership-field input,
        .em-leadership-field select,
        .em-leadership-field textarea{
          width:100%;
          border:1px solid #e5e5ea;
          border-radius:11px;
          padding:12px;
          background:#f9f9fb;
          font-size:13px;
          outline:none;
        }

        .em-leadership-field textarea{
          resize:vertical;
        }

        .em-leadership-checkbox-grid{
          display:grid;
          grid-template-columns:1fr 1fr;
          gap:11px;
          margin-top:10px;
        }

        .em-leadership-checkbox{
          display:flex;
          align-items:center;
          gap:9px;
          font-size:12px;
          color:#3a3a3c;
        }

        .em-leadership-checkbox input{
          width:auto;
          margin:0;
          accent-color:#007aff;
        }

        .em-leadership-form-actions{
          grid-column:1/-1;
          display:flex;
          justify-content:flex-end;
          gap:10px;
          margin-top:10px;
        }

        .em-leadership-error{
          background:#fff1f0;
          color:#d92d20;
          padding:12px;
          border-radius:10px;
          font-size:12px;
          margin-bottom:15px;
        }

        @media(max-width:600px){
          .em-leadership-stats{
            gap:8px;
          }

          .em-leadership-stat{
            padding:12px;
          }

          .em-leadership-stat strong{
            font-size:23px;
          }

          .em-leadership-dialog{
            padding:20px;
          }

          .em-leadership-form{
            grid-template-columns:1fr;
          }

          .em-leadership-checkbox-grid{
            grid-template-columns:1fr;
          }
        }
      `}</style>

      <div className="em-leadership-header">
        <div>
          <h2>Leadership Management</h2>
          <p className="em-leadership-muted">
            Manage leadership positions, responsibilities, and
            appointments in {community?.name || "your community"}.
          </p>
        </div>

        <button
          className="em-leadership-primary"
          type="button"
          onClick={startAppointment}
          disabled={!canManage || loading || saving || roles.length === 0}
        >
          + Appoint leader
        </button>
      </div>

      {error && (
        <div className="em-leadership-error" role="alert">
          {error}
        </div>
      )}

      {loading && (
        <p className="em-leadership-muted">
          Loading leadership information...
        </p>
      )}

      {!loading && (
        <>
          <div className="em-leadership-stats">
            <div className="em-leadership-stat">
              <strong>{uniqueLeaders}</strong>
              <span>Active leaders</span>
            </div>

            <div className="em-leadership-stat">
              <strong>{activeAppointments.length}</strong>
              <span>Active appointments</span>
            </div>

            <div className="em-leadership-stat">
              <strong>{roles.length}</strong>
              <span>Available roles</span>
            </div>
          </div>

          <div className="em-leadership-tabs">
            <button
              type="button"
              className={`em-leadership-tab ${
                activeTab === "directory" ? "active" : ""
              }`}
              onClick={() => setActiveTab("directory")}
            >
              Leadership Directory
            </button>

            <button
              type="button"
              className={`em-leadership-tab ${
                activeTab === "roles" ? "active" : ""
              }`}
              onClick={() => setActiveTab("roles")}
            >
              Roles & Permissions
            </button>
          </div>

          {activeTab === "directory" && (
            <>
              <div className="em-leadership-toolbar">
                <input
                  className="em-leadership-search"
                  type="search"
                  placeholder="Search leaders or positions..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>

              <div className="em-leadership-list">
                {filteredAppointments.length === 0 ? (
                  <div className="em-leadership-empty">
                    No leadership appointments found.
                  </div>
                ) : (
                  filteredAppointments.map((appointment) => {
                    const member = getMember(appointment.memberId);
                    const role = getRole(appointment.roleId);
                    const group = getGroup(appointment.groupId);
                    const supervisor = getMember(appointment.reportsTo);

                    return (
                      <div
                        className="em-leadership-card"
                        key={appointment.id}
                      >
                        <div className="em-leadership-card-top">
                          <div className="em-leadership-person">
                            <div className="em-leadership-avatar">
                              {getInitials(member?.full_name)}
                            </div>

                            <div>
                              <strong>
                                {member?.full_name || "Member unavailable"}
                              </strong>
                              <small>{role?.name || "Unknown role"}</small>
                            </div>
                          </div>

                          <span
                            className={`em-leadership-badge ${
                              appointment.status
                            }`}
                          >
                            {appointment.status}
                          </span>
                        </div>

                        <div className="em-leadership-meta">
                          <span>
                            Scope:{" "}
                            {group?.name || role?.scope || "Community"}
                          </span>

                          <span>
                            Started: {formatDate(appointment.startDate)}
                          </span>

                          {appointment.endDate && (
                            <span>
                              Ends: {formatDate(appointment.endDate)}
                            </span>
                          )}

                          {supervisor && (
                            <span>
                              Reports to: {supervisor.full_name}
                            </span>
                          )}
                        </div>

                        {appointment.notes && (
                          <p className="em-leadership-muted">
                            {appointment.notes}
                          </p>
                        )}

                        <div className="em-leadership-actions">
                          <button
                            type="button"
                            className="em-leadership-secondary"
                            disabled={saving || !canManage}
                            onClick={() =>
                              startEditAppointment(appointment)
                            }
                          >
                            Edit appointment
                          </button>

                          {appointment.status !== "completed" && (
                            <button
                              type="button"
                              className="em-leadership-danger"
                              disabled={saving || !canManage}
                              onClick={() =>
                                completeAppointment(appointment)
                              }
                            >
                              Complete appointment
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}

          {activeTab === "roles" && (
            <>
              <div className="em-leadership-toolbar">
                <div className="em-leadership-muted">
                  Create and customize leadership positions.
                </div>

                <div className="em-leadership-actions">
                  <button
                    type="button"
                    className="em-leadership-secondary"
                    disabled={saving || !canManage}
                    onClick={installDefaultRoles}
                  >
                    Install default roles
                  </button>

                  <button disabled={!canManage}
                    className="em-leadership-primary"
                    type="button"
                    onClick={startCreateRole}
                  >
                    + Create role
                  </button>
                </div>
              </div>

              <div className="em-leadership-list">
                {sortedRoles.length === 0 && (
                  <div className="em-leadership-empty">
                    No leadership roles found. Install the default roles
                    or create a new role.
                  </div>
                )}

                {sortedRoles.map((role) => (
                  <div className="em-leadership-card" key={role.id}>
                    <div className="em-leadership-card-top">
                      <div>
                        <div className="em-leadership-role-name">
                          {role.name}
                        </div>

                        <div className="em-leadership-muted">
                          {role.description}
                        </div>
                      </div>

                      <span className="em-leadership-badge">
                        Level {role.level}
                      </span>
                    </div>

                    <div className="em-leadership-meta">
                      <span>Scope: {role.scope}</span>
                      <span>
                        {(role.permissions || []).length} permissions
                      </span>
                      {role.is_system && <span>Default role</span>}
                    </div>

                    <div className="em-leadership-permission-list">
                      {(role.permissions || []).map((permission) => {
                        const definition = PERMISSIONS.find(
                          ([key]) => key === permission
                        );

                        return (
                          <span
                            className="em-leadership-permission-chip"
                            key={permission}
                          >
                            {definition?.[1] || permission}
                          </span>
                        );
                      })}
                    </div>

                    <div className="em-leadership-actions">
                      <button
                        type="button"
                        className="em-leadership-secondary"
                        disabled={!canManage} onClick={() => startEditRole(role)}
                      >
                        Edit role
                      </button>

                      {!role.is_system && (
                        <button
                          type="button"
                          className="em-leadership-danger"
                          disabled={saving || !canManage}
                          onClick={() => deleteRole(role)}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {showRoleForm && (
        <div
          className="em-leadership-overlay"
          onClick={() => !saving && setShowRoleForm(false)}
        >
          <div
            className="em-leadership-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Leadership role"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="em-leadership-dialog-head">
              <h2>
                {editingRoleId
                  ? "Edit leadership role"
                  : "Create leadership role"}
              </h2>

              <button
                className="em-leadership-close"
                type="button"
                disabled={saving}
                onClick={() => setShowRoleForm(false)}
              >
                ×
              </button>
            </div>

            <form
              className="em-leadership-form"
              onSubmit={saveRole}
            >
              {error && (
                <div
                  className="em-leadership-error"
                  style={{ gridColumn: "1/-1" }}
                >
                  {error}
                </div>
              )}

              <div className="em-leadership-field full">
                <label>Role name</label>
                <input
                  type="text"
                  value={roleForm.name}
                  onChange={(event) =>
                    setRoleForm({
                      ...roleForm,
                      name: event.target.value,
                    })
                  }
                  placeholder="e.g. Youth President"
                  required
                />
              </div>

              <div className="em-leadership-field full">
                <label>Description</label>
                <textarea
                  rows={3}
                  value={roleForm.description}
                  onChange={(event) =>
                    setRoleForm({
                      ...roleForm,
                      description: event.target.value,
                    })
                  }
                  placeholder="Describe this leadership role"
                />
              </div>

              <div className="em-leadership-field">
                <label>Leadership level</label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={roleForm.level}
                  onChange={(event) =>
                    setRoleForm({
                      ...roleForm,
                      level: event.target.value,
                    })
                  }
                  required
                />
              </div>

              <div className="em-leadership-field">
                <label>Permission scope</label>
                <select
                  value={roleForm.scope}
                  onChange={(event) =>
                    setRoleForm({
                      ...roleForm,
                      scope: event.target.value,
                    })
                  }
                >
                  <option value="workspace">Entire workspace</option>
                  <option value="community">Community</option>
                  <option value="group">Specific group</option>
                </select>
              </div>

              <div className="em-leadership-field full">
                <label>Permissions</label>

                <div className="em-leadership-checkbox-grid">
                  {PERMISSIONS.map(([key, label]) => (
                    <label
                      className="em-leadership-checkbox"
                      key={key}
                    >
                      <input
                        type="checkbox"
                        checked={roleForm.permissions.includes(key)}
                        onChange={() => togglePermission(key)}
                      />
                      {label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="em-leadership-form-actions">
                <button
                  type="button"
                  className="em-leadership-secondary"
                  disabled={saving}
                  onClick={() => setShowRoleForm(false)}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="em-leadership-primary"
                  disabled={saving || !canManage}
                >
                  {saving ? "Saving..." : "Save role"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showAppointmentForm && (
        <div
          className="em-leadership-overlay"
          onClick={() => !saving && setShowAppointmentForm(false)}
        >
          <div
            className="em-leadership-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Leadership appointment"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="em-leadership-dialog-head">
              <h2>
                {editingAppointmentId
                  ? "Edit appointment"
                  : "Appoint a leader"}
              </h2>

              <button
                className="em-leadership-close"
                type="button"
                disabled={saving}
                onClick={() => setShowAppointmentForm(false)}
              >
                ×
              </button>
            </div>

            <form
              className="em-leadership-form"
              onSubmit={saveAppointment}
            >
              {error && (
                <div
                  className="em-leadership-error"
                  style={{ gridColumn: "1/-1" }}
                >
                  {error}
                </div>
              )}

              <div className="em-leadership-field full">
                <label>Select member</label>
                <select
                  value={appointmentForm.memberId}
                  required
                  onChange={(event) =>
                    setAppointmentForm({
                      ...appointmentForm,
                      memberId: event.target.value,
                      reportsTo:
                        appointmentForm.reportsTo === event.target.value
                          ? ""
                          : appointmentForm.reportsTo,
                    })
                  }
                >
                  <option value="">Choose a member</option>

                  {members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="em-leadership-field full">
                <label>Leadership role</label>
                <select
                  value={appointmentForm.roleId}
                  required
                  onChange={(event) =>
                    setAppointmentForm({
                      ...appointmentForm,
                      roleId: event.target.value,
                      groupId: "",
                    })
                  }
                >
                  <option value="">Choose a role</option>

                  {sortedRoles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.name}
                    </option>
                  ))}
                </select>
              </div>

              {getRole(appointmentForm.roleId)?.scope === "group" && (
                <div className="em-leadership-field full">
                  <label>Assigned group</label>
                  <select
                    value={appointmentForm.groupId}
                    required
                    onChange={(event) =>
                      setAppointmentForm({
                        ...appointmentForm,
                        groupId: event.target.value,
                      })
                    }
                  >
                    <option value="">Select a group</option>

                    {groups.map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="em-leadership-field">
                <label>Start date</label>
                <input
                  type="date"
                  value={appointmentForm.startDate}
                  required
                  onChange={(event) =>
                    setAppointmentForm({
                      ...appointmentForm,
                      startDate: event.target.value,
                    })
                  }
                />
              </div>

              <div className="em-leadership-field">
                <label>End date (optional)</label>
                <input
                  type="date"
                  value={appointmentForm.endDate}
                  onChange={(event) =>
                    setAppointmentForm({
                      ...appointmentForm,
                      endDate: event.target.value,
                    })
                  }
                />
              </div>

              <div className="em-leadership-field">
                <label>Appointment status</label>
                <select
                  value={appointmentForm.status}
                  onChange={(event) =>
                    setAppointmentForm({
                      ...appointmentForm,
                      status: event.target.value,
                    })
                  }
                >
                  <option value="active">Active</option>
                  <option value="pending">Pending</option>
                  <option value="completed">Completed</option>
                </select>
              </div>

              <div className="em-leadership-field">
                <label>Reports to (optional)</label>
                <select
                  value={appointmentForm.reportsTo}
                  onChange={(event) =>
                    setAppointmentForm({
                      ...appointmentForm,
                      reportsTo: event.target.value,
                    })
                  }
                >
                  <option value="">No supervisor</option>

                  {members
                    .filter(
                      (member) =>
                        !same(member.id, appointmentForm.memberId)
                    )
                    .map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.full_name}
                      </option>
                    ))}
                </select>
              </div>

              <div className="em-leadership-field full">
                <label>Appointment notes</label>
                <textarea
                  rows={3}
                  value={appointmentForm.notes}
                  onChange={(event) =>
                    setAppointmentForm({
                      ...appointmentForm,
                      notes: event.target.value,
                    })
                  }
                  placeholder="Responsibilities or additional notes"
                />
              </div>

              <div className="em-leadership-form-actions">
                <button
                  type="button"
                  className="em-leadership-secondary"
                  disabled={saving}
                  onClick={() => setShowAppointmentForm(false)}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="em-leadership-primary"
                  disabled={saving || !canManage}
                >
                  {saving ? "Saving..." : "Save appointment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
