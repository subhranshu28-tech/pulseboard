import { fileURLToPath } from 'node:url';
import { summarize } from '../src/aggregate.js';
import { createStore, openDb } from '../src/store.js';

export function parseCount(args) {
  const raw = args[0] ?? '30';
  const count = Number(raw);
  if (!Number.isInteger(count) || count < 1 || count > 10000) {
    throw new RangeError('Usage: node scripts/simulate.js <1..10000> samples');
  }
  return count;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    const count = parseCount(process.argv.slice(2));
    const db = openDb();
    const store = createStore(db);
    const samples = store.append(count);
    const summary = summarize(store.history(120));
    console.log(`Appended ${samples.length} samples (ticks ${samples[0].tick}-${samples[samples.length - 1].tick}).`);
    console.log(`Latest: CPU ${samples.at(-1).cpu}% · latency ${samples.at(-1).latencyMs} ms · errors ${samples.at(-1).errorRate}% · ${samples.at(-1).requests} req/2s`);
    console.log(`Rolling 120-sample summary: ${JSON.stringify(summary)}`);
    db.close();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
