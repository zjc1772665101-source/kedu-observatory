// Loopback-only HTTP server for Oregon wake relay + optional local-only admin control socket.
// Never binds 0.0.0.0, never logs credentials/URLs/bodies, rejects Origin & Content-Encoding.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { chmodSync, existsSync, readFileSync, unlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assert, parseCanonicalJson, REG } from './control.mjs';
import { equal } from './wire.mjs';
import { createWakeService } from './service.mjs';

const MAX_BODY = 16384;
const HEADERS = {
  'content-type': 'application/json',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff'
};

function readBody(req, limit = MAX_BODY) {
  return new Promise((resolve, reject) => {
    const len = req.headers['content-length'];
    if (len !== undefined && (!/^\d+$/.test(String(len)) || Number(len) > limit)) {
      reject(Error('too_large'));
      return;
    }
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) {
        req.destroy();
        reject(Error('too_large'));
      } else {
        chunks.push(chunk);
      }
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => reject(Error('io')));
  });
}

function writeJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, { ...HEADERS, 'content-length': Buffer.byteLength(payload) });
  res.end(payload);
}

export function startWakeServer({
  service,
  host = '127.0.0.1',
  port = 18930,
  path = REG,
  authToken,
  requireCfRay = false,
  controlSocket = null,
  controlPort = null,
  controlToken = null
}) {
  assert(host === '127.0.0.1' || host === '::1', 'loopback_only');
  assert(typeof path === 'string' && path.startsWith('/') && path.endsWith(REG) && !path.includes('..') && !path.includes('//'), 'path');
  assert(typeof authToken === 'string' && authToken.length >= 32 && authToken.length <= 256 && /^[!-~]+$/.test(authToken), 'auth_token');

  const server = createServer(async (req, res) => {
    try {
      if (req.method !== 'POST' || req.url !== path) {
        writeJson(res, 404, { error: 'not_found' });
        return;
      }
      if (req.headers.origin !== undefined || req.headers['content-encoding'] !== undefined) {
        writeJson(res, 403, { error: 'denied' });
        return;
      }
      if (!/^application\/json(?:; *charset=utf-8)?$/i.test(String(req.headers['content-type'] || ''))) {
        writeJson(res, 400, { error: 'bad_type' });
        return;
      }
      if (requireCfRay && !req.headers['cf-ray']) {
        writeJson(res, 403, { error: 'denied' });
        return;
      }
      const presented = req.headers['x-kedu-relay-auth'];
      if (typeof presented !== 'string' || !equal(presented, authToken)) {
        writeJson(res, 403, { error: 'denied' });
        return;
      }
      const raw = await readBody(req, MAX_BODY);
      const obj = parseCanonicalJson(raw);
      const encryptedReply = await service.handleEncrypted(obj);
      writeJson(res, 200, encryptedReply);
    } catch {
      if (!res.headersSent) writeJson(res, 403, { error: 'denied' });
    }
  });
  server.requestTimeout = 10000;
  server.headersTimeout = 5000;
  server.keepAliveTimeout = 15000;

  let adminServer = null;
  if (controlSocket || controlPort !== null) {
    adminServer = createServer(async (req, res) => {
      try {
        if (controlToken && !equal(String(req.headers['x-kedu-admin-token'] || ''), controlToken)) {
          writeJson(res, 403, { error: 'denied' });
          return;
        }
        if (req.method === 'GET' && req.url === '/admin/status') {
          writeJson(res, 200, service.status());
          return;
        }
        if (req.method === 'POST' && ['/admin/disable', '/admin/enable', '/admin/withdraw'].includes(req.url)) {
          const op = req.url.slice('/admin/'.length);
          const result = op === 'disable' ? service.disable() : op === 'enable' ? service.enable() : service.withdraw();
          writeJson(res, 200, result);
          return;
        }
        writeJson(res, 404, { error: 'not_found' });
      } catch {
        if (!res.headersSent) writeJson(res, 500, { error: 'fault' });
      }
    });
  }

  async function listen() {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => resolve());
    });
    if (adminServer) {
      if (controlSocket) {
        if (existsSync(controlSocket)) unlinkSync(controlSocket);
        await new Promise((resolve, reject) => {
          adminServer.once('error', reject);
          adminServer.listen(controlSocket, () => resolve());
        });
        if (process.platform !== 'win32') chmodSync(controlSocket, 0o600);
      } else {
        await new Promise((resolve, reject) => {
          adminServer.once('error', reject);
          adminServer.listen(controlPort, '127.0.0.1', () => resolve());
        });
      }
    }
    const addr = server.address();
    const adminAddr = adminServer ? adminServer.address() : null;
    return { port: typeof addr === 'object' ? addr.port : port, adminAddr };
  }

  async function close() {
    await new Promise(resolve => server.close(() => resolve()));
    if (adminServer) {
      await new Promise(resolve => adminServer.close(() => resolve()));
      if (controlSocket && existsSync(controlSocket)) {
        try { unlinkSync(controlSocket); } catch {}
      }
    }
    await service.close();
  }

  return Object.freeze({ listen, close, server, adminServer });
}

function loadEnvFile(filePath) {
  const out = {};
  for (const line of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return out;
}

async function main() {
  const envFile = process.env.KEDU_WAKE_ENV_FILE;
  const cfg = envFile ? { ...loadEnvFile(envFile), ...process.env } : process.env;
  const service = createWakeService({
    scope: cfg.KEDU_MESSAGE_SCOPE,
    epoch: Number(cfg.KEDU_MESSAGE_EPOCH),
    ownerTag: cfg.KEDU_MESSAGE_OWNER_TAG || 'site-derived',
    roomTag: cfg.KEDU_MESSAGE_ROOM_TAG,
    controlKey: cfg.KEDU_MESSAGE_CONTROL_KEY,
    vaultKey: cfg.KEDU_WAKE_VAULT_KEY,
    dir: cfg.KEDU_WAKE_STATE_DIR,
    expiry: cfg.KEDU_MESSAGE_EXPIRY ? Number(cfg.KEDU_MESSAGE_EXPIRY) : null
  });
  const srv = startWakeServer({
    service,
    host: cfg.KEDU_WAKE_HOST || '127.0.0.1',
    port: Number(cfg.KEDU_WAKE_PORT || 18930),
    path: cfg.KEDU_WAKE_PATH || REG,
    authToken: cfg.KEDU_WAKE_AUTH_TOKEN,
    requireCfRay: cfg.KEDU_WAKE_REQUIRE_CF_RAY === '1',
    controlSocket: cfg.KEDU_WAKE_CONTROL_SOCKET || null
  });
  const { port } = await srv.listen();
  const pathSha256 = createHash('sha256').update(cfg.KEDU_WAKE_PATH || REG).digest('hex');
  console.log(JSON.stringify({ event: 'kedu_wake_started', port, pathSha256, status: service.status() }));

  let stopping = false;
  const shutdown = async sig => {
    if (stopping) return;
    stopping = true;
    console.log(JSON.stringify({ event: 'kedu_wake_stopping', signal: sig }));
    await srv.close();
    process.exit(0);
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(err => {
    console.error(JSON.stringify({ event: 'kedu_wake_fatal', code: err?.message || 'fatal' }));
    process.exit(1);
  });
}
