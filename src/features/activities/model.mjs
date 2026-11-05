export const categories = [
  "birthdays",
  "engagement",
  "messages",
  "events",
  "polls",
  "weekly",
];
export const labels = {
  very_active: "Very active",
  active: "Active",
  less_active: "Less active",
  inactive: "Inactive",
  untracked: "Insufficient data",
};
export const defaultTemplate = `Happy Birthday, {first_name}! 🎉🎂

Today, {community_name} celebrates you!

We pray that this new chapter of your life
brings joy, peace, wisdom, good health,
and wonderful opportunities.

Thank you for being part of our community.

Enjoy your special day!

With love,
{community_name}`;
export function preview(template, name, community) {
  return template
    .replaceAll("{first_name}", () => name.split(" ")[0])
    .replaceAll("{full_name}", () => name)
    .replaceAll("{community_name}", () => community);
}
export function summarize(members) {
  const counts = Object.fromEntries(
    Object.keys(labels).map((key) => [
      key,
      members.filter((m) => m.classification === key).length,
    ]),
  );
  const tracked = members.length - counts.untracked;
  const participating = tracked - counts.inactive;
  return {
    ...counts,
    total: members.length,
    tracked,
    participating,
    rate: tracked ? Math.round((participating / tracked) * 100) : null,
  };
}
export function followupEligible(member, days, now = new Date()) {
  if (
    member.tracking_supported === false ||
    member.classification === "untracked" ||
    !member.tracked_since
  )
    return false;
  const cutoff = now.getTime() - days * 86400000;
  return (
    new Date(member.tracked_since).getTime() <= cutoff &&
    (!member.last_activity ||
      new Date(member.last_activity).getTime() <= cutoff)
  );
}
export function birthdayDistance(birthday, today, policy = "feb28") {
  const start = new Date(today + "T00:00:00Z");
  const year = start.getUTCFullYear();
  function date(y) {
    if (
      birthday.month === 2 &&
      birthday.day === 29 &&
      new Date(Date.UTC(y, 2, 0)).getUTCDate() === 28
    ) {
      if (policy === "leap_only") return null;
      return new Date(
        Date.UTC(y, policy === "mar1" ? 2 : 1, policy === "mar1" ? 1 : 28),
      );
    }
    return new Date(Date.UTC(y, birthday.month - 1, birthday.day));
  }
  for (let y = year; y <= year + 8; y++) {
    const next = date(y);
    if (next && next >= start) return Math.round((next - start) / 86400000);
  }
  return Infinity;
}
