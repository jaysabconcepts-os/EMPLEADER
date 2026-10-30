export function sharedPreviewRows(channels, community) {
  const rows = [];
  if (channels?.community?.preview) rows.push({ ...channels.community, id: `shared-community-${community.id}`, community, messageSpace: "community", member_name: community.name });
  for (const group of channels?.groups || []) if (group.preview) rows.push({ ...group, id: `shared-group-${group.id}`, community, groupId: group.id, messageSpace: "groups", member_name: group.name });
  return rows;
}
export function messageDestination(message) {
  return message.messageSpace === "community" ? { messageSpace: "community" }
    : message.messageSpace === "groups" ? { messageSpace: "groups", groupId: message.groupId }
    : { messageSpace: "private", conversationId: message.id };
}
