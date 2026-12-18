import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRecordDocId,
  buildSafeFirestoreErrorInfo,
  clampRecordMetrics,
  MAX_DISPLAY_NAME_LENGTH,
  mergeBestScores,
  sanitizeDisplayName,
  sanitizePhotoURL,
} from './cloudSync';

test('buildRecordDocId produces deterministic user+mode+duration ID', () => {
  assert.equal(buildRecordDocId('user123', 'period', 'short'), 'user123_period_short');
  assert.equal(
    buildRecordDocId('abc-XYZ_9', 'coordination', 'long'),
    'abc-XYZ_9_coordination_long',
  );
});

test('sanitizeDisplayName trims, falls back, and respects 60-char blueprint limit', () => {
  assert.equal(sanitizeDisplayName(''), 'Jogador');
  assert.equal(sanitizeDisplayName('   '), 'Jogador');
  assert.equal(sanitizeDisplayName('  Ana Silva  '), 'Ana Silva');
  assert.equal(sanitizeDisplayName('A'.repeat(100)).length, MAX_DISPLAY_NAME_LENGTH);
});

test('sanitizePhotoURL only accepts http/https URLs within 500 chars', () => {
  assert.equal(sanitizePhotoURL(null), undefined);
  assert.equal(sanitizePhotoURL('javascript:alert(1)'), undefined);
  assert.equal(sanitizePhotoURL(`https://example.com/${'a'.repeat(500)}`), undefined);
  assert.equal(
    sanitizePhotoURL('https://lh3.googleusercontent.com/avatar.png'),
    'https://lh3.googleusercontent.com/avatar.png',
  );
});

test('clampRecordMetrics enforces Firestore rule numeric boundaries', () => {
  assert.deepEqual(
    clampRecordMetrics({ score: 999_999, hits: -10, accuracy: 140, cps: 250 }),
    { bestScore: 100_000, bestHits: 0, bestAccuracy: 100, bestCps: 100 },
  );
  assert.deepEqual(
    clampRecordMetrics({ score: 42.9, hits: 18.2, accuracy: 74.6, cps: 3.64 }),
    { bestScore: 42, bestHits: 18, bestAccuracy: 75, bestCps: 3.6 },
  );
});

test('mergeBestScores picks max per combination and identifies local records ahead of cloud', () => {
  const { merged, pendingCloudUploads } = mergeBestScores(
    { period_short: 45, coordination_average: 20 },
    { period_short: 30, period_long: 88, coordination_average: 25 },
  );

  assert.deepEqual(merged, {
    period_short: 45,
    period_long: 88,
    coordination_average: 25,
  });
  assert.deepEqual(pendingCloudUploads, [
    { mode: 'period', duration: 'short', score: 45 },
  ]);
});

test('buildSafeFirestoreErrorInfo strips user UIDs from paths and redacts email addresses', () => {
  const info = buildSafeFirestoreErrorInfo(
    new Error('Permission denied for player@example.com on users/uidSecret123'),
    'get',
    'users/uidSecret123',
    { isSignedIn: true, emailVerified: true },
  );

  const serialized = JSON.stringify(info);
  assert.equal(info.collection, 'users');
  assert.equal(serialized.includes('player@example.com'), false);
  assert.equal(serialized.includes('uidSecret123'), false);
  assert.equal(info.isSignedIn, true);
  assert.equal(info.emailVerified, true);
});
