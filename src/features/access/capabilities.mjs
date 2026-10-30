export function capabilities({ userId, workspace, admin = false, assignments = [] }) {
  const owner = Boolean(userId && workspace?.created_by === userId);
  const canManageRecords = owner || admin === true;
  const communityIds = assignments.filter(a => a.user_id === userId &&
    a.workspace_id === workspace?.id && a.role === 'leader').map(a => a.community_id);
  return {
    owner, canManageRecords, canCompose: canManageRecords,
    canManageCommunity: id => canManageRecords || communityIds.includes(id),
    role: owner ? 'Owner' : canManageRecords ? 'Administrator' : communityIds.length ? 'Community leader' : 'Member',
  };
}
