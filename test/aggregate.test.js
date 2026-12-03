import test from 'node:test';
import assert from 'node:assert/strict';
import { percentile, rollingAverage, round, sparkline, summarize } from '../src/aggregate.js';
import { generateSamples } from '../src/simulator.js';

test('percentile interpolates linearly and validates inputs', () => {
  assert.equal(percentile([1], 50), 1);
  assert.equal(percentile([1, 2, 3, 4], 50), 2.5);
  assert.equal(percentile([10, 20, 30, 40], 25), 17.5);
  assert.equal(percentile([1, 2, 3], 100), 3);
  assert.equal(percentile([], 50), null);
  assert.throws(() => percentile([1, 2], 101), RangeError);
  assert.throws(() => percentile([1, 2], -1), RangeError);
  assert.throws(() => percentile([1, 2], Number.NaN), RangeError);
});

test('rolling average keeps array length and uses only the window', () => {
  assert.deepEqual(rollingAverage([1, 2, 3, 4, 5], 3), [1, 1.5, 2, 3, 4]);
  assert.deepEqual(rollingAverage([2, 4], 1), [2, 4]);
  assert.deepEqual(rollingAverage([], 5), []);
  assert.throws(() => rollingAverage([1], 0), RangeError);
  assert.throws(() => rollingAverage([1], 1.5), RangeError);
});

test('round and sparkline map values into the viewBox', () => {
  assert.equal(round(1.2345, 2), 1.23);
  assert.equal(sparkline([], 100, 28), '');
  assert.equal(sparkline([5], 100, 28), '50,28');
  const points = sparkline([0, 5, 10], 100, 28).split(' ').map((p) => p.split(',').map(Number));
  assert.equal(points.length, 3);
  assert.deepEqual(points[0], [0, 28]);
  assert.deepEqual(points[2], [100, 0]);
});

test('summarize computed from generated samples', () => {
  const samples = generateSamples(30, { baseTime: 1000, intervalMs: 1000 });
  const summary = summarize(samples);
  assert.equal(summary.count, 30);
  assert.equal(summary.avgCpu, round(samples.reduce((a, s) => a + s.cpu, 0) / 30, 1));
  assert.equal(summary.p95LatencyMs, round(percentile(samples.map((s) => s.latencyMs), 95), 1));
  assert.equal(summary.maxErrorRate, Math.max(...samples.map((s) => s.errorRate)));
  assert.equal(summary.requestsPerMinute, samples.at(-1).requests * 30);
  assert.deepEqual(summarize([]), {
    count: 0, avgCpu: null, p95LatencyMs: null, maxErrorRate: null, requestsPerMinute: null,
  });
});
