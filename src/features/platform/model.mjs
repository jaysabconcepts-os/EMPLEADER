import { isValidPhone } from "./phone.mjs";
export const MAIN_NAVIGATION = [
  "Dashboard",
  "Communities",
  "Messages",
  "Activities",
];
export const COMMUNITY_TABS = [
  "Overview",
  "Members",
  "Groups",
  "Messages",
  "Activities",
  "Settings",
];
export const isManager = (role) => ["owner", "administrator"].includes(role);
export function platformAccess(community) {
  const manage = isManager(community?.role);
  return {
    owner: community?.role === "owner",
    canManageRecords: manage,
    canCompose: manage,
    role:
      community?.role === "owner"
        ? "Owner"
        : manage
          ? "Administrator"
          : "Member",
    canManageCommunity: (id) => manage && id === community.id,
  };
}
export function localDateTime(value) {
  if (!value) return "";
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return "";
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export function parseMemberCSV(source) {
  const rows = [];
  let row = [],
    value = "",
    quoted = false;
  const text = source.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (ch === "," || ch === "\n" || ch === "\r")) {
      row.push(value.trim());
      value = "";
      if (ch !== ",") {
        if (row.some(Boolean)) rows.push(row);
        row = [];
        if (ch === "\r" && text[i + 1] === "\n") i++;
      }
    } else value += ch;
  }
  if (quoted) throw new Error("A quoted CSV field was not closed.");
  row.push(value.trim());
  if (row.some(Boolean)) rows.push(row);
  const headers =
    rows.shift()?.map((h) => h.toLowerCase().replaceAll(" ", "_")) || [];
  const supported = [
    "full_name",
    "email",
    "phone",
    "date_joined",
    "date_of_birth",
  ];
  if (
    !headers.includes("full_name") ||
    new Set(headers).size !== headers.length ||
    headers.some((h) => !supported.includes(h))
  )
    throw new Error(
      "Use headers full_name,email,phone,date_joined,date_of_birth. Only full_name is required.",
    );
  if (rows.length < 1 || rows.length > 500)
    throw new Error("Choose a CSV containing 1 to 500 members.");
  return rows.map((cells, index) => {
    if (cells.length !== headers.length)
      throw new Error(
        `Row ${index + 2}: column count does not match the header.`,
      );
    const result = Object.fromEntries(headers.map((h, i) => [h, cells[i]]));
    if (!result.full_name || result.full_name.length > 200)
      throw new Error(
        `Row ${index + 2}: provide a name of up to 200 characters.`,
      );
    if (result.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email))
      throw new Error(`Row ${index + 2}: invalid email.`);
    if (!isValidPhone(result.phone)) throw new Error(`Row ${index + 2}: phone must contain digits only, optionally starting with + (maximum 15 digits).`);
    for (const key of ["date_joined", "date_of_birth"])
      if (
        result[key] &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(result[key]) ||
          !Number.isFinite(new Date(result[key]).getTime()) ||
          new Date(result[key]).toISOString().slice(0, 10) !== result[key])
      )
        throw new Error(
          `Row ${index + 2}: ${key} must be a valid YYYY-MM-DD date.`,
        );
    return result;
  });
}
