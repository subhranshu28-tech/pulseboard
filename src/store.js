import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DEFAULT_INTERVAL_MS, DEFAULT_SEED, generateSamples } from './simulator.js';

export const DEFAULT_DB_PATH = resolve('data/pulseboard.db');
export const MAX_HISTORY = 240;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS metrics (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  tick       INTEGER NOT NULL UNIQUE,
  ts         INTEGER NOT NULL,
  cpu        REAL NOT NULL,
  latency_ms REAL NOT NULL,
  error_rate REAL NOT NULL,
  requests   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_metrics_ts ON metrics(ts);
CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

export function openDb(dbPath = process.env.DB_PATH || DEFAULT_DB_PATH) {
  mkdirSync(dirname(resolve(dbPath)), { recursive: true });
  const db = new DatabaseSync(resolve(dbPath));
  db.exec('PRAGMA busy_timeout = 5000;');
  if (dbPath !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  return db;
}

export function createStore(db, options = {}) {
  function getMeta(key, fallback) {
    const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key);
    return row ? JSON.parse(row.value) : fallback;
  }

  function setMeta(key, value) {
    db.prepare(`INSERT INTO meta (key, value) VALUES (?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
      .run(key, JSON.stringify(value));
  }

  // Persist simulator settings so the CLI and a running server agree on
  // timestamps even when their live emission cadence differs.
  function setting(key, provided, fallback) {
    const existing = getMeta(key, null);
    const value = provided ?? existing ?? fallback;
    if (existing === null) setMeta(key, value);
    return value;
  }

  const seed = setting('seed', options.seed, DEFAULT_SEED);
  const intervalMs = setting('intervalMs', options.intervalMs, DEFAULT_INTERVAL_MS);
  const effectiveBaseTime = setting('baseTime', options.baseTime, Date.now());

  function rowsToSamples(rows) {
    return rows.map((row) => ({
      tick: row.tick,
      ts: row.ts,
      cpu: row.cpu,
      latencyMs: row.latency_ms,
      errorRate: row.error_rate,
      requests: row.requests,
    }));
  }

  function history(limit = 120) {
    const size = Math.min(Math.max(Number.parseInt(limit, 10) || 120, 1), MAX_HISTORY);
    const rows = db.prepare('SELECT * FROM metrics ORDER BY id DESC LIMIT ?').all(size);
    return rowsToSamples(rows).reverse();
  }

  function latest() {
    const row = db.prepare('SELECT * FROM metrics ORDER BY id DESC LIMIT 1').get();
    return row ? rowsToSamples([row])[0] : null;
  }

  function count() {
    return db.prepare('SELECT COUNT(*) AS n FROM metrics').get().n;
  }

  function currentTick() {
    return getMeta('tick', 0);
  }

  /** Appends deterministic samples, reserving tick numbers atomically. */
  function append(n = 1) {
    if (!Number.isInteger(n) || n < 1) throw new RangeError('n must be a positive integer');
    const inserted = [];
    db.exec('BEGIN IMMEDIATE');
    try {
      const startTick = currentTick();
      const samples = generateSamples(n, { seed, intervalMs, baseTime: effectiveBaseTime, startTick });
      const insert = db.prepare(`
        INSERT INTO metrics (tick, ts, cpu, latency_ms, error_rate, requests)
        VALUES (@tick, @ts, @cpu, @latencyMs, @errorRate, @requests)
      `);
      for (const sample of samples) {
        insert.run(sample);
        inserted.push(sample);
      }
      setMeta('tick', startTick + n);
      db.exec('COMMIT');
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch { /* keep original error */ }
      throw error;
    }
    return inserted;
  }

  return {
    history,
    latest,
    count,
    currentTick,
    append,
    get seed() { return seed; },
    get intervalMs() { return intervalMs; },
    get baseTime() { return effectiveBaseTime; },
  };
}
