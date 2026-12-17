import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CENTER_TARGET_POSITION,
  DURATION_OPTIONS,
  DURATION_SECONDS,
  MODE_OPTIONS,
} from './game';

test('DURATION_OPTIONS matches DURATION_SECONDS and includes short (30s) as first default', () => {
  assert.equal(DURATION_OPTIONS.length, 3);
  assert.equal(DURATION_OPTIONS[0].id, 'short');
  assert.equal(DURATION_SECONDS.short, 30);
  assert.equal(DURATION_SECONDS.average, 60);
  assert.equal(DURATION_SECONDS.long, 180);

  for (const option of DURATION_OPTIONS) {
    assert.equal(option.seconds, DURATION_SECONDS[option.id]);
    assert.ok(option.label.length > 0);
    assert.ok(option.badge.endsWith('s'));
  }
});

test('MODE_OPTIONS exposes period and coordination modes with complete copy', () => {
  const ids = MODE_OPTIONS.map((m) => m.id);
  assert.deepEqual(ids, ['period', 'coordination']);

  for (const mode of MODE_OPTIONS) {
    assert.ok(mode.label.length > 0);
    assert.ok(mode.shortRule.length > 0);
    assert.ok(mode.description.length > 0);
  }
});

test('CENTER_TARGET_POSITION is centered at 50% / 50%', () => {
  assert.deepEqual(CENTER_TARGET_POSITION, { xPercent: 50, yPercent: 50 });
});
