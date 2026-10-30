export async function saveRecoveredPassword(auth, password, confirmation) {
  if (password.length < 8) throw new Error('Use at least 8 characters.');
  if (password !== confirmation) throw new Error('Passwords must match.');
  const { error } = await auth.updateUser({ password });
  if (error) throw error;
}
