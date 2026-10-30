// Supabase Auth sends a one-time sign-in link. Community authority is still
// granted only by the verified-email invitation acceptance RPC, never by email.
export async function requestInvitationEmail(
  auth,
  { email, token, kind, origin, pathname = "/" },
) {
  if (
    !/^[a-f0-9]{64}$/.test(token) ||
    !["invite", "admin_invite"].includes(kind)
  )
    throw new Error("Invalid invitation link");
  const url = new URL(pathname, origin);
  url.searchParams.set(kind, token);
  try {
    const { error } = await auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { emailRedirectTo: url.toString(), shouldCreateUser: true },
    });
    return error
      ? { requested: false, error: error.message }
      : { requested: true };
  } catch (error) {
    return { requested: false, error: error.message };
  }
}
