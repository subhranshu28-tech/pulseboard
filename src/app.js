import { readFileSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { summarize } from './aggregate.js';

const DEFAULT_PUBLIC_ROOT = fileURLToPath(new URL('../public/', import.meta.url));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};

class HttpError extends Error {
  constructor(message, status = 400, code = 'BAD_REQUEST') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendError(res, error) {
  if (!(error instanceof HttpError)) console.error('[pulseboard]', error);
  const status = error instanceof HttpError ? error.status : 500;
  sendJson(res, status, {
    error: {
      code: error instanceof HttpError ? error.code : 'INTERNAL_ERROR',
      message: status === 500 ? 'Unexpected server error.' : error.message,
    },
  });
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16 * 1024) throw new HttpError('Body too large.', 413, 'BODY_TOO_LARGE');
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    return value;
  } catch {
    throw new HttpError('Body must be a JSON object.', 400, 'INVALID_JSON');
  }
}

/** Tiny SSE fan-out: no WebSocket or third-party pub/sub needed. */
export function createHub() {
  const clients = new Set();
  return {
    add(res) { clients.add(res); },
    remove(res) { clients.delete(res); },
    get size() { return clients.size; },
    broadcast(event, payload) {
      const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
      for (const res of clients) {
        try {
          res.write(frame);
        } catch {
          clients.delete(res);
        }
      }
    },
    closeAll() {
      for (const res of clients) res.end();
      clients.clear();
    },
  };
}

function serveStatic(pathname, method, res, root) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    throw new HttpError('Malformed URL.', 400, 'MALFORMED_URL');
  }
  if (decoded.includes('\0')) throw new HttpError('Malformed URL.', 400, 'MALFORMED_URL');
  if (decoded === '/' || decoded === '') decoded = '/index.html';
  const base = resolve(root);
  const filePath = resolve(base, `.${decoded}`);
  if (filePath !== base && !filePath.startsWith(base + sep)) {
    throw new HttpError('Forbidden.', 403, 'FORBIDDEN');
  }
  let stat;
  try {
    stat = statSync(filePath);
  } catch {
    throw new HttpError('Not found.', 404, 'NOT_FOUND');
  }
  if (!stat.isFile()) throw new HttpError('Not found.', 404, 'NOT_FOUND');
  res.writeHead(200, {
    'Content-Type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': 'no-cache',
  });
  res.end(method === 'HEAD' ? undefined : readFileSync(filePath));
}

export function createApp({ store, hub, publicRoot = DEFAULT_PUBLIC_ROOT }) {
  return async function app(req, res) {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const path = url.pathname;
      const method = req.method || 'GET';

      if (path.startsWith('/api/')) {
        if (path === '/api/health' && method === 'GET') {
          return sendJson(res, 200, {
            status: 'ok',
            service: 'pulseboard',
            samples: store.count(),
            sseClients: hub.size,
            uptimeSeconds: Math.round(process.uptime()),
          });
        }
        if (path === '/api/metrics' && method === 'GET') {
          const samples = store.history(url.searchParams.get('limit') || 120);
          return sendJson(res, 200, {
            latest: store.latest(),
            samples,
            summary: summarize(samples),
            count: store.count(),
            tick: store.currentTick(),
          });
        }
        if (path === '/api/events' && method === 'GET') {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no',
          });
          res.write('retry: 3000\n\n');
          const samples = store.history(120);
          res.write(`event: snapshot\ndata: ${JSON.stringify({
            latest: store.latest(), samples, summary: summarize(samples), count: store.count(),
          })}\n\n`);
          hub.add(res);
          const heartbeat = setInterval(() => {
            try { res.write(': heartbeat\n\n'); } catch { /* client gone */ }
          }, 15000);
          req.on('close', () => {
            clearInterval(heartbeat);
            hub.remove(res);
          });
          return;
        }
        if (path === '/api/simulate' && method === 'POST') {
          const body = await readJson(req);
          const count = body.count ?? 1;
          if (!Number.isInteger(count) || count < 1 || count > 240) {
            throw new HttpError('count must be an integer between 1 and 240.', 400, 'INVALID_COUNT');
          }
          const appended = store.append(count);
          const samples = store.history(120);
          hub.broadcast('metrics', {
            sample: appended[appended.length - 1],
            latest: appended[appended.length - 1],
            summary: summarize(samples),
            count: store.count(),
          });
          return sendJson(res, 201, { appended: appended.length, latest: appended[appended.length - 1] });
        }
        throw new HttpError('API endpoint not found.', 404, 'NOT_FOUND');
      }

      if (method !== 'GET' && method !== 'HEAD') {
        throw new HttpError('Method not allowed.', 405, 'METHOD_NOT_ALLOWED');
      }
      return serveStatic(path, method, res, publicRoot);
    } catch (error) {
      if (!res.headersSent) sendError(res, error);
      else res.destroy();
    }
  };
}
