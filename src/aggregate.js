/** Pure time-series math. No I/O, no dependencies. */

export function percentile(values, p) {
  if (!Array.isArray(values) || values.length === 0) return null;
  if (!Number.isFinite(p) || p < 0 || p > 100) throw new RangeError('Percentile must be between 0 and 100.');
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (p / 100) * (sorted.length - 1);
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  return sorted[low] + (sorted[high] - sorted[low]) * (rank - low);
}

export function rollingAverage(values, window = 5) {
  if (!Number.isInteger(window) || window < 1) throw new RangeError('Window must be a positive integer.');
  let sum = 0;
  const result = [];
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
    if (i >= window) sum -= values[i - window];
    result.push(sum / Math.min(i + 1, window));
  }
  return result;
}

export function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function summarize(samples) {
  if (!Array.isArray(samples)) throw new TypeError('samples must be an array');
  if (samples.length === 0) {
    return { count: 0, avgCpu: null, p95LatencyMs: null, maxErrorRate: null, requestsPerMinute: null };
  }
  const cpu = samples.map((s) => s.cpu);
  const latency = samples.map((s) => s.latencyMs);
  const errors = samples.map((s) => s.errorRate);
  return {
    count: samples.length,
    avgCpu: round(cpu.reduce((a, b) => a + b, 0) / cpu.length, 1),
    p95LatencyMs: round(percentile(latency, 95), 1),
    maxErrorRate: round(Math.max(...errors), 2),
    requestsPerMinute: Math.round(samples[samples.length - 1].requests * 30),
  };
}

/** Builds an SVG polyline point list inside a 0..width x 0..height viewBox. */
export function sparkline(values, width = 100, height = 28) {
  if (!Array.isArray(values) || values.length === 0) return '';
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  return values.map((value, index) => {
    const x = values.length === 1 ? width / 2 : (index / (values.length - 1)) * width;
    const y = height - ((value - min) / span) * height;
    return `${round(x, 1)},${round(y, 1)}`;
  }).join(' ');
}
