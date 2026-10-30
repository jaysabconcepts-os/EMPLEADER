import test from "node:test";
import assert from "node:assert/strict";
import { statDestination } from "../src/features/platform/dashboardNavigation.mjs";
const owner = { id: "one", role: "owner" }, admin = { id: "two", role: "administrator" }, member = { id: "three", role: "member" };
const communities = [owner, admin, member];
const summaries = [{ community: owner, summary: { members: 4, groups: 0 } }, { community: admin, summary: { members: 2, groups: 1 } }, { community: member, summary: { members: 10, groups: 3 } }];
test("members totals retain all managed community destinations so the UI can offer a choice", () => {
  const result = statDestination("Members", communities, summaries, []);
  assert.deepEqual(result.candidates, [owner, admin]);
  assert.equal(result.target, "Members");
});
test("group cards target only communities containing groups", () => {
  const result = statDestination("Groups", communities, summaries, []);
  assert.deepEqual(result.candidates, [admin]);
  assert.equal(result.target, "Groups");
});
test("poll totals target the polls tab and deduplicate communities", () => {
  const result = statDestination("Active polls", communities, summaries, [{ community: owner }, { community: owner }, { community: member }]);
  assert.deepEqual(result.candidates, [owner]);
  assert.equal(result.target, "Activities");
  assert.deepEqual(result.options, { activityTab: "polls" });
});
test("empty totals have no destination and community links never introduce management rights", () => {
  assert.deepEqual(statDestination("Groups", [owner], summaries, []).candidates, []);
  assert.deepEqual(statDestination("Communities", communities, [], []).candidates, [owner, admin]);
});
