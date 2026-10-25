const GROUPS_KEY = "empleader_groups";
const APPOINTMENTS_KEY = "empleader_leadership_appointments";
const ROLES_KEY = "empleader_leadership_roles";
export function loadItems(key) { try { const v = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; } }
export const sameId = (a,b) => String(a) === String(b);
export function isGroupRole(role) { return role?.scope === "group"; }
export function activeGroupAppointments(appointments = loadItems(APPOINTMENTS_KEY), roles = loadItems(ROLES_KEY)) {
  return appointments.filter(a => a.status === "active" && a.groupId && roles.some(r => sameId(r.id,a.roleId) && isGroupRole(r)));
}
export function reconcileGroupsFromAppointments(appointments, roles) {
  const groups = loadItems(GROUPS_KEY);
  const groupRoles = roles.filter(isGroupRole);
  const next = groups.map(group => {
    const assigned = appointments.filter(a => a.status === "active" && sameId(a.groupId,group.id) && groupRoles.some(r => sameId(r.id,a.roleId))).map(a => a.memberId);
    const unique = [...new Set(assigned.map(String))];
    const leaderIds = unique;
    const memberIds = [...new Set([...(group.memberIds || []).map(String),...leaderIds])];
    return {...group,leaderIds,memberIds};
  });
  if (JSON.stringify(next) !== JSON.stringify(groups)) {
    localStorage.setItem(GROUPS_KEY,JSON.stringify(next));
    window.dispatchEvent(new Event("empleader-groups-changed"));
  }
}
export function syncGroupLeaderAppointments(groupId, communityId, leaderIds) {
  const appointments = loadItems(APPOINTMENTS_KEY);
  const roles = loadItems(ROLES_KEY);
  const groupRole = roles.find(r => r.id === "group-leader") || roles.find(isGroupRole);
  if (!groupRole) return;
  const desired = new Set(leaderIds.map(String));
  const updated = appointments.map(a => {
    if (sameId(a.groupId,groupId) && sameId(a.roleId,groupRole.id) && a.status === "active" && !desired.has(String(a.memberId))) return {...a,status:"completed"};
    return a;
  });
  for (const id of desired) {
    if (!updated.some(a => sameId(a.groupId,groupId) && sameId(a.memberId,id) && sameId(a.roleId,groupRole.id) && a.status === "active")) {
      updated.push({id:`appointment-${Date.now()}-${Math.random().toString(36).slice(2,9)}`,communityId,memberId:id,roleId:groupRole.id,groupId,startDate:new Date().toLocaleDateString("en-CA"),endDate:"",status:"active",reportsTo:"",notes:"",createdAt:new Date().toISOString()});
    }
  }
  if (JSON.stringify(updated) !== JSON.stringify(appointments)) {
    localStorage.setItem(APPOINTMENTS_KEY,JSON.stringify(updated));
    reconcileGroupsFromAppointments(updated, roles);
    window.dispatchEvent(new Event("empleader-leadership-changed"));
  }
}