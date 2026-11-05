import { sharedPreviewRows } from "./sharedCommunication.mjs";
import { MAIN_NAVIGATION } from "./model.mjs";

export function memberNavigation(data) {
  return MAIN_NAVIGATION.filter((item) => {
    if (item === "Messages") return true;
    if (item === "Activities") return Boolean(data?.events.length || data?.polls.length || data?.postsAvailable || data?.activitiesAvailable);
    return true;
  });
}

export async function loadMemberHome(communities, request, now = new Date()) {
  const messages = [], events = [], polls = [], errors = [];
  let postsAvailable = false, activitiesAvailable = false;
  const activityAccess = {};
  await Promise.all(communities.map(async (community) => {
    const results = await Promise.allSettled([
      request("em_community_inbox", { p_community: community.id }),
      request("em_activities", { p_community: community.id }),
      request("em_shared_channels", { p_community: community.id }),
    ]);
    activityAccess[community.id] = {posts:results[2].status === "fulfilled" && Boolean(results[2].value?.community),events:results[1].status === "fulfilled"};
    activitiesAvailable ||= activityAccess[community.id].events;
    for (const result of results) {
      if (result.status === "rejected" && !/^(Not authorized|Member access is disabled)$/i.test(result.reason?.message || "")) errors.push("Some of your updates could not load. Please refresh.");
    }
    if (results[0].status === "fulfilled") messages.push(...(results[0].value?.conversations || []).filter((m) => m.preview).map((m) => ({ ...m, community })));
    if (results[2].status === "fulfilled") {
      messages.push(...sharedPreviewRows(results[2].value, community));
      postsAvailable ||= Boolean(results[2].value?.community);
    }
    if (results[1].status === "fulfilled") {
      const data = results[1].value;
      events.push(...(data?.events || []).filter((e) => e.status === "published" && new Date(e.ends_at || e.starts_at) >= now).map((e) => ({ ...e, community })));
      polls.push(...(data?.polls || []).filter((p) => p.status === "published" && (!p.closes_at || new Date(p.closes_at) > now)).map((p) => ({ ...p, community })));
    }
  }));
  messages.sort((a,b) => new Date(b.updated_at) - new Date(a.updated_at));
  events.sort((a,b) => new Date(a.starts_at) - new Date(b.starts_at));
  return { messages, events, polls, postsAvailable, activitiesAvailable, activityAccess, error: errors[0] || "" };
}
