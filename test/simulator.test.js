import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSample, generateSamples, mulberry32 } from '../src/simulator.js';
import { parseCount } from '../scripts/simulate.js';

const OPTIONS = { seed: 42, baseTime: 1_700_000_000_000, intervalMs: 2000 };

test('PRNG is deterministic for a given seed', () => {
  const a = mulberry32(123);
  const b = mulberry32(123);
  assert.deepEqual(Array.from({ length: 5 }, () => a()), Array.from({ length: 5 }, () => b()));
  assert.notEqual(mulberry32(1)(), mulberry32(2)());
});

test('samples depend only on seed and tick, and timestamps are regular', () => {
  assert.deepEqual(generateSample(7, OPTIONS), generateSample(7, OPTIONS));
  assert.notDeepEqual(generateSample(7, OPTIONS), generateSample(8, OPTIONS));
  const sample = generateSample(3, OPTIONS);
  assert.equal(sample.ts, OPTIONS.baseTime + 3 * OPTIONS.intervalMs);
  assert.equal(sample.tick, 3);
  for (const key of ['cpu', 'latencyMs', 'errorRate', 'requests']) {
    assert.equal(typeof sample[key], 'number');
    assert.ok(Number.isFinite(sample[key]));
  }

  const batch = generateSamples(5, { ...OPTIONS, startTick: 10 });
  assert.deepEqual(batch.map((s) => s.tick), [10, 11, 12, 13, 14]);
  assert.equal(batch[1].ts - batch[0].ts, OPTIONS.intervalMs);
  assert.deepEqual(batch[0], generateSample(10, OPTIONS));
});

test('incident ticks are visibly worse and values stay in range', () => {
  const normal = generateSample(36, OPTIONS);
  const incident = generateSample(37, OPTIONS);
  assert.ok(incident.cpu > normal.cpu);
  assert.ok(incident.errorRate > normal.errorRate);
  const samples = generateSamples(200, OPTIONS);
  assert.ok(samples.every((s) => s.cpu >= 0 && s.cpu <= 100));
  assert.ok(samples.every((s) => s.errorRate >= 0 && s.errorRate <= 9));
  assert.ok(samples.every((s) => s.requests > 0));
  assert.throws(() => generateSample(-1, OPTIONS), RangeError);
  assert.throws(() => generateSamples(0, OPTIONS), RangeError);
});

test('simulate CLI count parsing rejects nonsense', () => {
  assert.equal(parseCount(['12']), 12);
  assert.equal(parseCount([]), 30);
  assert.throws(() => parseCount(['0']), RangeError);
  assert.throws(() => parseCount(['abc']), RangeError);
  assert.throws(() => parseCount(['10001']), RangeError);
});
