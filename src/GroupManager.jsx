import GroupAdminSettings from "./features/platform/GroupAdminSettings";
import { call } from "./features/messaging/api";
import { readAll } from "./data/readAll.mjs";
import { useAccess } from "./features/access/accessContext";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase";

const same = (a, b) => String(a) === String(b);

export default function GroupManager({ community, workspace }) {
  const { canManageRecords: canManage } = useAccess();
  const workspaceId = workspace?.id || community?.workspace_id;

  const [groups, setGroups] = useState([]);
  const [members, setMembers] = useState([]);
  const [memberships, setMemberships] = useState([]);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedGroupId, setSelectedGroupId] = useState(null);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDescription, setEditDescription] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [groupRoleReady, setGroupRoleReady] = useState(false);
  useEffect(() => {
    const refresh = () => setRevision((value) => value + 1);
    window.addEventListener("empleader-leadership-changed", refresh);
    window.addEventListener("empleader-members-changed", refresh);
    return () => {
      window.removeEventListener("empleader-leadership-changed", refresh);
      window.removeEventListener("empleader-members-changed", refresh);
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function loadData() {
      setLoading(true);
      setError("");
      setGroups([]);
      setMembers([]);
      setMemberships([]);
      setSelectedGroupId(null);

      if (!community?.id || !workspaceId) {
        setError("Community information is missing.");
        setLoading(false);
        return;
      }

      const [groupsResult, membersResult, membershipsResult, rolesResult] =
        await Promise.all([
          readAll(
            supabase
              .from("groups")
              .select("id, community_id, name, description")
              .eq("workspace_id", workspaceId)
              .eq("community_id", community.id)
              .is("archived_at", null)
              .order("name"),
          ),

          readAll(
            supabase
              .from("members")
              .select("id, full_name")
              .eq("workspace_id", workspaceId)
              .eq("community_id", community.id)
              .is("archived_at", null)
              .order("full_name"),
          ),

          readAll(
            supabase
              .from("group_members")
              .select("id, group_id, member_id, is_leader")
              .eq("workspace_id", workspaceId),
          ),
          readAll(
            supabase
              .from("leadership_roles")
              .select("id,name")
              .eq("workspace_id", workspaceId)
              .eq("scope", "group"),
          ),
        ]);

      if (!active) return;

      const firstError =
        groupsResult.error ||
        membersResult.error ||
        membershipsResult.error ||
        rolesResult.error;

      if (firstError) {
        setError(firstError.message);
      } else {
        const loadedGroups = groupsResult.data || [];
        const groupIds = new Set(loadedGroups.map((g) => g.id));

        setGroups(loadedGroups);
        setGroupRoleReady(
          rolesResult.data.some(
            (role) => role.name.toLowerCase() === "group leader",
          ),
        );
        setMembers(membersResult.data || []);
        setMemberships(
          (membershipsResult.data || []).filter((m) =>
            groupIds.has(m.group_id),
          ),
        );
      }

      setLoading(false);
    }

    loadData();

    return () => {
      active = false;
    };
  }, [community?.id, workspaceId, revision]);

  const selectedGroup = groups.find((g) => same(g.id, selectedGroupId));

  const filteredMembers = useMemo(() => {
    return members.filter((m) =>
      (m.full_name || "").toLowerCase().includes(search.toLowerCase()),
    );
  }, [members, search]);

  function groupMemberships(groupId) {
    return memberships.filter(
      (m) =>
        same(m.group_id, groupId) &&
        members.some((member) => same(member.id, m.member_id)),
    );
  }

  async function createGroup(event) {
    event.preventDefault();
    if (!canManage) return;

    if (!name.trim() || saving) return;

    if (!workspaceId) {
      setError("No community selected.");
      return;
    }

    setSaving(true);
    setError("");

    try {
      const { data, error: insertError } = await supabase
        .from("groups")
        .insert({
          workspace_id: workspaceId,
          community_id: community.id,
          name: name.trim(),
          description: description.trim() || null,
        })
        .select("id, community_id, name, description")
        .single();

      if (insertError) throw insertError;

      setGroups((previous) => [...previous, data]);
      setName("");
      setDescription("");
      setSelectedGroupId(data.id);

      window.dispatchEvent(new Event("empleader-groups-changed"));
    } catch (err) {
      setError(err.message || "Could not create group.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleMember(memberId) {
    if (!canManage || !groupRoleReady) return;
    if (!selectedGroup || saving) return;

    setSaving(true);
    setError("");

    try {
      const existing = memberships.find(
        (m) =>
          same(m.group_id, selectedGroup.id) && same(m.member_id, memberId),
      );

      if (existing) {
        const { data: removed, error: deleteError } = await supabase
          .from("group_members")
          .delete()
          .eq("id", existing.id)
          .eq("workspace_id", workspaceId)
          .select("id");

        if (deleteError) throw deleteError;

        if (!removed?.length)
          throw new Error(
            "Membership was not removed. Refresh and check your access.",
          );
        setMemberships((previous) =>
          previous.filter((m) => !same(m.id, existing.id)),
        );
      } else {
        const { data, error: insertError } = await supabase
          .from("group_members")
          .insert({
            workspace_id: workspaceId,
            group_id: selectedGroup.id,
            member_id: memberId,
            is_leader: false,
          })
          .select("id, group_id, member_id, is_leader")
          .single();

        if (insertError) throw insertError;

        setMemberships((previous) => [...previous, data]);
      }

      window.dispatchEvent(new Event("empleader-groups-changed"));
    } catch (err) {
      setError(err.message || "Could not update group membership.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleLeader(memberId) {
    if (!canManage || !groupRoleReady) return;
    if (!selectedGroup || saving) return;

    setSaving(true);
    setError("");

    try {
      const existing = memberships.find(
        (m) =>
          same(m.group_id, selectedGroup.id) && same(m.member_id, memberId),
      );

      if (existing) {
        const { data, error: updateError } = await supabase
          .from("group_members")
          .update({
            is_leader: !existing.is_leader,
          })
          .eq("id", existing.id)
          .eq("workspace_id", workspaceId)
          .select("id, group_id, member_id, is_leader")
          .single();

        if (updateError) throw updateError;

        setMemberships((previous) =>
          previous.map((m) => (same(m.id, existing.id) ? data : m)),
        );
      } else {
        const { data, error: insertError } = await supabase
          .from("group_members")
          .insert({
            workspace_id: workspaceId,
            group_id: selectedGroup.id,
            member_id: memberId,
            is_leader: true,
          })
          .select("id, group_id, member_id, is_leader")
          .single();

        if (insertError) throw insertError;

        setMemberships((previous) => [...previous, data]);
      }

      window.dispatchEvent(new Event("empleader-groups-changed"));
    } catch (err) {
      setError(err.message || "Could not update group leader.");
    } finally {
      setSaving(false);
    }
  }

  async function saveGroup(event) {
    event.preventDefault();
    if (!canManage || saving || !selectedGroup || !editName.trim()) return;
    setSaving(true);
    setError("");
    try {
      const { data, error } = await supabase
        .from("groups")
        .update({ name: editName.trim(), description: editDescription.trim() })
        .eq("id", selectedGroup.id)
        .eq("community_id", community.id)
        .select("id,name,description,community_id")
        .single();
      if (error) throw error;
      setGroups((previous) =>
        previous.map((group) => (group.id === data.id ? data : group)),
      );
      setEditing(false);
      window.dispatchEvent(new Event("empleader-groups-changed"));
    } catch (error) {
      setError(error.message);
    } finally {
      setSaving(false);
    }
  }

  async function removeGroup(group) {
    if (!canManage) return;
    if (saving) return;

    if (
      !window.confirm(
        `Remove ${group.name} from active groups? Membership history is retained.`,
      )
    )
      return;

    setSaving(true);
    setError("");

    try {
      await call("em_archive_group", { p_group: group.id });

      setGroups((previous) => previous.filter((g) => !same(g.id, group.id)));

      setMemberships((previous) =>
        previous.filter((m) => !same(m.group_id, group.id)),
      );

      setSelectedGroupId(null);

      window.dispatchEvent(new Event("empleader-groups-changed"));
    } catch (err) {
      setError(err.message || "Could not delete group.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="em-groups">
      <style>{`
        .em-groups{color:var(--account-text,#1d1d1f);width:100%}
        .em-groups *{box-sizing:border-box}
        .em-groups h2{font-size:21px;margin:0 0 8px}
        .em-groups p{color:var(--account-muted,#86868b);font-size:14px;line-height:1.6}
        .em-groups input,.em-groups textarea{
          width:100%;padding:13px;border:1px solid var(--account-line,#e5e5ea);
          border-radius:11px;background:var(--account-field,#f9f9fb);font:inherit;
          margin-bottom:12px
        }
        .em-groups button{cursor:pointer;font:inherit}
        .em-groups-primary{
          background:var(--em-primary,#007aff);color:var(--em-primary-ink,white);border:0;
          padding:12px 18px;border-radius:11px;
          font-size:13px;font-weight:600
        }
        .em-groups-list{display:grid;gap:10px;margin:22px 0}
        .em-groups-item{
          width:100%;text-align:left;padding:17px;
          border:1px solid var(--account-line,#e5e5ea);background:var(--account-surface,white);border-radius:13px
        }
        .em-groups-item.active{
          border-color:var(--em-focus,#007aff);background:var(--account-selected,#f4f9ff)
        }
        .em-groups-item strong{display:block;margin-bottom:6px}
        .em-groups-item small{color:var(--account-muted,#86868b)}
        .em-groups-panel{
          border-top:1px solid var(--account-line,#e5e5ea);
          padding-top:22px;margin-top:22px
        }
        .em-groups-person{
          display:flex;justify-content:space-between;
          align-items:center;gap:15px;padding:13px 0;
          border-bottom:1px solid var(--account-line,#f0f0f2)
        }
        .em-groups-person strong{font-size:14px}
        .em-groups-actions{display:flex;gap:15px;flex-wrap:wrap}
        .em-groups-actions label{
          display:flex;align-items:center;gap:6px;font-size:12px
        }
        .em-groups-actions input{width:auto;margin:0}
        .em-groups-danger{
          background:var(--account-danger-bg,#fff0ef);color:var(--account-danger-text,#d92d20);border:0;
          padding:11px 15px;border-radius:10px;margin-top:20px
        }
        .em-groups-error{
          background:var(--account-danger-bg,#fff1f0);color:var(--account-danger-text,#d92d20);
          padding:12px;border-radius:10px;margin:15px 0;
          font-size:13px
        }
        .em-groups button:disabled,
        .em-groups input:disabled{opacity:.5;cursor:not-allowed}
        @media(max-width:600px){
          .em-groups-person{
            align-items:flex-start;flex-direction:column
          }
        }
      `}</style>

      <h2>Groups Management</h2>
      <p>Create groups, organise members, and assign group leaders.</p>
      {!loading && !error && !groupRoleReady && (
        <p role="status">
          Group setup is incomplete. Ask the community owner to review the
          community configuration.
        </p>
      )}

      {error && (
        <div className="em-groups-error" role="alert">
          {error}
        </div>
      )}

      <form onSubmit={createGroup}>
        <input
          type="text"
          placeholder="Group name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          disabled={!canManage || saving || loading}
        />

        <textarea
          placeholder="Group description (optional)"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          disabled={!canManage || saving || loading}
        />

        <button
          type="submit"
          className="em-groups-primary"
          disabled={!canManage || saving || loading || !workspaceId}
        >
          {saving ? "Saving..." : "+ Create group"}
        </button>
      </form>

      {loading ? (
        <p>Loading groups and members...</p>
      ) : (
        <>
          <div className="em-groups-list">
            {groups.length === 0 && <p>No groups created yet.</p>}

            {groups.map((g) => {
              const assigned = groupMemberships(g.id);

              return (
                <button
                  key={g.id}
                  type="button"
                  className={`em-groups-item ${
                    same(selectedGroupId, g.id) ? "active" : ""
                  }`}
                  onClick={() => {
                    setSelectedGroupId(g.id);
                    setEditing(false);
                  }}
                >
                  <strong>{g.name}</strong>
                  <small>
                    {assigned.length} members ·{" "}
                    {assigned.filter((m) => m.is_leader).length} leaders
                  </small>
                </button>
              );
            })}
          </div>

          {selectedGroup && (
            <div className="em-groups-panel">
              <h2>{selectedGroup.name}</h2>
              <p>{selectedGroup.description || "No description provided."}</p>

              {canManage && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setEditing(true);
                    setEditName(selectedGroup.name);
                    setEditDescription(selectedGroup.description || "");
                  }}
                >
                  Edit group
                </button>
              )}
              {editing && (
                <form onSubmit={saveGroup}>
                  <label>
                    Group name
                    <input
                      required
                      maxLength={100}
                      value={editName}
                      onChange={(event) => setEditName(event.target.value)}
                    />
                  </label>
                  <label>
                    Description
                    <textarea
                      value={editDescription}
                      onChange={(event) =>
                        setEditDescription(event.target.value)
                      }
                    />
                  </label>
                  <button disabled={saving}>Save group</button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setEditing(false)}
                  >
                    Cancel
                  </button>
                </form>
              )}
              {canManage && <GroupAdminSettings key={`${selectedGroup.id}-${groupMemberships(selectedGroup.id).map((m) => m.id).join(",")}`} group={selectedGroup} />}
              <h3>Assign members and leaders</h3>

              <input
                type="search"
                placeholder="Search community members..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />

              {filteredMembers.length === 0 && (
                <p>No matching members found.</p>
              )}

              {filteredMembers.map((m) => {
                const membership = memberships.find(
                  (item) =>
                    same(item.group_id, selectedGroup.id) &&
                    same(item.member_id, m.id),
                );

                return (
                  <div className="em-groups-person" key={m.id}>
                    <strong>{m.full_name}</strong>

                    <div className="em-groups-actions">
                      <label>
                        <input
                          type="checkbox"
                          checked={!!membership}
                          disabled={saving || !canManage || !groupRoleReady}
                          onChange={() => toggleMember(m.id)}
                        />
                        Member
                      </label>

                      <label>
                        <input
                          type="checkbox"
                          checked={!!membership?.is_leader}
                          disabled={saving || !canManage || !groupRoleReady}
                          onChange={() => toggleLeader(m.id)}
                        />
                        Leader
                      </label>
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                className="em-groups-danger"
                disabled={saving || !canManage}
                onClick={() => removeGroup(selectedGroup)}
              >
                Remove group
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
