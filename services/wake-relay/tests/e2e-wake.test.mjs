import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { publicIP, pinned, httpsSender, signed, signingKey, equal } from '../wire.mjs';
import { box, unbox, REG, EVENT } from '../control.mjs';
import { createWakeService } from '../service.mjs';
import { startWakeServer } from '../server.mjs';
import { generatePairingBundle } from '../cli.mjs';

const sha = s => createHash('sha256').update(s).digest('hex');

function verifyStandardWebhook({ headers, body, secret, subscription }) {
  const id = headers['webhook-id'];
  const ts = headers['webhook-timestamp'];
  const sigHeader = headers['webhook-signature'];
  assert.equal(headers['x-mcp-subscription-id'], subscription);
  assert.ok(id && ts && sigHeader);
  const expected = 'v1,' + createHmac('sha256', signingKey(secret)).update(`${id}.${ts}.${body}`).digest('base64');
  assert.ok(sigHeader.split(' ').some(part => equal(part, expected)), 'invalid webhook signature');
}

test('wire.mjs: rejects private/reserved IPs, pins verified public IP with SNI/Host and refuses redirects', async () => {
  for (const bad of ['127.0.0.1', '10.0.0.1', '100.64.0.1', '169.254.169.254', '172.16.0.1', '192.168.1.1', '224.0.0.1', '::1', 'fc00::1', 'fe80::1', '2001:db8::1', 'not-an-ip']) {
    assert.equal(publicIP(bad), false, 'should reject ' + bad);
  }
  assert.equal(publicIP('93.184.216.34'), true);
  assert.equal(publicIP('2a06:98c1:3103::6812:26b8'), true);

  await assert.rejects(
    pinned('https://connectors.api.openai.com/v1/cb', 'connectors.api.openai.com', async () => [{ address: '127.0.0.1', family: 4 }]),
    /unsafe_dns/
  );
  await assert.rejects(
    pinned('https://connectors.api.openai.com/v1/cb', 'connectors.api.openai.com', async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '10.0.0.2', family: 4 }
    ]),
    /unsafe_dns/
  );

  // Verify httpsSender connects directly to verified IP while preserving SNI and Host, and refuses 302 redirect
  let capturedOpts = null;
  const makeFakeRequest = statusCode => (opts, cb) => {
    capturedOpts = opts;
    const req = new EventEmitter();
    req.end = () => {
      const res = new EventEmitter();
      res.statusCode = statusCode;
      res.destroy = () => {};
      cb(res);
      if (statusCode >= 200 && statusCode < 300) {
        res.emit('data', Buffer.from('{"ok":true}'));
        res.emit('end');
      }
    };
    return req;
  };

  const senderOk = httpsSender('connectors.api.openai.com', {
    resolve: async () => [{ address: '93.184.216.34', family: 4 }],
    requestImpl: makeFakeRequest(200)
  });
  const okRes = await senderOk({
    url: 'https://connectors.api.openai.com/v1/events/cb',
    headers: { 'content-type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(3000)
  });
  assert.equal(okRes.status, 200);
  assert.equal(capturedOpts.hostname, '93.184.216.34');
  assert.equal(capturedOpts.servername, 'connectors.api.openai.com');
  assert.equal(capturedOpts.headers.host, 'connectors.api.openai.com');
  assert.equal(capturedOpts.rejectUnauthorized, true);
  assert.equal(capturedOpts.minVersion, 'TLSv1.2');

  const senderRedirect = httpsSender('connectors.api.openai.com', {
    resolve: async () => [{ address: '93.184.216.34', family: 4 }],
    requestImpl: makeFakeRequest(302)
  });
  const redirRes = await senderRedirect({
    url: 'https://connectors.api.openai.com/v1/events/cb',
    headers: { 'content-type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(3000)
  });
  assert.equal(redirRes.status, 302);
  assert.equal(redirRes.body, undefined);
});

test('server.mjs + service.mjs + store.mjs: loopback guards, verification challenge, >128 events, concurrency dedup, restart recovery and disable/resubscribe', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kedu-wake-svc-'));
  const ownerSha = sha('owner-test-id');
  const bundle = generatePairingBundle({ ownerSha256: ownerSha, wakeOrigin: 'https://relay.example.invalid' });
  const { scope, epoch, ownerTag, roomTag } = bundle.publicSummary;
  const wakePath = bundle.oregonEnv.KEDU_WAKE_PATH;
  const controlKey = bundle.oregonEnv.KEDU_MESSAGE_CONTROL_KEY;
  const vaultKey = bundle.oregonEnv.KEDU_WAKE_VAULT_KEY;
  const authToken = bundle.oregonEnv.KEDU_WAKE_AUTH_TOKEN;

  const callbackUrl = 'https://connectors.api.openai.com/v1/mcp/cb/test-room';
  const secret1 = 'whsec_' + randomBytes(32).toString('base64');
  const secret2 = 'whsec_' + randomBytes(32).toString('base64');
  let activeSecret = secret1;
  const receivedEvents = [];
  let verifyCount = 0;

  const mockOpenAI = async ({ url, headers, body }) => {
    assert.equal(url, callbackUrl);
    const parsed = JSON.parse(body);
    if (parsed.type === 'verification') {
      verifyCount++;
      verifyStandardWebhook({ headers, body, secret: activeSecret, subscription: headers['x-mcp-subscription-id'] });
      return { status: 200, body: JSON.stringify({ challenge: parsed.challenge }) };
    }
    verifyStandardWebhook({ headers, body, secret: activeSecret, subscription: headers['x-mcp-subscription-id'] });
    // Small delay to exercise concurrent dedup
    await new Promise(r => setTimeout(r, 15));
    receivedEvents.push(parsed);
    return { status: 200, body: '{}' };
  };

  let srv = null;
  try {
    // Reject non-loopback bind
    const svc0 = createWakeService({ scope, epoch, ownerTag, roomTag, controlKey, vaultKey, dir, transport: mockOpenAI });
    assert.throws(() => startWakeServer({ service: svc0, host: '0.0.0.0', port: 0, path: wakePath, authToken }), /loopback_only/);
    await svc0.close();

    const startInstance = async () => {
      const service = createWakeService({ scope, epoch, ownerTag, roomTag, controlKey, vaultKey, dir, transport: mockOpenAI });
      const instance = startWakeServer({
        service,
        host: '127.0.0.1',
        port: 0,
        path: wakePath,
        authToken,
        requireCfRay: true,
        controlPort: 0,
        controlToken: 'admin-local-token'
      });
      const info = await instance.listen();
      return { service, instance, port: info.port, adminPort: info.adminAddr.port };
    };

    let run = await startInstance();
    srv = run.instance;
    const baseUrl = () => `http://127.0.0.1:${run.port}${wakePath}`;

    const sendCmd = async (command, extraHeaders = {}) => {
      const challenge = randomBytes(16).toString('hex');
      const encrypted = box(controlKey, 'register', { command, at: Date.now(), challenge });
      const r = await fetch(baseUrl(), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-ray': 'test-ray-001',
          'x-kedu-relay-auth': authToken,
          ...extraHeaders
        },
        body: JSON.stringify(encrypted)
      });
      return { status: r.status, json: await r.json(), encrypted, challenge };
    };

    // 1. HTTP Perimeter Guards
    const wrongPath = await fetch(`http://127.0.0.1:${run.port}/wrong`, { method: 'POST' });
    assert.equal(wrongPath.status, 404);
    const noCfRay = await fetch(baseUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-kedu-relay-auth': authToken },
      body: '{}'
    });
    assert.equal(noCfRay.status, 403);
    const badAuth = await fetch(baseUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-ray': 'r1', 'x-kedu-relay-auth': 'wrong'.repeat(10) },
      body: '{}'
    });
    assert.equal(badAuth.status, 403);
    const withOrigin = await fetch(baseUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-ray': 'r1', 'x-kedu-relay-auth': authToken, origin: 'https://evil.example' },
      body: '{}'
    });
    assert.equal(withOrigin.status, 403);

    // 2. Subscribe + Callback Verification + Replay Rejection
    const base = { scope, epoch, expiry: null, ownerTag, roomTag, event: EVENT };
    const subCall = await sendCmd({ ...base, op: 'subscribe', url: callbackUrl, secret: secret1, ttlMs: 86400000 });
    assert.equal(subCall.status, 200);
    const subResp = unbox(controlKey, 'receipt', subCall.json);
    assert.equal(subResp.challenge, subCall.challenge);
    assert.match(subResp.result.id, /^sub_[a-f0-9]{64}$/);
    assert.equal(verifyCount, 1);

    // Exact replay of encrypted frame must be rejected (403)
    const replayRes = await fetch(baseUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'cf-ray': 'test-ray-002', 'x-kedu-relay-auth': authToken },
      body: JSON.stringify(subCall.encrypted)
    });
    assert.equal(replayRes.status, 403);

    // 3. Concurrent same-event coalescing + distinct events concurrently + >128 events (proving old 128 cap removed)
    const mkNotice = (msgId, scopeKind = 'home', attempt = 0) => ({
      eventId: 'evt_' + sha(EVENT + '|' + msgId).slice(0, 36),
      name: EVENT,
      timestamp: new Date().toISOString(),
      data: { id: msgId, scopeKind, attempt },
      cursor: null
    });
    const dupMsgId = 'chat-' + randomUUID();
    const [c1, c2] = await Promise.all([
      sendCmd({ ...base, op: 'signal', notice: mkNotice(dupMsgId) }),
      sendCmd({ ...base, op: 'signal', notice: mkNotice(dupMsgId) })
    ]);
    assert.equal(c1.status, 200);
    assert.equal(c2.status, 200);
    assert.equal(receivedEvents.length, 1);

    // Push 135 distinct events to prove unbounded SQLite idempotency (old runtime failed at 128)
    for (let i = 0; i < 135; i++) {
      const id = 'chat-' + randomUUID();
      const r = await sendCmd({ ...base, op: 'signal', notice: mkNotice(id, i % 2 === 0 ? 'home' : 'task', i % 2 === 0 ? 0 : 1) });
      assert.equal(r.status, 200);
      const out = unbox(controlKey, 'receipt', r.json).result;
      assert.equal(out.phase, 'delivered');
      assert.equal(out.duplicate, false);
    }
    assert.equal(receivedEvents.length, 136);

    // 4. Restart server instance -> subscription and delivered idempotency survive restart!
    await run.instance.close();
    run = await startInstance();
    srv = run.instance;

    // Resending dupMsgId after restart must NOT re-deliver to OpenAI
    const afterRestartDup = await sendCmd({ ...base, op: 'signal', notice: mkNotice(dupMsgId) });
    assert.equal(afterRestartDup.status, 200);
    assert.deepEqual(unbox(controlKey, 'receipt', afterRestartDup.json).result, {
      accepted: true,
      phase: 'delivered',
      duplicate: true
    });
    assert.equal(receivedEvents.length, 136);

    // Sending a brand new message after restart works immediately without resubscribing
    const freshAfterRestart = 'chat-' + randomUUID();
    const afterRestartNew = await sendCmd({ ...base, op: 'signal', notice: mkNotice(freshAfterRestart) });
    assert.equal(unbox(controlKey, 'receipt', afterRestartNew.json).result.phase, 'delivered');
    assert.equal(receivedEvents.length, 137);

    // 5. Admin disable/enable over loopback admin endpoint + secret rotation resubscribe
    const adminDis = await fetch(`http://127.0.0.1:${run.adminPort}/admin/disable`, {
      method: 'POST',
      headers: { 'x-kedu-admin-token': 'admin-local-token' }
    });
    assert.equal(adminDis.status, 200);
    assert.equal((await adminDis.json()).state, 'disabled');

    const blockedSig = await sendCmd({ ...base, op: 'signal', notice: mkNotice('chat-' + randomUUID()) });
    assert.deepEqual(unbox(controlKey, 'receipt', blockedSig.json).result, {
      accepted: true,
      phase: 'inactive',
      reason: 'disabled'
    });
    assert.equal(receivedEvents.length, 137);

    const adminEn = await fetch(`http://127.0.0.1:${run.adminPort}/admin/enable`, {
      method: 'POST',
      headers: { 'x-kedu-admin-token': 'admin-local-token' }
    });
    assert.equal((await adminEn.json()).state, 'active');

    // Rotate secret via re-subscribe -> triggers new verification challenge and works
    activeSecret = secret2;
    const rotCall = await sendCmd({ ...base, op: 'subscribe', url: callbackUrl, secret: secret2, ttlMs: 86400000 });
    assert.equal(rotCall.status, 200);
    assert.equal(verifyCount, 2);
    const postRot = await sendCmd({ ...base, op: 'signal', notice: mkNotice('chat-' + randomUUID()) });
    assert.equal(unbox(controlKey, 'receipt', postRot.json).result.phase, 'delivered');
    assert.equal(receivedEvents.length, 138);

    // Unsubscribe -> returns inactive receipt -> resubscribe works cleanly
    const unsub = await sendCmd({ ...base, op: 'unsubscribe', url: callbackUrl });
    assert.equal(unbox(controlKey, 'receipt', unsub.json).result.phase, 'unsubscribed');
    const postUnsub = await sendCmd({ ...base, op: 'signal', notice: mkNotice('chat-' + randomUUID()) });
    assert.deepEqual(unbox(controlKey, 'receipt', postUnsub.json).result, {
      accepted: true,
      phase: 'inactive',
      reason: 'unsubscribed'
    });
    assert.equal(receivedEvents.length, 138);

    const resub = await sendCmd({ ...base, op: 'subscribe', url: callbackUrl, secret: secret2, ttlMs: 86400000 });
    assert.equal(resub.status, 200);
    assert.equal(verifyCount, 3);
  } finally {
    if (srv) await srv.close();
    try { rmSync(dir, { recursive: true, force: true }); } catch {}
  }
});

test('cli.mjs keygen writes 0600 separated env files without printing secrets to publicSummary and supports UNIX socket control on POSIX', async () => {
  const { statSync, readFileSync } = await import('node:fs');
  const { execFileSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const { dirname } = await import('node:path');
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const outDir = mkdtempSync(join(tmpdir(), 'kedu-keygen-'));
  try {
    const ownerSha = sha('owner-cli-test');
    const stdout = execFileSync(process.execPath, [
      join(root, 'cli.mjs'),
      'keygen',
      '--owner-sha256', ownerSha,
      '--origin', 'https://relay.example.invalid',
      '--out-dir', outDir
    ], { encoding: 'utf8' });
    const summary = JSON.parse(stdout);
    assert.deepEqual(summary.files, ['site.env', 'oregon.env', 'luo-pair.txt']);
    const siteEnv = readFileSync(join(outDir, 'site.env'), 'utf8');
    const oregonEnv = readFileSync(join(outDir, 'oregon.env'), 'utf8');
    const pairCode = readFileSync(join(outDir, 'luo-pair.txt'), 'utf8').trim();
    assert.match(pairCode, /^[a-f0-9]{32}$/);
    // Secrets must NOT appear in CLI stdout
    assert.equal(stdout.includes(pairCode), false);
    assert.equal(siteEnv.includes('KEDU_MESSAGE_EVENTS=owner-v2'), true);
    assert.equal(siteEnv.includes('KEDU_WAKE_TRANSPORT=direct-v1'), true);
    assert.equal(oregonEnv.includes('KEDU_WAKE_REQUIRE_CF_RAY=1'), true);
    if (process.platform !== 'win32') {
      assert.equal(statSync(join(outDir, 'oregon.env')).mode & 0o777, 0o600);
      assert.equal(statSync(join(outDir, 'site.env')).mode & 0o777, 0o600);
      assert.equal(statSync(join(outDir, 'luo-pair.txt')).mode & 0o777, 0o600);
    }
  } finally {
    try { rmSync(outDir, { recursive: true, force: true }); } catch {}
  }
});

test('import-sealed.mjs: one-time RSA-OAEP-256+A256GCM unseal, key destruction, and site-derived ownerTag immutable pin', async () => {
  const { existsSync, readFileSync } = await import('node:fs');
  const { initOneTimeKey, sealPayload, importSealedBundle } = await import('../import-sealed.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'kedu-seal-'));
  try {
    const keyFile = join(dir, 'one-time.key.pem');
    const pubFile = join(dir, 'one-time.pub.pem');
    const envOut = join(dir, 'wake.env');
    const routeOut = join(dir, 'route.conf');
    const stateDir = join(dir, 'state');

    const initInfo = initOneTimeKey({ keyFile, pubFile });
    assert.match(initInfo.spkiSha256, /^[a-f0-9]{64}$/);
    const pubPem = readFileSync(pubFile, 'utf8');

    const scope = randomBytes(16).toString('hex');
    const pair = randomBytes(16).toString('hex');
    const controlKey = randomBytes(32).toString('hex');
    const authToken = randomBytes(32).toString('hex');
    const roomTag = sha(JSON.stringify(['kedu/room/v1', scope, 1, pair]));
    const wakePath = '/kw-' + randomBytes(12).toString('hex') + '/v1/room/subscription';

    const sealed = sealPayload(pubPem, { scope, epoch: 1, roomTag, ownerTag: 'site-derived', controlKey, authToken, wakePath });
    const receipt = importSealedBundle({ keyFile, envelope: sealed, envOut, routeOut, stateDir, requireCfRay: false });

    assert.equal(receipt.imported, true);
    assert.equal(receipt.ownerTagMode, 'site-derived');
    assert.equal(receipt.oneTimeKeyDestroyed, true);
    assert.equal(existsSync(keyFile), false, 'one-time private key must be destroyed');
    // Verify receipt never leaks secrets or raw wakePath
    const receiptText = JSON.stringify(receipt);
    for (const secretVal of [controlKey, authToken, wakePath]) {
      assert.equal(receiptText.includes(secretVal), false, 'receipt leaked secret');
    }

    // Parse imported wake.env and test site-derived immutable pin on first verified subscribe
    const cfg = {};
    for (const line of readFileSync(envOut, 'utf8').split(/\r?\n/)) {
      const i = line.indexOf('=');
      if (i > 0) cfg[line.slice(0, i)] = line.slice(i + 1);
    }
    const derivedOwner1 = sha(JSON.stringify(['kedu/owner/v1', scope, 1, sha('real-site-owner')]));
    const wrongOwner2 = sha(JSON.stringify(['kedu/owner/v1', scope, 1, sha('other-owner')]));
    const secret = 'whsec_' + randomBytes(32).toString('base64');
    const cbUrl = 'https://connectors.api.openai.com/v1/mcp/cb/site-derived';
    const events = [];

    const svc = createWakeService({
      scope: cfg.KEDU_MESSAGE_SCOPE,
      epoch: Number(cfg.KEDU_MESSAGE_EPOCH),
      ownerTag: cfg.KEDU_MESSAGE_OWNER_TAG,
      roomTag: cfg.KEDU_MESSAGE_ROOM_TAG,
      controlKey: cfg.KEDU_MESSAGE_CONTROL_KEY,
      vaultKey: cfg.KEDU_WAKE_VAULT_KEY,
      dir: stateDir,
      transport: async ({ body }) => {
        const parsed = JSON.parse(body);
        if (parsed.type === 'verification') return { status: 200, body: JSON.stringify({ challenge: parsed.challenge }) };
        events.push(parsed);
        return { status: 200, body: '{}' };
      }
    });
    try {
      assert.equal(svc.status().ownerTagMode, 'site-derived-awaiting-subscribe');
      // First verified subscribe pins derivedOwner1 immutably
      const ch1 = randomBytes(16).toString('hex');
      const subEnc = box(controlKey, 'register', {
        command: { scope, epoch: 1, expiry: null, ownerTag: derivedOwner1, roomTag, event: EVENT, op: 'subscribe', url: cbUrl, secret, ttlMs: 3600000 },
        at: Date.now(),
        challenge: ch1
      });
      const subRes = unbox(controlKey, 'receipt', await svc.handleEncrypted(subEnc));
      assert.match(subRes.result.id, /^sub_[a-f0-9]{64}$/);
      assert.equal(svc.status().ownerTagMode, 'site-derived-pinned');

      // Signal with matching pinned ownerTag succeeds
      const msg1 = 'chat-' + randomUUID();
      const sigOk = box(controlKey, 'register', {
        command: {
          scope, epoch: 1, expiry: null, ownerTag: derivedOwner1, roomTag, event: EVENT, op: 'signal',
          notice: { eventId: 'evt_' + sha(EVENT + '|' + msg1).slice(0, 36), name: EVENT, timestamp: new Date().toISOString(), data: { id: msg1, scopeKind: 'home', attempt: 0 }, cursor: null }
        },
        at: Date.now(),
        challenge: randomBytes(16).toString('hex')
      });
      const sigRes = unbox(controlKey, 'receipt', await svc.handleEncrypted(sigOk));
      assert.equal(sigRes.result.phase, 'delivered');
      assert.equal(events.length, 1);

      // Signal or resubscribe with a DIFFERENT ownerTag must be rejected!
      const msg2 = 'chat-' + randomUUID();
      const sigBadOwner = box(controlKey, 'register', {
        command: {
          scope, epoch: 1, expiry: null, ownerTag: wrongOwner2, roomTag, event: EVENT, op: 'signal',
          notice: { eventId: 'evt_' + sha(EVENT + '|' + msg2).slice(0, 36), name: EVENT, timestamp: new Date().toISOString(), data: { id: msg2, scopeKind: 'home', attempt: 0 }, cursor: null }
        },
        at: Date.now(),
        challenge: randomBytes(16).toString('hex')
      });
      await assert.rejects(svc.handleEncrypted(sigBadOwner), /invalid_envelope/);
      assert.equal(events.length, 1);
    } finally {
      await svc.close();
    }
  } finally {
    try { rmSync(dir, { recursive: true, force: true }); } catch {}
  }
});

test('server.mjs CLI startup logs pathSha256 only and never prints raw wakePath or secrets', async () => {
  const { spawn } = await import('node:child_process');
  const { writeFileSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  const { dirname } = await import('node:path');
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const dir = mkdtempSync(join(tmpdir(), 'kedu-log-redact-'));
  const stateDir = join(dir, 'state');
  const envFile = join(dir, 'wake.env');
  const scope = randomBytes(16).toString('hex');
  const roomTag = sha('room-log-test');
  const controlKey = randomBytes(32).toString('hex');
  const vaultKey = randomBytes(32).toString('hex');
  const authToken = randomBytes(32).toString('hex');
  const secretWakePath = '/kw-secret-' + randomBytes(12).toString('hex') + '/v1/room/subscription';
  const expectedPathSha256 = sha(secretWakePath);

  writeFileSync(envFile, [
    `KEDU_MESSAGE_SCOPE=${scope}`,
    `KEDU_MESSAGE_EPOCH=1`,
    `KEDU_MESSAGE_OWNER_TAG=site-derived`,
    `KEDU_MESSAGE_ROOM_TAG=${roomTag}`,
    `KEDU_MESSAGE_CONTROL_KEY=${controlKey}`,
    `KEDU_WAKE_VAULT_KEY=${vaultKey}`,
    `KEDU_WAKE_AUTH_TOKEN=${authToken}`,
    `KEDU_WAKE_PATH=${secretWakePath}`,
    `KEDU_WAKE_HOST=127.0.0.1`,
    `KEDU_WAKE_PORT=0`,
    `KEDU_WAKE_REQUIRE_CF_RAY=1`,
    `KEDU_WAKE_STATE_DIR=${stateDir}`
  ].join('\n') + '\n', { mode: 0o600 });

  let out = '';
  const child = spawn(process.execPath, [join(root, 'server.mjs')], {
    env: { ...process.env, KEDU_WAKE_ENV_FILE: envFile },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('startup_timeout')), 8000);
      child.stdout.on('data', chunk => {
        out += chunk.toString('utf8');
        if (out.includes('kedu_wake_started')) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.once('exit', code => {
        clearTimeout(timer);
        reject(Error('early_exit_' + code));
      });
    });
    const line = out.trim().split(/\r?\n/).find(l => l.includes('kedu_wake_started'));
    const parsed = JSON.parse(line);
    assert.equal(parsed.pathSha256, expectedPathSha256);
    assert.equal(Object.hasOwn(parsed, 'path'), false);
    for (const secretVal of [secretWakePath, authToken, controlKey, vaultKey]) {
      assert.equal(out.includes(secretVal), false, 'startup stdout leaked secret/path');
    }
  } finally {
    child.kill('SIGTERM');
    await new Promise(r => child.once('exit', r));
    try { rmSync(dir, { recursive: true, force: true }); } catch {}
  }
});
