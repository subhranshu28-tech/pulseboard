import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, createHub } from '../src/app.js';
import { createStore, openDb } from '../src/store.js';

const BASE_TIME = 1_700_000_000_000;

async function makeServer(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pulseboard-test-'));
  const db = openDb(join(dir, 'metrics.db'));
  const store = createStore(db, { baseTime: BASE_TIME, intervalMs: 1000 });
  store.append(60);
  const hub = createHub();
  const server = createServer(createApp({ store, hub }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    hub.closeAll();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return { base, store, hub };
}

async function json(base, path, options = {}) {
  const { method = 'GET', body } = options;
  const response = await fetch(`${base}${path}`, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

async function readUntil(reader, needle, decoder) {
  let text = '';
  while (!text.includes(needle)) {
    const { value, done } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  return text;
}

test('health and metrics endpoints expose current values and history', async (t) => {
  const { base, store } = await makeServer(t);
  const health = await json(base, '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.status, 'ok');
  assert.equal(health.body.samples, 60);

  const metrics = await json(base, '/api/metrics?limit=10');
  assert.equal(metrics.status, 200);
  assert.equal(metrics.body.samples.length, 10);
  assert.equal(metrics.body.count, 60);
  assert.equal(metrics.body.tick, 60);
  assert.equal(metrics.body.latest.tick, 59);
  assert.equal(metrics.body.summary.count, 10);
  assert.equal(metrics.body.samples.at(-1).ts, BASE_TIME + 59 * 1000);
  assert.equal((await json(base, '/api/metrics?limit=9999')).body.samples.length, store.count());
});

test('simulate endpoint appends samples, validates input and broadcasts', async (t) => {
  const { base, hub } = await makeServer(t);
  const bad = await json(base, '/api/simulate', { method: 'POST', body: { count: 0 } });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.code, 'INVALID_COUNT');
  const before = (await json(base, '/api/health')).body.samples;

  const result = await json(base, '/api/simulate', { method: 'POST', body: { count: 3 } });
  assert.equal(result.status, 201);
  assert.equal(result.body.appended, 3);
  assert.equal((await json(base, '/api/health')).body.samples, before + 3);
  assert.equal(hub.size, 0);
});

test('SSE sends a snapshot and streams new metric events', async (t) => {
  const { base } = await makeServer(t);
  const controller = new AbortController();
  const response = await fetch(`${base}/api/events`, { signal: controller.signal });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/event-stream/);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const initial = await readUntil(reader, 'event: snapshot', decoder);
  assert.match(initial, /"count":60/);

  await json(base, '/api/simulate', { method: 'POST', body: { count: 1 } });
  const streamed = await readUntil(reader, 'event: metrics', decoder);
  assert.match(streamed, /"tick":60/);
  controller.abort();
});

test('static dashboard is served and traversal is blocked', async (t) => {
  const { base } = await makeServer(t);
  const html = await fetch(`${base}/`);
  assert.equal(html.status, 200);
  assert.match(await html.text(), /PulseBoard/);
  const script = await fetch(`${base}/app.js`);
  assert.match(script.headers.get('content-type'), /javascript/);
  const traversal = await fetch(`${base}/%2e%2e%2f%2e%2e%2fpackage.json`);
  assert.equal(traversal.status, 403);
  assert.equal((await fetch(`${base}/missing.css`)).status, 404);
});
