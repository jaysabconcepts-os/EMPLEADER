import test from 'node:test';
import assert from 'node:assert/strict';
import { observeSession } from '../src/features/access/observeSession.mjs';

function fixture() {
  let listener, resolveSession;
  let unsubscribed = 0;
  const sessions = [], errors = [];
  let recoveries = 0;
  const pending = new Promise(resolve => { resolveSession = resolve; });
  const stop = observeSession({
    onAuthStateChange(callback) {
      listener = callback;
      return { data: { subscription: { unsubscribe() { unsubscribed += 1; } } } };
    },
    getSession: () => pending,
  }, {
    onSession: value => sessions.push(value),
    onError: error => errors.push(error),
    onRecovery: () => { recoveries += 1; },
  });
  return { sessions, errors, stop, event: (...args) => listener(...args), resolve: resolveSession,
    get recoveries() { return recoveries; }, get unsubscribed() { return unsubscribed; } };
}
const settle = () => new Promise(resolve => setImmediate(resolve));
test('a stored session initializes the app when there is no newer Auth event', async () => {
  const f = fixture();
  f.resolve({ data: { session: { user: { id: 'owner' } } }, error: null });
  await settle();
  assert.deepEqual(f.sessions, [{ user: { id: 'owner' } }]);
  f.stop();
});
test('a late initial read cannot resurrect a signed-out session', async () => {
  const f = fixture();
  f.event('SIGNED_OUT', null);
  f.resolve({ data: { session: { user: { id: 'old-user' } } }, error: null });
  await settle();
  assert.deepEqual(f.sessions, [null]);
  f.stop();
});
test('recovery and token refresh events retain the newest authenticated session', async () => {
  const f = fixture();
  f.event('PASSWORD_RECOVERY', { user: { id: 'member' }, access_token: 'synthetic-recovery' });
  f.event('TOKEN_REFRESHED', { user: { id: 'member' }, access_token: 'synthetic-refreshed' });
  f.resolve({ data: { session: null }, error: null });
  await settle();
  assert.equal(f.recoveries, 1);
  assert.equal(f.sessions.at(-1).access_token, 'synthetic-refreshed');
  f.stop();
});
test('unmount unsubscribes and ignores pending results and Auth callbacks', async () => {
  const f = fixture();
  f.stop();
  f.event('SIGNED_IN', { user: { id: 'late-user' } });
  f.resolve({ data: { session: null }, error: null });
  await settle();
  assert.equal(f.unsubscribed, 1);
  assert.deepEqual(f.sessions, []);
});
test('initial session errors are surfaced for recovery instead of hanging the loader', async () => {
  const f = fixture();
  f.resolve({ data: { session: null }, error: new Error('Session unavailable') });
  await settle();
  assert.match(f.errors[0].message, /Session unavailable/);
  assert.deepEqual(f.sessions, [null]);
  f.stop();
});
