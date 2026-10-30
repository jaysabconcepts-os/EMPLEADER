// Auth events are newer than an in-flight getSession result. In particular, an
// old session read must never undo a SIGNED_OUT event or a different login.
export function observeSession(auth, { onSession, onError, onRecovery }) {
  let active = true;
  let receivedEvent = false;
  const { data: { subscription } } = auth.onAuthStateChange((event, session) => {
    if (!active) return;
    receivedEvent = true;
    if (event === 'PASSWORD_RECOVERY') onRecovery();
    onSession(session);
  });
  Promise.resolve().then(() => auth.getSession()).then(({ data, error }) => {
    if (!active || receivedEvent) return;
    if (error) onError(error);
    onSession(data?.session ?? null);
  }).catch(error => { if (active && !receivedEvent) onError(error); });
  return () => { active = false; subscription.unsubscribe(); };
}
