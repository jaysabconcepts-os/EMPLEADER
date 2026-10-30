import test from "node:test";
import assert from "node:assert/strict";
import { sharedPreviewRows, messageDestination } from "../src/features/platform/sharedCommunication.mjs";
const community = { id: "c", name: "Community" };
test("shared previews retain their community and group destinations without creating private conversation IDs", () => {
  const rows=sharedPreviewRows({ community: { preview: "Announcement", unread: 1 }, groups: [{ id: "g", name: "Group", preview: "Group update" }, { id: "empty", preview: null }] },community);
  assert.equal(rows.length,2);
  assert.deepEqual(messageDestination(rows[0]),{ messageSpace: "community" });
  assert.deepEqual(messageDestination(rows[1]),{ messageSpace: "groups",groupId:"g" });
  assert.equal(rows[1].community.id,"c");
});
test("existing inbox previews still open the matching private conversation", () => {
  assert.deepEqual(messageDestination({id:"private-one"}),{ messageSpace:"private",conversationId:"private-one" });
  assert.deepEqual(sharedPreviewRows(null,community),[]);
});
