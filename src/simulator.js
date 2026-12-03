import { round } from './aggregate.js';

export const DEFAULT_SEED = 20261203;
export const DEFAULT_INTERVAL_MS = 2000;

/** Deterministic 32-bit PRNG (mulberry32). Same seed always yields the same stream. */
export function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Pure sample generator: the metrics for a tick depend only on (seed, tick).
 * Timestamps are derived from baseTime so tests can use a fixed clock.
 */
export function generateSample(tick, {
  seed = DEFAULT_SEED,
  baseTime = 0,
  intervalMs = DEFAULT_INTERVAL_MS,
} = {}) {
  if (!Number.isInteger(tick) || tick < 0) throw new RangeError('tick must be a non-negative integer');
  const rand = mulberry32((seed + Math.imul(tick, 2654435761)) >>> 0);
  const wave = Math.sin(tick / 9);
  const incident = tick % 37 === 0 && tick > 0;
  const jitter = () => rand() - 0.5;
  return {
    tick,
    ts: baseTime + tick * intervalMs,
    cpu: round(clamp(42 + 13 * wave + 9 * jitter() + (incident ? 21 : 0), 3, 99), 1),
    latencyMs: round(clamp(110 + 34 * wave + 42 * jitter() + (incident ? 180 : 0), 25, 950), 1),
    errorRate: round(clamp(0.5 + 0.6 * jitter() + (incident ? 2.4 : 0), 0, 9), 2),
    requests: Math.round(clamp(430 + 120 * wave + 90 * jitter() + (incident ? 260 : 0), 10, 2000)),
  };
}

export function generateSamples(count, options = {}) {
  if (!Number.isInteger(count) || count < 1) throw new RangeError('count must be a positive integer');
  const startTick = options.startTick ?? 0;
  return Array.from({ length: count }, (_, offset) => generateSample(startTick + offset, options));
}
