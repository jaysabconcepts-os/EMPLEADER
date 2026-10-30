import { isManager } from "./model.mjs";
export function statDestination(label, communities, summaries, polls) {
  const managed = communities.filter((c) => isManager(c.role));
  const allowed = new Set(managed.map((c) => c.id));
  const candidates = label === "Communities" ? managed : label === "Active polls"
    ? [...new Map(polls.filter((p) => allowed.has(p.community.id)).map((p) => [p.community.id, p.community])).values()]
    : summaries.filter((r) => allowed.has(r.community.id) && Number(r.summary[label.toLowerCase()]) > 0).map((r) => r.community);
  return { candidates, target: { Communities: "Overview", Members: "Members", Groups: "Groups", "Active polls": "Activities" }[label], options: label === "Active polls" ? { activityTab: "polls" } : {} };
}
