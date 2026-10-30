import test from 'node:test';
import assert from 'node:assert/strict';
import { initialMessage, validateMessage, featureError } from '../src/features/messaging/model.mjs';

const valid = () => ({ ...initialMessage(), body: 'Community update', recipientType: 'workspace' });
test('broadcast accepts no client-side recipient list; server resolves workspace scope', () => {
  assert.equal(validateMessage(valid(), 'send'), '');
});
test('individual messages require exactly one selected member', () => {
  assert.match(validateMessage({ ...valid(), recipientType: 'individual', recipientIds: ['a', 'b'] }, 'send'), /one individual/);
  assert.match(validateMessage({ ...valid(), recipientType: 'individual' }, 'send'), /recipient/);
});
test('unknown channels and missing email subject are rejected', () => {
  assert.match(validateMessage({ ...valid(), channels: ['push'] }, 'send'), /supported channel/);
  assert.match(validateMessage({ ...valid(), channels: ['email'] }, 'send'), /subject/);
});
test('scheduling requires a valid future date', () => {
  for (const scheduledAt of ['', '2020-01-01T12:00', 'invalid']) {
    assert.match(validateMessage({ ...valid(), scheduledAt }, 'schedule'), /future date/);
  }
  assert.equal(validateMessage({ ...valid(), scheduledAt: new Date(Date.now() + 3600000).toISOString() }, 'schedule'), '');
});
test('empty and oversized messages are rejected', () => {
  assert.match(validateMessage({ ...valid(), body: '   ' }, 'send'), /Enter a message/);
  assert.match(validateMessage({ ...valid(), body: 'a'.repeat(10001) }, 'send'), /10,000/);
});
test('unavailable APIs are explained without instructing users to rerun migrations', () => {
  assert.match(featureError({ code: 'PGRST202' }), /deployed API configuration/);
  assert.equal(featureError({ message: 'Not authorized' }), 'Not authorized');
});
