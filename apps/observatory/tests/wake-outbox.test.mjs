import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { makeWorker } from '../src/handler.mjs';
import { box, unbox, REG } from '../src/control.mjs';
import { pulseSignature } from '../src/pulse.mjs';
import { local } from './helpers.mjs';

const sha = s => createHash('sha256').update(s).digest('hex');

function makeRelayDouble({ scope, epoch, ownerTag, roomTag, controlKey }) {
  let state = 'empty'; // empty | active | unsubscribed | disabled
  let sub = null;
  let online = true;
  const deliveredIds = new Set();
  const openaiLog = [];
  const rawFrames = [];

  const handle = async (path, encryptedObj) => {
    assert.equal(path, REG);
    if (!online) throw Error('relay_offline');
    rawFrames.push(encryptedObj);
    const data = await unbox(controlKey, 'register', encryptedObj);
    const m = data.command;
    assert.equal(m.scope, scope);
    assert.equal(m.epoch, epoch);
    assert.equal(m.ownerTag, ownerTag);
    assert.equal(m.roomTag, roomTag);
    assert.equal(m.event, 'kedu.message_ready');

    let result;
    if (m.op === 'subscribe') {
      if (state === 'disabled') throw Error('disabled');
      const id = 'sub_' + sha(JSON.stringify([scope, epoch, m.url]));
      const refreshBefore = new Date(Date.now() + Math.min(86400000, m.ttlMs ?? 86400000)).toISOString();
      // Simulate callback verification challenge check
      if (m.url.includes('fail-challenge')) throw Error('challenge_failed');
      sub = { id, url: m.url, secret: m.secret, refreshBefore };
      state = 'active';
      result = { id, refreshBefore, cursor: null, truncated: false };
    } else if (m.op === 'unsubscribe') {
      state = state === 'disabled' ? 'disabled' : 'unsubscribed';
      sub = null;
      result = { accepted: true, phase: 'unsubscribed' };
    } else if (m.op === 'signal') {
      const e = m.notice;
      // Strict privacy invariant: never transmit message body, title, or user identity
      assert.deepEqual(Object.keys(e.data).sort(), ['attempt', 'id', 'scopeKind']);
      if (state === 'disabled') {
        result = { accepted: true, phase: 'inactive', reason: 'disabled' };
      } else if (state === 'unsubscribed') {
        result = { accepted: true, phase: 'inactive', reason: 'unsubscribed' };
      } else if (state !== 'active' || !sub) {
        result = { accepted: true, phase: 'inactive', reason: 'not_subscribed' };
      } else if (deliveredIds.has(e.eventId)) {
        result = { accepted: true, phase: 'delivered', duplicate: true };
      } else {
        deliveredIds.add(e.eventId);
        openaiLog.push({ subId: sub.id, url: sub.url, event: e });
        result = { accepted: true, phase: 'delivered', duplicate: false };
      }
    } else {
      throw Error('bad_op');
    }
    return box(controlKey, 'receipt', { challenge: data.challenge, result });
  };

  return {
    transport: () => handle,
    setOnline: v => { online = v; },
    disable: () => { state = 'disabled'; },
    enable: () => { state = sub ? 'active' : 'unsubscribed'; },
    getState: () => state,
    openaiLog,
    deliveredIds,
    rawFrames
  };
}

test('owner-v2 wake outbox: subscribe, no-body push, home/multi-task isolation, idempotency, outage recovery, disable/unsubscribe receipts and patrol preservation', async () => {
  const scope = randomBytes(16).toString('hex');
  const pair = randomBytes(16).toString('hex');
  const controlKey = randomBytes(32).toString('hex');
  const epoch = 1;
  const html = readFileSync('dist/index.html', 'utf8');
  let relay;
  const worker = makeWorker(html, undefined, () => relay.transport());
  const f = await local(worker, { collab: true, relay: true });
  for (const m of ['0018_patrol', '0019_coordinator_chat', '0020_wake_outbox']) {
    f.db.exec(readFileSync('drizzle/' + m + '.sql', 'utf8'));
  }

  const ownerTag = sha(JSON.stringify(['kedu/owner/v1', scope, epoch, f.env.OWNER_SHA256]));
  const roomTag = sha(JSON.stringify(['kedu/room/v1', scope, epoch, pair]));
  relay = makeRelayDouble({ scope, epoch, ownerTag, roomTag, controlKey });

  Object.assign(f.env, {
    KEDU_REPORTS: 'enabled',
    KEDU_ROOM_FANOUT: 'enabled',
    KEDU_PATROL: 'v1',
    KEDU_TICK_KEY: 'b'.repeat(64),
    CHECKPOINT_KEY: 'a'.repeat(64),
    KEDU_COORDINATOR_INBOX: 'owner-v1',
    KEDU_CHAT: 'owner-v1',
    KEDU_MESSAGE_EVENTS: 'owner-v2',
    KEDU_LEASE_OUTBOUND: 'enabled',
    KEDU_MESSAGE_SCOPE: scope,
    KEDU_MESSAGE_EPOCH: String(epoch),
    KEDU_MESSAGE_OWNER_TAG: ownerTag,
    KEDU_MESSAGE_ROOM_TAG: roomTag,
    KEDU_MESSAGE_CONTROL_KEY: controlKey
  });

  const owner = { 'oai-authenticated-user-id': f.visitor, 'content-type': 'application/json' };
  const origin = 'https://' + f.env.SITE_HOST;
  let rpcId = 0;
  const rpc = async (method, params = {}, headers = owner) => {
    const r = await f.request('/mcp', {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params })
    }, f.env, false);
    return r.json();
  };
  const call = async (name, args = {}) => {
    const j = await rpc('tools/call', { name, arguments: args });
    return j.result && !j.result.isError ? JSON.parse(j.result.content[0].text) : null;
  };
  const chat = (op, args) => f.request('/api/v1/luo-chat', {
    method: 'POST',
    headers: { ...owner, origin },
    body: JSON.stringify({ op, args })
  }, f.env, false);
  const patrolPost = async () => {
    const at = String(Math.floor(Date.now() / 1000));
    const body = '{}';
    const sig = await pulseSignature(f.env.KEDU_TICK_KEY, '/api/v1/patrol', at, body);
    const r = await f.request('/api/v1/patrol', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-observed-seconds': at, 'x-note-signature': sig },
      body
    }, f.env, false);
    assert.equal(r.status, 200);
    return r.json();
  };

  const secret = 'whsec_' + randomBytes(32).toString('base64');
  const callbackUrl = 'https://connectors.api.openai.com/v1/mcp/events/cb-prod-01';

  try {
    // 1. Capabilities & tool preservation (no ROOM_BINDING / ROOM_EVENTS conflict)
    const init = await rpc('initialize', { protocolVersion: '2025-11-25' });
    assert.deepEqual(init.result.capabilities, { tools: {}, events: {} });
    const evList = await rpc('events/list');
    assert.deepEqual(evList.result.events.map(e => e.name), ['kedu.message_ready']);
    const toolNames = (await rpc('tools/list')).result.tools.map(t => t.name);
    for (const expected of ['kedu_task_update', 'kedu_task_period', 'kedu_inbox_pending', 'kedu_chat_pending', 'kedu_chat_take', 'kedu_chat_reply']) {
      assert.ok(toolNames.includes(expected), 'missing tool ' + expected);
    }

    // 2. Reject wrong pair or challenge failure; accept valid subscribe
    const badPair = await rpc('events/subscribe', {
      name: 'kedu.message_ready',
      arguments: { pair: '0'.repeat(32) },
      delivery: { mode: 'webhook', url: callbackUrl, secret }
    });
    assert.ok(badPair.error);
    const badChallenge = await rpc('events/subscribe', {
      name: 'kedu.message_ready',
      arguments: { pair },
      delivery: { mode: 'webhook', url: 'https://connectors.api.openai.com/v1/fail-challenge', secret }
    });
    assert.equal(badChallenge.error.code, -32015);
    const subOk = await rpc('events/subscribe', {
      name: 'kedu.message_ready',
      arguments: { pair },
      delivery: { mode: 'webhook', url: callbackUrl, secret },
      ttlMs: 3600000
    });
    assert.match(subOk.result.id, /^sub_[a-f0-9]{64}$/);
    assert.equal(subOk.result.truncated, false);

    // 3. Create two tasks (default 1m & custom 2m patrol)
    assert.ok(await call('kedu_task_update', { task: 'alpha', title: '任务甲', event: 'init', kind: 'source', note: '已登记', next: '等待' }));
    assert.ok(await call('kedu_task_update', { task: 'beta', title: '任务乙', event: 'init', kind: 'source', note: '已登记', next: '等待', period: 120 }));
    assert.equal((await call('kedu_task_status', { task: 'alpha' })).clock.period, 60);
    assert.equal((await call('kedu_task_status', { task: 'beta' })).clock.period, 120);

    // 4. Send to home + task alpha + task beta; verify zero body leakage & exact isolation
    const homeSecretText = '首页私密原文-不可外发-HOME999';
    const alphaSecretText = '任务甲原文-不可外发-ALPHA111';
    const betaSecretText = '任务乙原文-不可外发-BETA222';
    const homeKey = randomUUID();
    const homeRes = await (await chat('send', { thread: 'luo', attempt: 0, key: homeKey, body: homeSecretText })).json();
    assert.equal(homeRes.wake.status, 'delivered');
    assert.equal(homeRes.wake.woken, true);

    // Repeat exact same client key -> idempotent: single chat row, single outbox row, single OpenAI delivery
    const homeDup = await (await chat('send', { thread: 'luo', attempt: 0, key: homeKey, body: homeSecretText })).json();
    assert.equal(homeDup.duplicate, true);
    assert.equal(homeDup.item.id, homeRes.item.id);
    assert.equal(relay.openaiLog.length, 1);

    const alphaRes = await (await chat('send', { thread: 'dot-alpha', attempt: 1, key: randomUUID(), body: alphaSecretText })).json();
    const betaRes = await (await chat('send', { thread: 'dot-beta', attempt: 1, key: randomUUID(), body: betaSecretText })).json();
    assert.equal(alphaRes.wake.status, 'delivered');
    assert.equal(betaRes.wake.status, 'delivered');
    assert.equal(relay.openaiLog.length, 3);

    // Verify zero plaintext leakage across all OpenAI deliveries
    const serializedLog = JSON.stringify(relay.openaiLog);
    for (const secretText of [homeSecretText, alphaSecretText, betaSecretText, '任务甲', '任务乙', f.visitor]) {
      assert.equal(serializedLog.includes(secretText), false, 'leaked: ' + secretText);
    }
    assert.deepEqual(relay.openaiLog.map(x => [x.event.data.id, x.event.data.scopeKind, x.event.data.attempt]), [
      [homeRes.item.id, 'home', 0],
      [alphaRes.item.id, 'task', 1],
      [betaRes.item.id, 'task', 1]
    ]);

    // Also verify old ask wakes, directive does not wake
    const askRes = await (await f.request('/api/v1/interactions/send', {
      method: 'POST',
      headers: { ...owner, origin },
      body: JSON.stringify({ taskId: 'dot-alpha', clientKey: 'ask-k-1', kind: 'ask', body: '旧问询原文-不外发' })
    }, f.env, false)).json();
    assert.equal(askRes.wake.status, 'delivered');
    assert.equal(relay.openaiLog.length, 4);
    assert.equal(JSON.stringify(relay.openaiLog).includes('旧问询原文'), false);

    const dirRes = await (await f.request('/api/v1/interactions/send', {
      method: 'POST',
      headers: { ...owner, origin },
      body: JSON.stringify({ taskId: 'dot-alpha', clientKey: 'dir-k-1', kind: 'directive', body: '仅个人备忘' })
    }, f.env, false)).json();
    assert.equal(dirRes.wake, undefined);
    assert.equal(relay.openaiLog.length, 4);

    // Original Luo claims and replies separately; no fake progress created
    const homeLease = randomUUID();
    const takenHome = await call('kedu_chat_take', { id: homeRes.item.id, lease: homeLease });
    assert.equal(takenHome.body, homeSecretText);
    assert.ok(await call('kedu_chat_reply', { id: homeRes.item.id, lease: homeLease, role: 'luo', body: '首页洛已收到并回复' }));

    const alphaLease = randomUUID();
    const takenAlpha = await call('kedu_chat_take', { id: alphaRes.item.id, lease: alphaLease });
    assert.deepEqual([takenAlpha.body, takenAlpha.thread, takenAlpha.attempt, takenAlpha.title], [alphaSecretText, 'dot-alpha', 1, '任务甲']);
    assert.ok(await call('kedu_chat_reply', { id: alphaRes.item.id, lease: alphaLease, role: 'luo', body: '洛对任务甲的答复' }));
    assert.ok(await call('kedu_chat_reply', { id: alphaRes.item.id, lease: alphaLease, role: 'child', body: '真实子代理原话' }));

    // Beta remains unreplied; neither alpha nor beta got fake progressAt
    assert.equal((await call('kedu_task_status', { task: 'alpha' })).clock.progressAt, null);
    assert.equal((await call('kedu_task_status', { task: 'beta' })).clock.progressAt, null);

    // 5. Outage -> durable pending outbox -> recovery via patrol heartbeat (and already-replied skipped)
    relay.setOnline(false);
    const offline1 = await (await chat('send', { thread: 'luo', attempt: 0, key: randomUUID(), body: '断网期间消息1' })).json();
    const offline2 = await (await chat('send', { thread: 'dot-beta', attempt: 1, key: randomUUID(), body: '断网期间消息2（将被手工先回）' })).json();
    assert.equal(offline1.wake.status, 'queued');
    assert.equal(offline2.wake.status, 'queued');
    assert.equal(relay.openaiLog.length, 4);

    // Manually reply to offline2 before relay recovers
    const l2 = randomUUID();
    assert.ok(await call('kedu_chat_take', { id: offline2.item.id, lease: l2 }));
    assert.ok(await call('kedu_chat_reply', { id: offline2.item.id, lease: l2, role: 'luo', body: '已手工先回' }));

    // Force retry timer due and bring relay back online -> patrol heartbeat drains offline1 only!
    f.db.prepare("UPDATE wake_outbox SET next_retry_at='2020-01-01T00:00:00.000Z' WHERE status='pending'").run();
    relay.setOnline(true);
    const tick = await patrolPost();
    assert.equal(typeof tick.checked, 'number');
    assert.equal(relay.openaiLog.length, 5);
    assert.equal(relay.openaiLog.at(-1).event.data.id, offline1.item.id);

    // Readback shows real wake receipt for messages
    const homeRead = await (await chat('read', { thread: 'luo', attempt: 0 })).json();
    const recOffline1 = homeRead.items.find(x => x.id === offline1.item.id);
    assert.equal(recOffline1.wake.status, 'delivered');

    // 6. Unsubscribe -> sending does NOT wake and returns factual inactive receipt -> resubscribe recovers!
    const unsub = await rpc('events/unsubscribe', {
      name: 'kedu.message_ready',
      arguments: { pair },
      delivery: { mode: 'webhook', url: callbackUrl }
    });
    assert.equal(unsub.error, undefined);
    assert.equal(unsub.result.resultType, 'complete');
    const afterUnsub = await (await chat('send', { thread: 'luo', attempt: 0, key: randomUUID(), body: '退订后留言' })).json();
    assert.equal(afterUnsub.wake.status, 'inactive');
    assert.equal(afterUnsub.wake.phase, 'unsubscribed');
    assert.equal(afterUnsub.wake.woken, false);
    assert.equal(relay.openaiLog.length, 5);

    // Resubscribe restores wake for new messages (and does NOT retroactively spam the unsubscribed-era message)
    const resub = await rpc('events/subscribe', {
      name: 'kedu.message_ready',
      arguments: { pair },
      delivery: { mode: 'webhook', url: callbackUrl, secret },
      ttlMs: 3600000
    });
    assert.match(resub.result.id, /^sub_[a-f0-9]{64}$/);
    assert.equal(relay.openaiLog.length, 5);
    const afterResub = await (await chat('send', { thread: 'luo', attempt: 0, key: randomUUID(), body: '重新订阅后留言' })).json();
    assert.equal(afterResub.wake.status, 'delivered');
    assert.equal(relay.openaiLog.length, 6);

    // 7. Relay operator disable -> no wake, factual disabled receipt -> enable restores
    relay.disable();
    const duringDisabled = await (await chat('send', { thread: 'dot-beta', attempt: 1, key: randomUUID(), body: '运维停用期间留言' })).json();
    assert.equal(duringDisabled.wake.status, 'inactive');
    assert.equal(duringDisabled.wake.phase, 'disabled');
    assert.equal(duringDisabled.wake.woken, false);
    assert.equal(relay.openaiLog.length, 6);

    relay.enable();
    const afterEnable = await (await chat('send', { thread: 'dot-beta', attempt: 1, key: randomUUID(), body: '运维恢复后留言' })).json();
    assert.equal(afterEnable.wake.status, 'delivered');
    assert.equal(relay.openaiLog.length, 7);

    // 8. Local outbound switch off -> zero outbound calls, factual local_disabled receipt
    const framesBefore = relay.rawFrames.length;
    f.env.KEDU_LEASE_OUTBOUND = 'disabled';
    const localOff = await (await chat('send', { thread: 'luo', attempt: 0, key: randomUUID(), body: '本地关闭出站留言' })).json();
    assert.equal(localOff.wake.status, 'disabled');
    assert.equal(localOff.wake.phase, 'local_disabled');
    assert.equal(localOff.wake.woken, false);
    assert.equal(relay.rawFrames.length, framesBefore);
  } finally {
    f.db.close();
  }
});

test('bundled dist/server/index.js direct-v1 transport sends X-Kedu-Relay-Auth, optional CF Access headers and refuses redirects', async () => {
  const bundled = (await import('../dist/server/index.js')).default;
  const f = await local(bundled, { collab: true, relay: true });
  for (const m of ['0018_patrol', '0019_coordinator_chat', '0020_wake_outbox']) {
    f.db.exec(readFileSync('drizzle/' + m + '.sql', 'utf8'));
  }
  const scope = randomBytes(16).toString('hex');
  const pair = randomBytes(16).toString('hex');
  const controlKey = randomBytes(32).toString('hex');
  const authToken = randomBytes(32).toString('hex');
  const epoch = 1;
  const ownerTag = sha(JSON.stringify(['kedu/owner/v1', scope, epoch, f.env.OWNER_SHA256]));
  const roomTag = sha(JSON.stringify(['kedu/room/v1', scope, epoch, pair]));
  const relay = makeRelayDouble({ scope, epoch, ownerTag, roomTag, controlKey });

  Object.assign(f.env, {
    KEDU_REPORTS: 'enabled',
    KEDU_ROOM_FANOUT: 'enabled',
    KEDU_PATROL: 'v1',
    KEDU_COORDINATOR_INBOX: 'owner-v1',
    KEDU_CHAT: 'owner-v1',
    KEDU_MESSAGE_EVENTS: 'owner-v2',
    KEDU_LEASE_OUTBOUND: 'enabled',
    KEDU_WAKE_TRANSPORT: 'direct-v1',
    KEDU_WAKE_ORIGIN: 'https://relay.example.invalid',
    KEDU_WAKE_PATH: '/kw-test123456/v1/room/subscription',
    KEDU_WAKE_AUTH_TOKEN: authToken,
    KEDU_WAKE_CF_CLIENT_ID: 'cf-client-id-1234',
    KEDU_WAKE_CF_CLIENT_SECRET: 'cf-client-secret-1234567890',
    KEDU_MESSAGE_SCOPE: scope,
    KEDU_MESSAGE_EPOCH: String(epoch),
    KEDU_MESSAGE_OWNER_TAG: ownerTag,
    KEDU_MESSAGE_ROOM_TAG: roomTag,
    KEDU_MESSAGE_CONTROL_KEY: controlKey
  });

  const origFetch = globalThis.fetch;
  const seenRequests = [];
  globalThis.fetch = async (url, init) => {
    seenRequests.push({ url, init });
    assert.equal(url, 'https://relay.example.invalid/kw-test123456/v1/room/subscription');
    assert.equal(init.redirect, 'manual');
    assert.equal(init.headers['x-kedu-relay-auth'], authToken);
    assert.equal(init.headers['CF-Access-Client-Id'], 'cf-client-id-1234');
    assert.equal(init.headers['CF-Access-Client-Secret'], 'cf-client-secret-1234567890');
    const resp = await relay.transport()(REG, JSON.parse(init.body));
    return new Response(JSON.stringify(resp), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  try {
    const owner = { 'oai-authenticated-user-id': f.visitor, 'content-type': 'application/json' };
    const origin = 'https://' + f.env.SITE_HOST;
    const subRes = await (await f.request('/mcp', {
      method: 'POST',
      headers: owner,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'events/subscribe',
        params: {
          name: 'kedu.message_ready',
          arguments: { pair },
          delivery: { mode: 'webhook', url: 'https://connectors.api.openai.com/v1/mcp/cb/bundled', secret: 'whsec_' + randomBytes(32).toString('base64') },
          ttlMs: 3600000
        }
      })
    }, f.env, false)).json();
    assert.match(subRes.result.id, /^sub_[a-f0-9]{64}$/);

    const sendRes = await (await f.request('/api/v1/luo-chat', {
      method: 'POST',
      headers: { ...owner, origin },
      body: JSON.stringify({ op: 'send', args: { thread: 'luo', attempt: 0, key: randomUUID(), body: '打包直推实测消息' } })
    }, f.env, false)).json();
    assert.equal(sendRes.wake.status, 'delivered');
    assert.equal(seenRequests.length, 2);
    assert.equal(relay.openaiLog.length, 1);
    assert.equal(JSON.stringify(relay.openaiLog).includes('打包直推实测消息'), false);
  } finally {
    globalThis.fetch = origFetch;
    f.db.close();
  }
});

test('owner-v2 derives ownerTag in memory from env.OWNER_SHA256 when KEDU_MESSAGE_OWNER_TAG is omitted', async () => {
  const scope = randomBytes(16).toString('hex');
  const pair = randomBytes(16).toString('hex');
  const controlKey = randomBytes(32).toString('hex');
  const epoch = 1;
  const html = readFileSync('dist/index.html', 'utf8');
  let relay;
  const worker = makeWorker(html, undefined, () => relay.transport());
  const f = await local(worker, { collab: true, relay: true });
  for (const m of ['0018_patrol', '0019_coordinator_chat', '0020_wake_outbox']) {
    f.db.exec(readFileSync('drizzle/' + m + '.sql', 'utf8'));
  }

  const expectedOwnerTag = sha(JSON.stringify(['kedu/owner/v1', scope, epoch, f.env.OWNER_SHA256]));
  const roomTag = sha(JSON.stringify(['kedu/room/v1', scope, epoch, pair]));
  relay = makeRelayDouble({ scope, epoch, ownerTag: expectedOwnerTag, roomTag, controlKey });

  // Deliberately omit KEDU_MESSAGE_OWNER_TAG — Worker must derive it in memory from env.OWNER_SHA256
  Object.assign(f.env, {
    KEDU_REPORTS: 'enabled',
    KEDU_ROOM_FANOUT: 'enabled',
    KEDU_PATROL: 'v1',
    KEDU_COORDINATOR_INBOX: 'owner-v1',
    KEDU_CHAT: 'owner-v1',
    KEDU_MESSAGE_EVENTS: 'owner-v2',
    KEDU_LEASE_OUTBOUND: 'enabled',
    KEDU_MESSAGE_SCOPE: scope,
    KEDU_MESSAGE_EPOCH: String(epoch),
    KEDU_MESSAGE_ROOM_TAG: roomTag,
    KEDU_MESSAGE_CONTROL_KEY: controlKey
  });
  delete f.env.KEDU_MESSAGE_OWNER_TAG;

  const owner = { 'oai-authenticated-user-id': f.visitor, 'content-type': 'application/json' };
  const origin = 'https://' + f.env.SITE_HOST;
  try {
    const subRes = await (await f.request('/mcp', {
      method: 'POST',
      headers: owner,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'events/subscribe',
        params: {
          name: 'kedu.message_ready',
          arguments: { pair },
          delivery: { mode: 'webhook', url: 'https://connectors.api.openai.com/v1/mcp/cb/derived', secret: 'whsec_' + randomBytes(32).toString('base64') },
          ttlMs: 3600000
        }
      })
    }, f.env, false)).json();
    assert.match(subRes.result.id, /^sub_[a-f0-9]{64}$/);

    const sendRes = await (await f.request('/api/v1/luo-chat', {
      method: 'POST',
      headers: { ...owner, origin },
      body: JSON.stringify({ op: 'send', args: { thread: 'luo', attempt: 0, key: randomUUID(), body: '内存派生标签测试消息' } })
    }, f.env, false)).json();
    assert.equal(sendRes.wake.status, 'delivered');
    assert.equal(relay.openaiLog.length, 1);
  } finally {
    f.db.close();
  }
});
