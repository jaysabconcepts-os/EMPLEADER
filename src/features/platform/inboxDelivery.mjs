export function inboxMessageStatus(status) {
  return ({ published: "Delivered to inbox", delivery_unavailable: "Not delivered · no eligible inboxes", draft: "Draft", scheduled: "Saved schedule · not sent" })[status] || "Delivery status unavailable";
}
// Read-only preflight for a useful error; publishing rechecks access server-side.
export async function checkInboxRecipients(communityId, memberIds, request) {
  const settings = await request("em_get_community_settings", { p_community: communityId });
  if (settings.mode !== "invitation" || !settings.view_announcements) throw new Error("Enable the member portal and community announcements in Settings before sending.");
  if (!memberIds.length) throw new Error("No members match this audience.");
  const statuses = await request("em_community_member_access", { p_community: communityId });
  const linked = memberIds.filter((id) => statuses[id] === "granted");
  for (let offset = 0; offset < linked.length; offset += 5) {
    const access = await Promise.all(linked.slice(offset, offset + 5).map((id) => request("em_get_member_access", { p_member: id })));
    if (access.some((record) => record.status === "granted" && record.permissions?.view_announcements)) return;
  }
  throw new Error("No selected member can receive this message yet. In Members, confirm their account is linked and enable View announcements, then resend.");
}
