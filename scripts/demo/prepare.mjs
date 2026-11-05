import fs from "node:fs";
import path from "node:path";
import { randomInt } from "node:crypto";
const snapshotPath = process.argv[2];
if (!snapshotPath)
  throw new Error("Pass the private pre-change snapshot path.");
const snapshot = JSON.parse(fs.readFileSync(snapshotPath, "utf8"));
if (snapshot.communities.length !== 1)
  throw new Error("Identify one unambiguous community.");
const community = snapshot.communities[0];
const existing = (snapshot.members || []).filter((m) => !m.archived_at);
const count = 30 - existing.length;
if (count < 0)
  throw new Error("More than 30 genuine members; do not delete them.");
const output = new URL("./members.json", import.meta.url);
if (fs.existsSync(output)) {
  const saved = JSON.parse(fs.readFileSync(output, "utf8"));
  if (saved.community_id !== community.id || saved.members.length !== count)
    throw new Error(
      "Existing manifest no longer matches snapshot; review before changing.",
    );
  console.log("Reusing stable synthetic manifest.");
  process.exit(0);
}
const male = [
  ["Kwame", "Asare"],
  ["Kofi", "Boateng"],
  ["Kojo", "Mensah"],
  ["Yaw", "Owusu"],
  ["Kwabena", "Adjei"],
  ["Fiifi", "Osei"],
  ["Kweku", "Addo"],
  ["Nana", "Agyeman"],
  ["Ekow", "Baah"],
  ["Kobby", "Amoako"],
  ["Kwesi", "Appiah"],
  ["Yao", "Agbeko"],
  ["Kwaku", "Opoku"],
  ["Kobina", "Ansah"],
  ["Elikem", "Dzakpasu"],
];
const female = [
  ["Akosua", "Asante"],
  ["Abena", "Owusu"],
  ["Ama", "Boateng"],
  ["Efua", "Mensah"],
  ["Yaa", "Agyeman"],
  ["Adwoa", "Osei"],
  ["Esi", "Appiah"],
  ["Afia", "Adjei"],
  ["Akua", "Addo"],
  ["Mawusi", "Agbeko"],
  ["Dzifa", "Dzakpasu"],
  ["Adzo", "Nyamekye"],
  ["Maame", "Baah"],
  ["Esinam", "Amoako"],
  ["Araba", "Ansah"],
];
const groups = [
  "Youth Ministry",
  "Choir",
  "Media Team",
  "Ushers",
  "Prayer Team",
  "Outreach Team",
];
const usedPhones = new Set(existing.map((m) => m.phone));
const prefixCounts = Object.fromEntries(
  ["055", "024", "053"].map((p) => [
    p,
    existing.filter((m) =>
      new RegExp("^" + p + "[0-9]{7}$").test(m.phone || ""),
    ).length,
  ]),
);
const birthdays = [
  "2005-11-06",
  "2003-11-08",
  "2001-11-11",
  "2007-01-18",
  "2006-02-23",
  "2005-03-14",
  "2004-04-09",
  "2003-05-21",
  "2002-06-16",
  "2001-07-12",
  "2006-08-26",
  "2004-09-19",
  "2002-10-04",
  "2003-12-13",
  "2004-01-07",
  "2006-02-18",
  "2001-03-03",
  "2005-04-14",
  "2002-05-05",
  "2006-06-25",
  "2001-07-30",
  "2003-08-09",
  "2005-09-10",
  "2002-10-21",
  "2004-12-01",
  "2005-01-16",
  "2006-02-12",
  "2003-03-24",
  "2002-05-30",
  "2001-08-23",
];
const members = Array.from({ length: count }, (_, i) => {
  const gender = i % 2 === 0 ? "male" : "female";
  const [first, last] = (gender === "male" ? male : female)[Math.floor(i / 2)];
  const prefix = Object.keys(prefixCounts).sort(
    (a, b) => prefixCounts[a] - prefixCounts[b] || a.localeCompare(b),
  )[0];
  let phone;
  do {
    phone = prefix + String(randomInt(10000000)).padStart(7, "0");
  } while (usedPhones.has(phone));
  usedPhones.add(phone);
  prefixCounts[prefix]++;
  return {
    seed_key: `new-breed-2026-11-${String(i + 1).padStart(2, "0")}`,
    first_name: first,
    last_name: last,
    full_name: first + " " + last,
    gender,
    date_of_birth: birthdays[i],
    phone,
    email: `demo.${first}.${last}.${i + 1}@example.com`.toLowerCase(),
    group: groups[i % groups.length],
    is_synthetic: true,
  };
});
const manifest = {
  community_id: community.id,
  reference_date: "2026-11-05",
  timezone: "Africa/Accra",
  baseline_members: existing.length,
  target: 30,
  members,
};
fs.writeFileSync(output, JSON.stringify(manifest, null, 2) + "\n");
console.log(
  `Prepared ${members.length} synthetic additions to preserve ${existing.length} genuine profiles.`,
  prefixCounts,
);
