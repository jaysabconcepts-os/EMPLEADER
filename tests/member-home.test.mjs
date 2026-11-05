import test from "node:test";
import assert from "node:assert/strict";
import { loadMemberHome, memberNavigation } from "../src/features/platform/memberHome.mjs";
const communities = [{ id: "one", name: "Community", role: "member" }];
const now = new Date("2026-10-30T12:00:00Z");
test("member home uses only scoped inbox and activities, never leader summaries", async () => {
  const calls = [];
  const home = await loadMemberHome(communities, async (name, args) => {
    calls.push([name, args]);
    return name === "em_community_inbox" ? { conversations: [{ id: "delivered", preview: "For you", updated_at: now }, { id: "empty", preview: null }] } : {
      events: [{ id: "upcoming", status: "published", starts_at: "2026-11-01" }, { id: "draft", status: "draft", starts_at: "2026-11-01" }, { id: "past", status: "published", starts_at: "2026-10-01" }, { id: "ongoing", status: "published", starts_at: "2026-10-30T10:00:00Z", ends_at: "2026-10-30T15:00:00Z" }],
      polls: [{ id: "active", status: "published" }, { id: "closed", status: "closed" }, { id: "expired", status: "published", closes_at: "2026-10-01" }],
    };
  }, now);
  assert.deepEqual(calls.map(([name]) => name), ["em_community_inbox", "em_activities", "em_shared_channels"]);
  assert.ok(calls.every(([, args]) => args.p_community === "one"));
  assert.deepEqual(home.messages.map((m) => m.id), ["delivered"]);
  assert.deepEqual(home.events.map((e) => e.id), ["ongoing", "upcoming"]);
  assert.deepEqual(home.polls.map((p) => p.id), ["active"]);
});
test("unauthorized sections stay absent without permission warnings", async () => {
  const home = await loadMemberHome(communities, async () => { throw new Error("Not authorized"); });
  assert.deepEqual(home, { messages: [], events: [], polls: [], postsAvailable: false, activitiesAvailable: false, activityAccess: Object.fromEntries(communities.map(c=>[c.id,{posts:false,events:false}])), error: "" });
});
test("real failures report refresh errors while preserving successfully delivered messages", async () => {
  const home = await loadMemberHome(communities, async (name) => {
    if (name === "em_activities") throw new Error("Network unavailable");
    return { conversations: [{ id: "mine", preview: "Delivered" }] };
  });
  assert.equal(home.messages[0].id, "mine");
  assert.match(home.error, /could not load/);
});

test("member navigation always provides Messages, with activities shown only when populated", () => {
  assert.deepEqual(memberNavigation({events:[],polls:[],postsAvailable:true}), ["Dashboard", "Communities", "Messages", "Activities"]);
  assert.deepEqual(memberNavigation({events:[],polls:[],activitiesAvailable:true}), ["Dashboard", "Communities", "Messages", "Activities"]);
  assert.deepEqual(memberNavigation(null), ["Dashboard", "Communities", "Messages"]);
  assert.deepEqual(memberNavigation({ messages: [], events: [], polls: [] }), ["Dashboard", "Communities", "Messages"]);
  assert.deepEqual(memberNavigation({ messages: [{}], events: [], polls: [{}] }), ["Dashboard", "Communities", "Messages", "Activities"]);
  assert.deepEqual(memberNavigation({ messages: [], events: [{}], polls: [] }), ["Dashboard", "Communities", "Messages", "Activities"]);
});
