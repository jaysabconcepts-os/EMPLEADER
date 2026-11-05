import test from 'node:test';
import assert from 'node:assert/strict';
import { capabilities } from '../src/features/access/capabilities.mjs';
import { readAll } from '../src/data/readAll.mjs';
import { mergeThread } from '../src/features/messaging/thread.mjs';
import { saveRecoveredPassword } from '../src/features/access/recoveryActions.mjs';

test('password recovery rejects invalid input before calling Auth', async () => {
  let calls = 0;
  const auth = { updateUser() { calls += 1; } };
  await assert.rejects(saveRecoveredPassword(auth, 'short', 'short'), /8 characters/);
  await assert.rejects(saveRecoveredPassword(auth, 'synthetic-password-a', 'synthetic-password-b'), /must match/);
  assert.equal(calls, 0);
});
test('password recovery updates only the password and reports expired-session errors', async () => {
  await saveRecoveredPassword({ async updateUser(values) {
    assert.deepEqual(values, { password: 'synthetic-password' });
    return { error: null };
  } }, 'synthetic-password', 'synthetic-password');
  await assert.rejects(saveRecoveredPassword({ async updateUser() {
    return { error: new Error('Recovery session expired') };
  } }, 'synthetic-password', 'synthetic-password'), /session expired/);
});

const workspace = { id: 'workspace-a', created_by: 'owner' };
test('owners and administrators can manage records; only the owner can assign administrators', () => {
  const owner = capabilities({ userId: 'owner', workspace });
  const admin = capabilities({ userId: 'admin', workspace, admin: true });
  assert.equal(owner.owner, true);
  assert.equal(owner.canCompose, true);
  assert.equal(admin.owner, false);
  assert.equal(admin.canManageRecords, true);
  assert.equal(admin.canManageCommunity('any-community'), true);
});
test('community leaders have scoped access without record editing or broadcast privileges', () => {
  const access = capabilities({ userId: 'leader', workspace, assignments: [
    { workspace_id: workspace.id, user_id: 'leader', community_id: 'one', role: 'leader' },
    { workspace_id: 'other-workspace', user_id: 'leader', community_id: 'two', role: 'leader' },
    { workspace_id: workspace.id, user_id: 'someone-else', community_id: 'three', role: 'leader' },
  ] });
  assert.equal(access.canManageCommunity('one'), true);
  assert.equal(access.canManageCommunity('two'), false);
  assert.equal(access.canManageCommunity('three'), false);
  assert.equal(access.canManageRecords, false);
  assert.equal(access.canCompose, false);
});
test('members and missing authorization results do not acquire leadership capabilities', () => {
  for (const admin of [false, undefined, null, 'true']) {
    const access = capabilities({ userId: 'member', workspace, admin });
    assert.equal(access.role, 'Member');
    assert.equal(access.canManageRecords, false);
    assert.equal(access.canManageCommunity('one'), false);
  }
});

function pagedQuery(rows, failAt = -1) {
  const calls = [];
  return {
    calls,
    order(column) { assert.equal(column, 'id'); return this; },
    async range(start, end) {
      calls.push([start, end]);
      return start === failAt ? { data: null, error: { message: 'Access denied' } } : { data: rows.slice(start, end + 1), error: null };
    },
  };
}
test('directories include all pages, including the exact-page-size boundary', async () => {
  const query = pagedQuery([1, 2, 3, 4]);
  assert.deepEqual(await readAll(query, 2), { data: [1, 2, 3, 4], error: null });
  assert.deepEqual(query.calls, [[0, 1], [2, 3], [4, 5]]);
});
test('a later-page failure does not return misleading partial totals', async () => {
  const result = await readAll(pagedQuery([1, 2, 3], 2), 2);
  assert.equal(result.data, null);
  assert.equal(result.error.message, 'Access denied');
});

const item = number => ({ id: String(number).padStart(3, '0'), created_at: `2026-10-30T00:00:${String(number).padStart(2, '0')}Z`, body: `Message ${number}` });
const page = (numbers, more = false) => ({ items: numbers.map(item), cursor: numbers.length ? item(numbers[0]) : null, has_more: more });
test('thread polling preserves loaded older history and replaces overlapping rows', () => {
  const previous = page([1, 2, 3], true);
  const fresh = page([3, 4], true);
  fresh.items[0].body = 'Updated content';
  const result = mergeThread(previous, fresh);
  assert.deepEqual(result.items.map(row => row.id), ['001', '002', '003', '004']);
  assert.equal(result.items[2].body, 'Updated content');
  assert.equal(result.cursor.id, '001');
  assert.equal(result.has_more, true);
});
test('loading earlier messages retains the earlier cursor and end-of-history flag', () => {
  const result = mergeThread(page([1, 2], false), page([3, 4], true), false);
  assert.deepEqual(result.items.map(row => row.id), ['001', '002', '003', '004']);
  assert.equal(result.cursor.id, '001');
  assert.equal(result.has_more, false);
});
test('large bursts restart pagination instead of hiding an unseen history gap', () => {
  assert.deepEqual(mergeThread(page([1, 2]), page([10, 11], true)), page([10, 11], true));
});
test('archived shared posts are removed from previously loaded history', () => {
  const result = mergeThread(page([1, 2, 3]), { ...page([3, 4]), archived_ids: ['002'] });
  assert.deepEqual(result.items.map(row => row.id), ['001', '003', '004']);
});
