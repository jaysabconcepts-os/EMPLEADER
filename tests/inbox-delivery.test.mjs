import test from "node:test";
import assert from "node:assert/strict";
import { checkInboxRecipients, inboxMessageStatus } from "../src/features/platform/inboxDelivery.mjs";
test("inbox statuses distinguish delivery from failed and unsent messages", () => {
  assert.equal(inboxMessageStatus("published"), "Delivered to inbox");
  assert.match(inboxMessageStatus("delivery_unavailable"), /^Not delivered/);
  assert.match(inboxMessageStatus("scheduled"), /not sent/);
});
test("disabled community announcements prevent publication during preflight", async () => {
  const calls = [];
  await assert.rejects(checkInboxRecipients("c", ["m"], async (name) => { calls.push(name); return { mode: "managed", view_announcements: false }; }), /Enable the member portal/);
  assert.deepEqual(calls, ["em_get_community_settings"]);
});
test("linked accounts without individual announcement permission are not called delivered", async () => {
  await assert.rejects(checkInboxRecipients("c", ["m"], async (name) => name === "em_get_community_settings" ? { mode: "invitation", view_announcements: true } : name === "em_community_member_access" ? { m: "granted" } : { status: "granted", permissions: { view_announcements: false } }), /View announcements/);
});
test("one granted announcement recipient allows the backend to perform final delivery checks", async () => {
  await checkInboxRecipients("c", ["m"], async (name) => name === "em_get_community_settings" ? { mode: "invitation", view_announcements: true } : name === "em_community_member_access" ? { m: "granted" } : { status: "granted", permissions: { view_announcements: true } });
});
