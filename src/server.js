import { createServer } from 'node:http';
import { summarize } from './aggregate.js';
import { createApp, createHub } from './app.js';
import { createStore, openDb } from './store.js';

const port = Number(process.env.PORT) || 3100;
const live = !['0', 'false', 'no'].includes((process.env.LIVE_SIMULATION || '').toLowerCase());
const emitEveryMs = Math.max(250, Number(process.env.SIMULATE_INTERVAL_MS) || 2000);
const prefill = process.env.PREFILL === '0' ? 0 : 40;

const db = openDb();
const store = createStore(db);
const hub = createHub();
const server = createServer(createApp({ store, hub }));

function publish(sample) {
  hub.broadcast('metrics', {
    sample,
    latest: sample,
    summary: summarize(store.history(120)),
    count: store.count(),
  });
}

server.listen(port, () => {
  console.log(`PulseBoard listening on http://localhost:${port}`);
  if (store.count() === 0 && prefill > 0) {
    const samples = store.append(prefill);
    console.log(`Prefilled ${samples.length} historical samples.`);
  }
  if (live) {
    const timer = setInterval(() => publish(store.append(1)[0]), emitEveryMs);
    timer.unref();
    console.log(`Live simulator emitting one sample every ${emitEveryMs} ms.`);
  }
});

function shutdown() {
  server.close(() => {
    hub.closeAll();
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
