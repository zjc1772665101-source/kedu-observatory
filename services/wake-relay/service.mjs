// Production-grade persistent wake relay service for kedu.message_ready.
// Validates scope/epoch/ownerTag/roomTag, verifies OpenAI MCP Events callbacks,
// deduplicates concurrently & persistently in SQLite, and returns factual receipts
// when disabled or unsubscribed (never waking OpenAI when inactive).
import { createHash, randomBytes } from 'node:crypto';
import { assert, box, unbox, EVENT, hashOK, hex32OK } from './control.mjs';
import { callback, equal, httpsSender, signed, signingKey } from './wire.mjs';
import { openWakeStore } from './store.mjs';

const PIN_HOST = 'connectors.api.openai.com';
const DEFAULT_TTL_MS = 86400000;      // 24h default if ttlMs omitted
const MAX_TTL_MS = 7 * 86400000;      // 7d cap per refresh window
const MAX_MESSAGE_AGE_MS = 86400000;  // 24h outbox recovery window
const SECRET_GRACE_MS = 30000;        // 30s overlap on secret rotation

const sha = s => createHash('sha256').update(s).digest('hex');
const nonce = () => randomBytes(18).toString('hex');
const sameKeys = (o, keys) => Boolean(
  o && typeof o === 'object' && !Array.isArray(o) &&
  Object.keys(o).length === keys.length &&
  keys.every(k => Object.hasOwn(o, k))
);

export function createWakeService({
  scope,
  epoch,
  ownerTag = 'site-derived',
  roomTag,
  controlKey,
  vaultKey,
  dir,
  expiry = null,
  transport = null,
  now = Date.now,
  pinHost = PIN_HOST
}) {
  assert(hex32OK(scope), 'scope');
  assert(Number.isSafeInteger(epoch) && epoch > 0, 'epoch');
  const ownerPinnedStatic = ownerTag !== 'site-derived' && ownerTag !== null && ownerTag !== '';
  assert([roomTag, controlKey, vaultKey].every(hashOK), 'keys');
  if (ownerPinnedStatic) {
    assert(hashOK(ownerTag), 'owner_tag');
    assert(new Set([ownerTag, roomTag, controlKey, vaultKey]).size === 4, 'distinct_keys');
  } else {
    assert(new Set([roomTag, controlKey, vaultKey]).size === 3, 'distinct_keys');
  }
  assert(expiry === null || (Number.isSafeInteger(expiry) && expiry % 1000 === 0), 'expiry');

  const binding = { scope, epoch, expiry, ownerTag: ownerPinnedStatic ? ownerTag : 'site-derived', roomTag, event: EVENT };
  const domain = sha(JSON.stringify([binding, sha(controlKey)]));
  const store = openWakeStore({ dir, vaultKey, domain });
  const sendHttps = typeof transport === 'function' ? transport : httpsSender(pinHost);

  let closed = false;
  let verifying = null;
  const inFlight = new Map();       // eventId -> Promise
  const controllers = new Set();    // active AbortControllers

  function effectiveOwnerTag(stateSnap = store.loadState()) {
    return ownerPinnedStatic ? ownerTag : (stateSnap.pinnedOwnerTag || null);
  }

  function bindingMatches(m) {
    if (!m || m.scope !== scope || m.epoch !== epoch || m.roomTag !== roomTag || m.event !== EVENT) {
      return false;
    }
    if (!hashOK(m.ownerTag) || m.ownerTag === roomTag || m.ownerTag === controlKey || m.ownerTag === vaultKey) {
      return false;
    }
    const pinned = effectiveOwnerTag();
    if (pinned !== null) {
      if (!equal(m.ownerTag, pinned)) return false;
    } else if (m.op !== 'subscribe') {
      // Before first verified subscribe in site-derived mode, allow signal only to report not_subscribed
      // without pinning an unverified ownerTag.
      if (m.op !== 'signal') return false;
    }
    if (expiry !== null) return m.expiry === expiry;
    return m.expiry === null || (Number.isSafeInteger(m.expiry) && m.expiry % 1000 === 0 && m.expiry > now());
  }

  async function verifyCallback(nextSub) {
    const challengeStr = nonce();
    const verifyId = 'verify_' + nonce();
    const body = JSON.stringify({ type: 'verification', challenge: challengeStr });
    const start = now();
    const headers = signed({
      id: verifyId,
      seconds: Math.floor(start / 1000),
      body,
      secrets: [nextSub.secret],
      subscription: nextSub.id
    });
    const ctrl = new AbortController();
    verifying = ctrl;
    controllers.add(ctrl);
    try {
      const timeoutMs = Math.max(1000, Math.min(5000, nextSub.expiry - start));
      const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(timeoutMs)]);
      const res = await sendHttps({ url: nextSub.url, body, headers, signal });
      assert(!signal.aborted && now() < nextSub.expiry && now() - start <= 6000, 'verify_timeout');
      assert(res.status >= 200 && res.status < 300 && typeof res.body === 'string' && res.body.length <= 8192, 'verify_http');
      const parsed = JSON.parse(res.body);
      assert(equal(parsed?.challenge, challengeStr), 'verify_challenge');
    } finally {
      controllers.delete(ctrl);
      if (verifying === ctrl) verifying = null;
    }
  }

  async function handleSubscribe(m, at) {
    const current = store.loadState();
    assert(current.state !== 'disabled', 'service_disabled');
    assert(!verifying, 'verify_busy');
    assert(m.ttlMs === null || (Number.isSafeInteger(m.ttlMs) && m.ttlMs > 0), 'ttl');
    callback(m.url, pinHost);
    signingKey(m.secret);

    const resolvedOwnerTag = effectiveOwnerTag(current) || m.ownerTag;
    const id = 'sub_' + sha(JSON.stringify([{ scope, epoch, ownerTag: resolvedOwnerTag, roomTag, event: EVENT }, m.url]));
    const requestedTtl = Math.min(MAX_TTL_MS, m.ttlMs ?? DEFAULT_TTL_MS);
    let limit = at + requestedTtl;
    if (expiry !== null) limit = Math.min(limit, expiry);
    if (typeof m.expiry === 'number') limit = Math.min(limit, m.expiry);
    assert(limit > now(), 'expired_limit');

    const prevSub = current.subscription;
    const sameUrl = Boolean(prevSub && prevSub.id === id && prevSub.url === m.url);
    const nextSub = {
      id,
      url: m.url,
      secret: m.secret,
      expiry: limit,
      lastAt: at,
      verifiedAt: sameUrl ? (prevSub.verifiedAt || 0) : 0
    };
    if (sameUrl && prevSub.secret && prevSub.secret !== m.secret) {
      nextSub.oldSecret = prevSub.secret;
      nextSub.oldUntil = Math.min(now() + SECRET_GRACE_MS, prevSub.expiry || limit);
    } else if (sameUrl && prevSub.oldSecret && prevSub.oldUntil > now()) {
      nextSub.oldSecret = prevSub.oldSecret;
      nextSub.oldUntil = prevSub.oldUntil;
    }

    const needsVerify = !sameUrl || prevSub.secret !== m.secret || !nextSub.verifiedAt || (nextSub.verifiedAt + 60000 <= now());
    if (needsVerify) {
      await verifyCallback(nextSub);
      nextSub.verifiedAt = now();
    }

    // Re-check state wasn't disabled while verifying
    const after = store.loadState();
    assert(!closed && after.state !== 'disabled' && now() < limit, 'state_changed');
    store.saveState({
      state: 'active',
      subId: id,
      pinnedOwnerTag: ownerPinnedStatic ? null : resolvedOwnerTag,
      subscription: nextSub,
      updatedAt: now()
    });
    return {
      id,
      refreshBefore: new Date(limit).toISOString(),
      cursor: null,
      truncated: false
    };
  }

  function handleUnsubscribe(m) {
    callback(m.url, pinHost);
    const current = store.loadState();
    const resolvedOwnerTag = effectiveOwnerTag(current);
    assert(resolvedOwnerTag && equal(m.ownerTag, resolvedOwnerTag), 'owner_not_pinned');
    const expectedId = 'sub_' + sha(JSON.stringify([{ scope, epoch, ownerTag: resolvedOwnerTag, roomTag, event: EVENT }, m.url]));
    if (current.subId && !equal(current.subId, expectedId)) {
      throw Error('sub_mismatch');
    }
    abortAll();
    const nextState = current.state === 'disabled' ? 'disabled' : 'unsubscribed';
    store.saveState({ state: nextState, subId: null, subscription: null, updatedAt: now() });
    return { accepted: true, phase: 'unsubscribed' };
  }

  async function deliverOnce(e, d) {
    const current = store.loadState();
    if (current.state === 'disabled') return { accepted: true, phase: 'inactive', reason: 'disabled' };
    if (current.state === 'unsubscribed') return { accepted: true, phase: 'inactive', reason: 'unsubscribed' };
    if (current.state !== 'active' || !current.subscription) return { accepted: true, phase: 'inactive', reason: 'not_subscribed' };

    const sub = current.subscription;
    const t = now();
    if (sub.expiry <= t || (expiry !== null && expiry <= t)) {
      return { accepted: true, phase: 'inactive', reason: 'expired' };
    }
    if (store.isDelivered(e.eventId)) {
      return { accepted: true, phase: 'delivered', duplicate: true };
    }

    callback(sub.url, pinHost);
    const secrets = [sub.secret];
    if (sub.oldSecret && sub.oldUntil > t && sub.oldUntil <= t + SECRET_GRACE_MS) {
      secrets.push(sub.oldSecret);
    }
    const body = JSON.stringify(e);
    const headers = signed({
      id: e.eventId,
      seconds: Math.floor(t / 1000),
      body,
      secrets,
      subscription: sub.id
    });

    const ctrl = new AbortController();
    controllers.add(ctrl);
    try {
      const timeoutMs = Math.max(1000, Math.min(4500, sub.expiry - t));
      const signal = AbortSignal.any([ctrl.signal, AbortSignal.timeout(timeoutMs)]);
      const reply = await sendHttps({ url: sub.url, headers, body, signal });
      const checkNow = store.loadState();
      assert(!closed && !signal.aborted && checkNow.state === 'active' && checkNow.subId === sub.id, 'aborted_or_inactive');
      assert(reply.status >= 200 && reply.status < 300, 'upstream_status_' + reply.status);
      store.markDelivered({
        eventId: e.eventId,
        msgId: d.id,
        scopeKind: d.scopeKind,
        attempt: d.attempt,
        subId: sub.id,
        deliveredAt: now()
      });
      return { accepted: true, phase: 'delivered', duplicate: false };
    } finally {
      controllers.delete(ctrl);
    }
  }

  async function handleSignal(m) {
    const e = m.notice;
    const d = e?.data;
    const born = Date.parse(e?.timestamp);
    const t = now();
    const ok =
      sameKeys(e, ['eventId', 'name', 'timestamp', 'data', 'cursor']) &&
      e.name === EVENT &&
      e.cursor === null &&
      sameKeys(d, ['id', 'scopeKind', 'attempt']) &&
      /^(?:msg|chat)-[0-9a-f-]{36}$/.test(d.id) &&
      ['home', 'task'].includes(d.scopeKind) &&
      Number.isSafeInteger(d.attempt) && d.attempt >= 0 && d.attempt <= 99999 &&
      (d.scopeKind === 'home' ? d.attempt === 0 && d.id.startsWith('chat-') : d.attempt >= 1) &&
      e.eventId === 'evt_' + sha(EVENT + '|' + d.id).slice(0, 36) &&
      typeof e.timestamp === 'string' && Number.isFinite(born) &&
      born <= t + 5000 && t - born <= MAX_MESSAGE_AGE_MS;
    assert(ok, 'invalid_notice');

    // Fast path: check inactive or already delivered before spawning work
    const snap = store.loadState();
    if (snap.state === 'disabled') return { accepted: true, phase: 'inactive', reason: 'disabled' };
    if (snap.state === 'unsubscribed') return { accepted: true, phase: 'inactive', reason: 'unsubscribed' };
    if (snap.state !== 'active' || !snap.subscription) return { accepted: true, phase: 'inactive', reason: 'not_subscribed' };
    if (snap.subscription.expiry <= t || (expiry !== null && expiry <= t)) {
      return { accepted: true, phase: 'inactive', reason: 'expired' };
    }
    if (store.isDelivered(e.eventId)) {
      return { accepted: true, phase: 'delivered', duplicate: true };
    }

    // Coalesce concurrent requests for the exact same eventId while allowing different messages concurrently
    if (inFlight.has(e.eventId)) {
      const prior = await inFlight.get(e.eventId);
      return prior.phase === 'delivered' ? { accepted: true, phase: 'delivered', duplicate: true } : prior;
    }

    const work = deliverOnce(e, d);
    inFlight.set(e.eventId, work);
    try {
      return await work;
    } finally {
      if (inFlight.get(e.eventId) === work) inFlight.delete(e.eventId);
    }
  }

  async function handleEncrypted(envelopeObj) {
    assert(!closed, 'closed');
    const data = unbox(controlKey, 'register', envelopeObj);
    const { command: m, at, challenge: reqId } = data;
    assert(
      sameKeys(data, ['command', 'at', 'challenge']) &&
      Number.isSafeInteger(at) && Math.abs(now() - at) <= 30000 &&
      typeof reqId === 'string' && /^[0-9a-f]{32}$/.test(reqId) &&
      bindingMatches(m),
      'invalid_envelope'
    );
    assert(store.recordChallenge(reqId, now()), 'replay');

    const baseKeys = ['scope', 'epoch', 'expiry', 'ownerTag', 'roomTag', 'event'];
    let result;
    if (m.op === 'signal') {
      assert(sameKeys(m, [...baseKeys, 'op', 'notice']), 'signal_shape');
      result = await handleSignal(m);
    } else if (m.op === 'subscribe') {
      assert(sameKeys(m, [...baseKeys, 'op', 'url', 'secret', 'ttlMs']), 'subscribe_shape');
      result = await handleSubscribe(m, at);
    } else if (m.op === 'unsubscribe') {
      assert(sameKeys(m, [...baseKeys, 'op', 'url']), 'unsubscribe_shape');
      result = handleUnsubscribe(m);
    } else {
      throw Error('unknown_op');
    }
    return box(controlKey, 'receipt', { challenge: reqId, result });
  }

  function abortAll() {
    for (const c of controllers) {
      try { c.abort(); } catch {}
    }
  }

  function disable() {
    assert(!closed, 'closed');
    const cur = store.loadState();
    abortAll();
    store.saveState({ state: 'disabled', subId: cur.subId, subscription: cur.subscription, updatedAt: now() });
    return status();
  }

  function enable() {
    assert(!closed, 'closed');
    const cur = store.loadState();
    if (cur.state === 'disabled') {
      const hasLiveSub = Boolean(cur.subscription && cur.subscription.expiry > now());
      store.saveState({
        state: hasLiveSub ? 'active' : 'unsubscribed',
        subId: hasLiveSub ? cur.subId : null,
        subscription: hasLiveSub ? cur.subscription : null,
        updatedAt: now()
      });
    }
    return status();
  }

  function withdraw() {
    assert(!closed, 'closed');
    abortAll();
    store.saveState({ state: 'unsubscribed', subId: null, subscription: null, updatedAt: now() });
    return status();
  }

  function status() {
    const cur = store.loadState();
    const t = now();
    const active = cur.state === 'active' && Boolean(cur.subscription && cur.subscription.expiry > t && (expiry === null || expiry > t));
    return {
      state: cur.state,
      active,
      scope,
      epoch,
      ownerTagMode: ownerPinnedStatic ? 'static' : (cur.pinnedOwnerTag ? 'site-derived-pinned' : 'site-derived-awaiting-subscribe'),
      hasSubscription: Boolean(cur.subscription),
      subId: cur.subId,
      expiresAt: cur.subscription?.expiry ? new Date(cur.subscription.expiry).toISOString() : null,
      deliveredCount: store.deliveredCount(),
      inFlightCount: inFlight.size,
      updatedAt: cur.updatedAt ? new Date(cur.updatedAt).toISOString() : null
    };
  }

  async function close() {
    if (closed) return;
    closed = true;
    abortAll();
    await Promise.allSettled([...inFlight.values()]);
    store.close();
  }

  return Object.freeze({
    handleEncrypted,
    disable,
    enable,
    withdraw,
    status,
    close
  });
}
