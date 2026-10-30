// Keep invitation context through email verification and password recovery.
export function authRedirect(origin, pathname, { kind, token, recovery = false } = {}) {
  const url = new URL(pathname, origin);
  if (["invite", "admin_invite", "join"].includes(kind) && /^[a-f0-9]{64}$/.test(token || "")) {
    url.searchParams.set(kind, token);
  }
  if (recovery) url.searchParams.set("recovery", "1");
  return url.toString();
}
