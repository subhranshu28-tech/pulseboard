const state = { samples: [], latest: null, summary: null, events: [] };
const chart = document.getElementById('chart');
const cards = document.getElementById('cards');
const eventList = document.getElementById('events');
const clock = document.getElementById('clock');
const connection = document.getElementById('connection');
const connectionText = document.getElementById('connection-text');
const inject = document.getElementById('inject');

function fmt(value, digits = 1) {
  return typeof value === 'number' ? value.toFixed(digits) : '—';
}

function hhmmss(ts) {
  return new Date(ts).toLocaleTimeString([], { hour12: false });
}

function movingAverage(values, window = 7) {
  let sum = 0;
  return values.map((value, index) => {
    sum += value;
    if (index >= window) sum -= values[index - window];
    return sum / Math.min(index + 1, window);
  });
}

function sparkline(values, color) {
  if (values.length < 2) return '';
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 100},${28 - ((v - min) / span) * 26}`).join(' ');
  return `<svg width="100" height="30" viewBox="0 0 100 30" aria-hidden="true"><polyline points="${points}" fill="none" stroke="${color}" stroke-width="2"/></svg>`;
}

function renderCards() {
  const s = state.summary || {};
  const recent = state.samples.slice(-24);
  const cardsData = [
    { cls: 'accent-cpu', label: 'CPU load', value: fmt(state.latest?.cpu), unit: '%', foot: `avg ${fmt(s.avgCpu)}% over window`, spark: recent.map((x) => x.cpu), color: '#62e6b4' },
    { cls: 'accent-latency', label: 'p95 latency', value: fmt(s.p95LatencyMs, 0), unit: 'ms', foot: `now ${fmt(state.latest?.latencyMs, 0)} ms`, spark: recent.map((x) => x.latencyMs), color: '#79aaff' },
    { cls: 'accent-error', label: 'Error rate', value: fmt(state.latest?.errorRate, 2), unit: '%', foot: `peak ${fmt(s.maxErrorRate, 2)}% in window`, spark: recent.map((x) => x.errorRate), color: '#ff7a84' },
    { cls: '', label: 'Throughput', value: String(state.latest?.requests ?? '—'), unit: 'req / 2s', foot: `~${s.requestsPerMinute ?? '—'} req / min`, spark: recent.map((x) => x.requests), color: '#f5c76a' },
  ];
  cards.innerHTML = cardsData.map((c) => `
    <div class="card ${c.cls}">
      <div class="label">${c.label}</div>
      <div class="value">${c.value}<span class="unit"> ${c.unit}</span></div>
      <div class="foot">${c.foot}</div>
      ${sparkline(c.spark, c.color)}
    </div>`).join('');
}

function renderChart() {
  const samples = state.samples;
  if (samples.length < 2) {
    chart.innerHTML = '<p class="muted">Collecting samples…</p>';
    return;
  }
  const W = 900;
  const H = 260;
  const left = 42;
  const right = 858;
  const top = 12;
  const bottom = 228;
  const n = samples.length;
  const x = (i) => left + (i / (n - 1)) * (right - left);
  const yCpu = (v) => bottom - (Math.min(100, Math.max(0, v)) / 100) * (bottom - top);
  const latMax = Math.max(200, ...samples.map((s) => s.latencyMs)) * 1.15;
  const yLat = (v) => bottom - (v / latMax) * (bottom - top);
  const cpuPoints = samples.map((s, i) => `${x(i).toFixed(1)},${yCpu(s.cpu).toFixed(1)}`).join(' ');
  const latPoints = samples.map((s, i) => `${x(i).toFixed(1)},${yLat(s.latencyMs).toFixed(1)}`).join(' ');
  const avgPoints = movingAverage(samples.map((s) => s.cpu)).map((v, i) => `${x(i).toFixed(1)},${yCpu(v).toFixed(1)}`).join(' ');
  const area = `M ${x(0).toFixed(1)},${bottom} L ${cpuPoints.replaceAll(' ', ' L ')} L ${x(n - 1).toFixed(1)},${bottom} Z`;
  const grid = [0, 25, 50, 75, 100].map((v) => `
    <line class="gridline" x1="${left}" y1="${yCpu(v)}" x2="${right}" y2="${yCpu(v)}"/>
    <text class="axis" x="4" y="${yCpu(v) + 4}">${v}%</text>`).join('');
  const incidents = samples.map((s, i) => s.errorRate >= 2
    ? `<circle class="incident" cx="${x(i).toFixed(1)}" cy="${yCpu(s.cpu).toFixed(1)}" r="3.5"><title>error rate ${s.errorRate}%</title></circle>`
    : '').join('');
  chart.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="CPU and latency time series">
      <defs><linearGradient id="cpuGradient" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#62e6b4" stop-opacity=".28"/>
        <stop offset="100%" stop-color="#62e6b4" stop-opacity="0"/>
      </linearGradient></defs>
      ${grid}
      <path class="cpu-area" d="${area}"/>
      <polyline class="latency-line" points="${latPoints}"/>
      <polyline class="avg-line" points="${avgPoints}"/>
      <polyline class="cpu-line" points="${cpuPoints}"/>
      ${incidents}
      <text class="axis" x="${left}" y="252">${hhmmss(samples[0].ts)}</text>
      <text class="axis" x="${right}" y="252" text-anchor="end">${hhmmss(samples[n - 1].ts)}</text>
    </svg>`;
}

function renderEvents() {
  eventList.replaceChildren();
  if (state.events.length === 0) {
    const li = document.createElement('li');
    li.className = 'muted';
    li.textContent = 'Waiting for events…';
    eventList.append(li);
    return;
  }
  for (const event of state.events) {
    const li = document.createElement('li');
    if (event.alert) li.className = 'alert';
    const time = document.createElement('time');
    time.textContent = hhmmss(event.ts);
    const msg = document.createElement('span');
    msg.className = 'msg';
    msg.textContent = event.message;
    li.append(time, msg);
    eventList.append(li);
  }
}

function render() {
  renderCards();
  renderChart();
  renderEvents();
  clock.textContent = state.latest ? hhmmss(state.latest.ts) : '—';
}

function pushEvent(sample) {
  const alert = sample.errorRate >= 2 || sample.cpu >= 80;
  const message = alert
    ? `Anomaly: CPU ${fmt(sample.cpu)}%, errors ${fmt(sample.errorRate, 2)}%, latency ${fmt(sample.latencyMs, 0)} ms`
    : `tick ${sample.tick} · CPU ${fmt(sample.cpu)}% · ${sample.requests} req/2s · ${fmt(sample.latencyMs, 0)} ms`;
  state.events.unshift({ ts: sample.ts, message, alert });
  state.events = state.events.slice(0, 12);
}

function apply(payload, isStream) {
  if (payload.samples) state.samples = payload.samples.slice(-60);
  if (payload.latest) state.latest = payload.latest;
  if (payload.summary) state.summary = payload.summary;
  if (isStream && payload.sample) pushEvent(payload.sample);
  render();
}

function setConnection(kind, text) {
  connection.className = `connection ${kind}`;
  connectionText.textContent = text;
}

const source = new EventSource('/api/events');
source.addEventListener('snapshot', (event) => apply(JSON.parse(event.data), false));
source.addEventListener('metrics', (event) => apply(JSON.parse(event.data), true));
source.onopen = () => setConnection('live', 'Live');
source.onerror = () => setConnection('offline', 'Reconnecting…');

inject.addEventListener('click', async () => {
  inject.disabled = true;
  try {
    const response = await fetch('/api/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ count: 1 }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch (error) {
    setConnection('offline', `Inject failed: ${error.message}`);
  } finally {
    inject.disabled = false;
  }
});

(async function init() {
  try {
    const response = await fetch('/api/metrics?limit=60');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    apply(await response.json(), false);
  } catch (error) {
    const li = document.createElement('li');
    li.textContent = `Initial load failed: ${error.message}`;
    eventList.append(li);
  }
})();
