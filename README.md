# PulseBoard

A real-time operations dashboard with a dependency-free SVG chart, a live event log, SQLite time-series storage and a deterministic metric simulator.

## Problem it solves

Status pages often show static fake numbers. PulseBoard generates reproducible metrics, stores them, and pushes new readings to every open dashboard immediately — useful as a demo of SSE, streaming UI and simple time-series aggregation without any frontend or real-time framework.

## Features

- `GET /api/events`: Server-Sent Events stream with an initial `snapshot` and a `metrics` event for every new sample; heartbeats and automatic client reconnect.
- `GET /api/metrics?limit=...`: latest sample, bounded history and aggregates (average CPU, p95 latency, max error rate, requests/minute).
- `POST /api/simulate`: append 1–240 samples from the API (the dashboard's "+ Sample" button uses this).
- Deterministic simulator based on a seeded mulberry32 PRNG; periodic incident pattern every 37 ticks (visible as higher CPU, errors and latency).
- SQLite `metrics` time series with a persisted tick counter, so the CLI and the live server never generate duplicate ticks.
- Pure aggregation module: linear-interpolated `percentile`, `rollingAverage`, `summarize` and an SVG `sparkline`.
- Dark dashboard with live stat cards, CPU/latency chart, incident markers and scrolling event log; static paths are guarded against traversal.

## Stack

Node 26 built-ins only: `node:http`, `node:sqlite`, `node:fs`, `node:crypto` is not needed (PRNG is deterministic arithmetic). Plain HTML/CSS/JS with inline SVG. Zero dependencies, no build step.

## Quickstart

```bash
cd pulseboard
npm run simulate -- 60      # optional: prefill 60 deterministic samples
npm start                   # http://localhost:3100
npm test
```

The server also prefills 40 samples on an empty database and emits one live sample every 2 seconds. To only replay history:

```bash
LIVE_SIMULATION=0 PREFILL=0 PORT=3101 DB_PATH=/tmp/pulse.db npm start
SIMULATE_INTERVAL_MS=500 npm start   # faster live updates
```

`SIMULATE_INTERVAL_MS` controls how often new samples are emitted; the simulator's sample timestamps use a fixed 2-second step persisted in SQLite so CLI and server output stays consistent.

Open `http://localhost:3100`; the connection badge turns green when the SSE stream is open.

## Why SSE instead of WebSocket?

Metrics flow one way — server to browser. SSE is a plain long-lived HTTP response with `text/event-stream`, so it needs no protocol upgrade, handshake library, ping/pong framing or reconnect logic on the server: browsers provide `EventSource`, which reconnects automatically and can resume with `Last-Event-ID` if needed. It also passes through ordinary HTTP proxies. A WebSocket would only be justified if the browser had to stream back to the server at high frequency; here the browser sends ordinary POSTs when it wants to inject a sample.

## Architecture / file map

```
pulseboard/
├── package.json             # scripts: start, simulate, test
├── src/
│   ├── aggregate.js         # pure percentile / rolling average / summary / sparkline
│   ├── simulator.js         # seeded PRNG + pure generateSample(s)
│   ├── store.js             # SQLite connection, schema, tick reservation, queries
│   ├── app.js               # HTTP routing, SSE hub, JSON errors, static files
│   └── server.js            # listener, prefill, live sampling interval
├── scripts/simulate.js      # CLI: npm run simulate -- <count>
├── public/
│   ├── index.html           # dashboard shell
│   ├── styles.css           # dark ops-console styling
│   └── app.js               # EventSource client, SVG chart, event log
└── test/
    ├── aggregate.test.js    # statistics unit tests
    ├── simulator.test.js    # determinism and CLI parsing
    └── api.test.js          # API, SSE broadcast and static-file tests
```

The simulator and aggregation modules have no I/O; the store owns all SQL and transactional tick allocation; the HTTP layer only routes and formats.

## API examples

```bash
curl http://localhost:3100/api/health
curl 'http://localhost:3100/api/metrics?limit=30'
curl -N http://localhost:3100/api/events          # stream: snapshot, then metrics events
curl -X POST -H 'Content-Type: application/json' \
  -d '{"count":5}' http://localhost:3100/api/simulate
```

Example SSE frame:

```
event: metrics
data: {"sample":{"tick":61,"ts":1762220761000,"cpu":47.2,...},"summary":{"count":120,...},"count":145}
```

## Tests

```bash
npm test
```

Runs `node --test` with `node:assert/strict`: aggregation math, PRNG determinism, CLI parsing, API shape, validation, real SSE delivery (fetch stream reader), and static traversal protection. Tests use a temp `DB_PATH`, a fixed clock and port 0.

## Next steps

1. Add alerting rules (CPU > 85% twice in a row) with a `/api/alerts` feed.
2. Persist a 24-hour rollup table so long-range charts stay fast.
3. Add service/host dimensions and filtering in the dashboard.
4. Support hot-reloadable simulation profiles (e.g. traffic spike, memory leak).
5. Add an acknowledgement workflow for incidents and export to CSV.
