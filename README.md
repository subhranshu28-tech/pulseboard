# PulseBoard

**A real-time operations dashboard with Server-Sent Events, a SQLite time series, and dependency-free SVG charts.**

![Node](https://img.shields.io/badge/node-%3E%3D22.5-339933?logo=node.js&logoColor=white)
![Runtime dependencies](https://img.shields.io/badge/runtime%20deps-0-2ea44f)
![Tests](https://img.shields.io/badge/tests-node%20--test-4c1)

PulseBoard streams synthetic infrastructure metrics from a Node server to a browser dashboard over SSE. Samples are persisted in SQLite, summarized with rolling statistics, and rendered as hand-built SVG sparklines — no chart library and no frontend framework.

## Highlights

- Live updates over **Server-Sent Events** (`/api/events`)
- SQLite time series with WAL mode and a bounded history window
- Rolling summary: average CPU, p95 latency, peak error rate, and requests/minute
- Deterministic metric simulator — the same seed always produces the same stream
- Periodic "incidents" make the charts visibly spike, which is useful for demos
- Automatic prefill of historical samples on first start
- Vanilla JS dashboard with SVG sparklines
- Zero runtime dependencies — uses `node:http`, `node:sqlite`

## Quick start

Requires **Node.js 22.5+** (for the built-in `node:sqlite` module).

```bash
npm start
# PulseBoard listening on http://localhost:3100
```

Open <http://localhost:3100>. On first run the server pre-fills 40 historical samples and then emits a new one every two seconds. No `npm install` is required.

Run the tests:

```bash
npm test
```

Generate a burst of samples without the browser:

```bash
npm run simulate -- 100
```

## API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Health, sample count, SSE clients, uptime |
| `GET` | `/api/metrics?limit=120` | Latest sample, history, and summary |
| `GET` | `/api/events` | SSE stream (`snapshot` + `metrics` events) |
| `POST` | `/api/simulate` | Append `{ "count": 1..240 }` samples and broadcast |

Each sample has the shape:

```json
{
  "tick": 42,
  "ts": 1764800000000,
  "cpu": 47.3,
  "latencyMs": 118.4,
  "errorRate": 0.62,
  "requests": 455
}
```

`/api/metrics` returns a summary like:

```json
{
  "count": 120,
  "avgCpu": 44.1,
  "p95LatencyMs": 161.8,
  "maxErrorRate": 2.9,
  "requestsPerMinute": 13650
}
```

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3100` | HTTP port |
| `DB_PATH` | `data/pulseboard.db` | SQLite database file |
| `LIVE_SIMULATION` | on | Set to `0`, `false`, or `no` to stop automatic emission |
| `SIMULATE_INTERVAL_MS` | `2000` | Emission interval (minimum 250 ms) |
| `PREFILL` | `40` | Historical samples to seed when the table is empty; `0` disables |

## Project layout

```
pulseboard/
├── src/
│   ├── server.js     # Listener, live simulator, graceful shutdown
│   ├── app.js        # HTTP routes, SSE hub, static files
│   ├── store.js      # SQLite schema and sample queries
│   ├── aggregate.js  # Pure percentile, rolling average, summary, sparkline math
│   └── simulator.js  # Deterministic metric generator
├── public/           # Dashboard (HTML/CSS/JS, SVG charts)
├── scripts/simulate.js
└── test/             # aggregate, API, and simulator suites
```

## How live updates work

1. The server appends a sample to SQLite and computes a rolling summary.
2. The SSE hub broadcasts a `metrics` event to every connected client.
3. New clients immediately receive a `snapshot` event with the latest 120 samples.
4. A heartbeat comment every 15 seconds keeps proxies from closing idle streams.

## Notes and limitations

- The metrics are **synthetic**, not collected from a real host. Swap `simulator.js` for a real collector if you need production telemetry.
- SSE is one-way by design; control actions use the small `POST /api/simulate` endpoint.
- The app assumes a single Node process writing to SQLite. It is a demo, not a horizontally scaled metrics store.

---

Part of [@subhranshu28-tech](https://github.com/subhranshu28-tech)'s project collection.
