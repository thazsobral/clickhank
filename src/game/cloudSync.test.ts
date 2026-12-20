import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRecordDocId,
  buildSafeFirestoreErrorInfo,
  clampRecordMetrics,
  classifyRankingError,
  findCurrentUserRank,
  formatLeaderboardEntries,
  hasMissingRecordMetrics,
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

test('formatLeaderboardEntries filters invalid rows, breaks ties deterministically, and assigns ranks', () => {
  const entries = formatLeaderboardEntries([
    {
      id: 'a_period_short',
      uid: 'a',
      displayName: 'Carlos',
      mode: 'period',
      duration: 'short',
      bestScore: 50,
      bestHits: 20,
      bestAccuracy: 80,
      bestCps: 3.1,
    },
    {
      id: 'b_period_short',
      uid: 'b',
      displayName: 'Ana',
      mode: 'period',
      duration: 'short',
      bestScore: 50,
      bestHits: 22,
      bestAccuracy: 95,
      bestCps: 3.8,
    },
    {
      id: 'c_period_short',
      uid: 'c',
      displayName: 'Beto',
      mode: 'period',
      duration: 'short',
      bestScore: 80,
      bestHits: 30,
      bestAccuracy: 90,
      bestCps: 4.5,
    },
    {
      id: 'zero_score',
      uid: 'z',
      displayName: 'Zero',
      mode: 'period',
      duration: 'short',
      bestScore: 0,
    },
    {
      id: 'bad_mode',
      uid: 'x',
      displayName: 'Invalid',
      mode: 'hack',
      duration: 'short',
      bestScore: 999,
    },
  ]);

  assert.equal(entries.length, 3);
  assert.deepEqual(
    entries.map((e) => ({ rank: e.rank, uid: e.uid, score: e.bestScore })),
    [
      { rank: 1, uid: 'c', score: 80 },
      { rank: 2, uid: 'b', score: 50 },
      { rank: 3, uid: 'a', score: 50 },
    ],
  );
  assert.equal(findCurrentUserRank(entries, 'b')?.rank, 2);
  assert.equal(findCurrentUserRank(entries, 'missing'), null);
});

test('classifyRankingError maps Firebase error codes to user-friendly categories', () => {
  assert.equal(
    classifyRankingError(new Error('The query requires an index. failed-precondition')),
    'index_required',
  );
  assert.equal(
    classifyRankingError({ code: 'permission-denied', message: 'Denied' }),
    'rules_required',
  );
  assert.equal(
    classifyRankingError(new Error('Failed to get document because the client is offline.')),
    'offline',
  );
  assert.equal(classifyRankingError(new Error('Something unexpected')), 'unknown');
});

test('hasMissingRecordMetrics detects migrated records with positive score and all-zero stats', () => {
  assert.equal(
    hasMissingRecordMetrics({ bestScore: 51, bestHits: 0, bestAccuracy: 0, bestCps: 0 }),
    true,
  );
  assert.equal(
    hasMissingRecordMetrics({ bestScore: 51, bestHits: 21, bestAccuracy: 95, bestCps: 0.7 }),
    false,
  );
  assert.equal(
    hasMissingRecordMetrics({ bestScore: 0, bestHits: 0, bestAccuracy: 0, bestCps: 0 }),
    false,
  );
});
