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
  loadBestScores,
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

test('getTargetHitPoints awards 3, 2, 1 from center outward', () => {
  const radius = 38;
  assert.equal(getTargetHitPoints(0, 0, radius), 3);
  assert.equal(getTargetHitPoints(6, 6, radius), 3); // distance ~8.48 -> ratio ~0.223 <= 0.25
  assert.equal(getTargetHitPoints(15, 0, radius), 2); // ratio ~0.395 <= 0.62
  assert.equal(getTargetHitPoints(23, 0, radius), 2); // ratio ~0.605 <= 0.62
  assert.equal(getTargetHitPoints(28, 0, radius), 1); // ratio ~0.737 > 0.62
  assert.equal(getTargetHitPoints(0, -35, radius), 1);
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

test('generateRandomTargetPosition stays within safe bounds across many samples', () => {
  let pos = { ...CENTER_TARGET_POSITION };
  for (let i = 0; i < 100; i++) {
    pos = generateRandomTargetPosition(pos);
    assert.ok(pos.xPercent >= TARGET_BOUNDS.minX && pos.xPercent <= TARGET_BOUNDS.maxX);
    assert.ok(pos.yPercent >= TARGET_BOUNDS.minY && pos.yPercent <= TARGET_BOUNDS.maxY);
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

test('computeRunMetrics handles zero and active rounds cleanly based on hits', () => {
  assert.deepEqual(computeRunMetrics(0, 0, 30_000), { cps: 0, accuracy: 0 });
  assert.deepEqual(computeRunMetrics(30, 10, 10_000), { cps: 3, accuracy: 75 });
});
