import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyArenaMiss,
  applyTargetHit,
  computeRunMetrics,
  createInitialRoundState,
  formatClock,
  generateRandomTargetPosition,
  getBestScore,
  getDurationMs,
  getTargetHitPoints,
  loadBestMetrics,
  loadBestScores,
  saveBestMetrics,
  saveBestScore,
  StorageLike,
  TARGET_BOUNDS,
} from './engine';
import { CENTER_TARGET_POSITION } from '../types/game';

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem(key) {
      return store.get(key) ?? null;
    },
    setItem(key, value) {
      store.set(key, value);
    },
  };
}

test('duration mapping matches 30s, 60s, and 180s requirements', () => {
  assert.equal(getDurationMs('short'), 30_000);
  assert.equal(getDurationMs('average'), 60_000);
  assert.equal(getDurationMs('long'), 180_000);
});

test('formatClock displays MM:SS using ceiling seconds and never negative', () => {
  assert.equal(formatClock(30_000), '00:30');
  assert.equal(formatClock(60_000), '01:00');
  assert.equal(formatClock(180_000), '03:00');
  assert.equal(formatClock(29_100), '00:30');
  assert.equal(formatClock(29_000), '00:29');
  assert.equal(formatClock(500), '00:01');
  assert.equal(formatClock(0), '00:00');
  assert.equal(formatClock(-500), '00:00');
});

test('getTargetHitPoints awards 3, 2, 1 from center outward including exact boundaries', () => {
  const radius = 100;
  assert.equal(getTargetHitPoints(0, 0, radius), 3);
  assert.equal(getTargetHitPoints(25, 0, radius), 3); // exact 0.25 boundary
  assert.equal(getTargetHitPoints(25.1, 0, radius), 2);
  assert.equal(getTargetHitPoints(62, 0, radius), 2); // exact 0.62 boundary
  assert.equal(getTargetHitPoints(62.1, 0, radius), 1);
  assert.equal(getTargetHitPoints(0, -95, radius), 1);
  assert.equal(getTargetHitPoints(0, 0, 0), 1); // safe fallback when radius <= 0
  assert.equal(getTargetHitPoints(0, 0, -10), 1);
});

test('applyTargetHit and applyArenaMiss are no-ops when game is idle or finished', () => {
  const idle = createInitialRoundState('coordination', 'short');
  assert.deepEqual(applyTargetHit(idle, 3), idle);
  assert.deepEqual(applyArenaMiss(idle), idle);

  const finished = { ...idle, status: 'finished' as const, remainingMs: 0, score: 10 };
  assert.deepEqual(applyTargetHit(finished, 3), finished);
  assert.deepEqual(applyArenaMiss(finished), finished);
});

test('period mode keeps target centered, accumulates layered points, and ignores miss time penalty', () => {
  const initial = { ...createInitialRoundState('period', 'short'), status: 'playing' as const };
  const afterCenter = applyTargetHit(initial, 3);
  const afterMiddle = applyTargetHit(afterCenter, 2);
  const afterOuter = applyTargetHit(afterMiddle, 1);

  assert.equal(afterOuter.score, 6);
  assert.equal(afterOuter.hits, 3);
  assert.deepEqual(afterOuter.hitBreakdown, { center: 1, middle: 1, outer: 1 });
  assert.deepEqual(afterOuter.targetPosition, CENTER_TARGET_POSITION);

  const afterMiss = applyArenaMiss(afterOuter);
  assert.equal(afterMiss.misses, 1);
  assert.equal(afterMiss.remainingMs, 30_000);
  assert.equal(afterMiss.status, 'playing');
});

test('coordination mode moves target inside bounds on hit and subtracts 1s on miss (clamped >= 0)', () => {
  const initial = { ...createInitialRoundState('coordination', 'short'), status: 'playing' as const };
  let seq = 0;
  const deterministicRng = () => {
    const vals = [0.1, 0.85, 0.75, 0.2];
    const v = vals[seq % vals.length];
    seq++;
    return v;
  };

  const afterHit = applyTargetHit(initial, 3, deterministicRng);
  assert.equal(afterHit.score, 3);
  assert.equal(afterHit.hits, 1);
  assert.equal(afterHit.hitBreakdown.center, 1);
  assert.ok(afterHit.targetPosition.xPercent >= TARGET_BOUNDS.minX);
  assert.ok(afterHit.targetPosition.xPercent <= TARGET_BOUNDS.maxX);
  assert.ok(afterHit.targetPosition.yPercent >= TARGET_BOUNDS.minY);
  assert.ok(afterHit.targetPosition.yPercent <= TARGET_BOUNDS.maxY);
  assert.notDeepEqual(afterHit.targetPosition, CENTER_TARGET_POSITION);

  const afterMiss = applyArenaMiss(afterHit);
  assert.equal(afterMiss.misses, 1);
  assert.equal(afterMiss.remainingMs, 29_000);
  assert.equal(afterMiss.status, 'playing');

  const lowTimeState = { ...afterMiss, remainingMs: 600 };
  const afterFatalMiss = applyArenaMiss(lowTimeState);
  assert.equal(afterFatalMiss.remainingMs, 0);
  assert.equal(afterFatalMiss.status, 'finished');
});

test('generateRandomTargetPosition stays within safe bounds and displaces from previous spot', () => {
  let pos = { ...CENTER_TARGET_POSITION };
  for (let i = 0; i < 100; i++) {
    const next = generateRandomTargetPosition(pos);
    assert.ok(next.xPercent >= TARGET_BOUNDS.minX && next.xPercent <= TARGET_BOUNDS.maxX);
    assert.ok(next.yPercent >= TARGET_BOUNDS.minY && next.yPercent <= TARGET_BOUNDS.maxY);
    assert.ok(next.xPercent !== pos.xPercent || next.yPercent !== pos.yPercent);
    pos = next;
  }
});

test('localStorage best scores are isolated per mode + duration combination', () => {
  const storage = createMemoryStorage();
  let scores = loadBestScores(storage);
  assert.equal(getBestScore(scores, 'period', 'short'), 0);

  const r1 = saveBestScore(scores, 'period', 'short', 42, storage);
  assert.equal(r1.isNewBest, true);
  assert.equal(r1.bestScore, 42);
  scores = r1.bestScores;

  // Lower score does not overwrite
  const r2 = saveBestScore(scores, 'period', 'short', 35, storage);
  assert.equal(r2.isNewBest, false);
  assert.equal(r2.bestScore, 42);
  scores = r2.bestScores;

  // Different mode or duration has independent best score
  assert.equal(getBestScore(scores, 'coordination', 'short'), 0);
  assert.equal(getBestScore(scores, 'period', 'average'), 0);

  const r3 = saveBestScore(scores, 'coordination', 'average', 19, storage);
  assert.equal(r3.isNewBest, true);

  const reloaded = loadBestScores(storage);
  assert.equal(getBestScore(reloaded, 'period', 'short'), 42);
  assert.equal(getBestScore(reloaded, 'coordination', 'average'), 19);
});

test('loadBestScores and saveBestScore handle corrupted JSON and storage errors gracefully', () => {
  const brokenStorage: StorageLike = {
    getItem: () => '{invalid-json',
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  };
  assert.deepEqual(loadBestScores(brokenStorage), {});

  const arrayStorage: StorageLike = {
    getItem: () => '[1, 2, 3]',
    setItem: () => {},
  };
  assert.deepEqual(loadBestScores(arrayStorage), {});

  const partialCorruptStorage: StorageLike = {
    getItem: () =>
      JSON.stringify({
        period_short: 12.9,
        coordination_short: -5,
        period_average: 'abc',
        unknown_key: 99,
      }),
    setItem: () => {},
  };
  const loaded = loadBestScores(partialCorruptStorage);
  assert.equal(loaded.period_short, 12);
  assert.equal(loaded.coordination_short, undefined);
  assert.equal(loaded.period_average, undefined);

  const result = saveBestScore({}, 'period', 'short', 25, brokenStorage);
  assert.equal(result.isNewBest, true);
  assert.equal(result.bestScore, 25);
});

test('computeRunMetrics handles zero, hits-only, and mixed rounds without exceeding 100% accuracy', () => {
  assert.deepEqual(computeRunMetrics(0, 0, 30_000), { cps: 0, accuracy: 0 });
  assert.deepEqual(computeRunMetrics(30, 10, 10_000), { cps: 3, accuracy: 75 });
  assert.deepEqual(computeRunMetrics(15, 0, 5_000), { cps: 3, accuracy: 100 });
});

test('saveBestMetrics and loadBestMetrics persist bounded run stats and ignore corrupted entries', () => {
  const storage = createMemoryStorage();
  saveBestMetrics('coordination', 'short', { hits: 22.8, accuracy: 120, cps: 3.66 }, storage);
  const loaded = loadBestMetrics(storage);
  assert.deepEqual(loaded.coordination_short, { hits: 22, accuracy: 100, cps: 3.7 });

  const corrupt: StorageLike = {
    getItem: () => JSON.stringify({ period_short: { hits: 0, accuracy: 0, cps: 0 }, bad: 'x' }),
    setItem: () => {},
  };
  assert.deepEqual(loadBestMetrics(corrupt), {});
});
