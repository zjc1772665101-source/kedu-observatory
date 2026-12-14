// Persistent SQLite + AES-256-GCM encrypted subscription vault and unbounded idempotency store.
// Never stores callback URL or whsec_ secret in plaintext on disk.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { assert, hashOK } from './control.mjs';

const isPosix = process.platform !== 'win32';

function ensureSecureDir(dir) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (isPosix) {
    chmodSync(dir, 0o700);
    const st = lstatSync(dir);
    assert(st.isDirectory() && !st.isSymbolicLink() && st.uid === process.getuid() && (st.mode & 0o777) === 0o700, 'dir_mode');
  }
}

function tightenFile(filePath) {
  if (!isPosix || !existsSync(filePath)) return;
  chmodSync(filePath, 0o600);
  const st = lstatSync(filePath);
  assert(st.isFile() && !st.isSymbolicLink() && st.uid === process.getuid() && (st.mode & 0o777) === 0o600, 'file_mode');
}

export function openWakeStore({ dir, vaultKey, domain }) {
  assert(typeof dir === 'string' && dir.length > 0 && hashOK(vaultKey) && hashOK(domain));
  ensureSecureDir(dir);
  const dbPath = join(dir, 'wake-relay.sqlite');
  const db = new DatabaseSync(dbPath);
  tightenFile(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS wake_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      state TEXT NOT NULL CHECK (state IN ('empty','active','unsubscribed','disabled')),
      sub_id TEXT,
      pinned_owner_tag TEXT,
      vault_blob BLOB,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS delivered_events (
      event_id TEXT PRIMARY KEY,
      msg_id TEXT NOT NULL,
      scope_kind TEXT NOT NULL CHECK (scope_kind IN ('home','task')),
      attempt INTEGER NOT NULL,
      sub_id TEXT NOT NULL,
      delivered_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS seen_requests (
      challenge TEXT PRIMARY KEY,
      seen_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_seen_requests_at ON seen_requests(seen_at);
  `);
  tightenFile(dbPath);

  const keyBuf = Buffer.from(vaultKey, 'hex');
  const aad = Buffer.from('kedu/wake-vault/v2|' + domain, 'utf8');

  function encryptSub(obj) {
    if (!obj) return null;
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', keyBuf, iv);
    cipher.setAAD(aad);
    const enc = Buffer.concat([cipher.update(JSON.stringify(obj), 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), enc]);
  }

  function decryptSub(blob) {
    if (!blob) return null;
    const buf = Buffer.from(blob);
    assert(buf.length >= 29, 'vault_corrupt');
    const decipher = createDecipheriv('aes-256-gcm', keyBuf, buf.subarray(0, 12));
    decipher.setAAD(aad);
    decipher.setAuthTag(buf.subarray(12, 28));
    const text = Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString('utf8');
    return JSON.parse(text);
  }

  const cols = db.prepare('PRAGMA table_info(wake_state)').all();
  if (!cols.some(c => c.name === 'pinned_owner_tag')) {
    db.exec('ALTER TABLE wake_state ADD COLUMN pinned_owner_tag TEXT');
  }

  const getStateStmt = db.prepare('SELECT state, sub_id, pinned_owner_tag, vault_blob, updated_at FROM wake_state WHERE id = 1');
  const putStateStmt = db.prepare(
    'INSERT INTO wake_state(id, state, sub_id, pinned_owner_tag, vault_blob, updated_at) VALUES (1, ?, ?, ?, ?, ?) ' +
    'ON CONFLICT(id) DO UPDATE SET state=excluded.state, sub_id=excluded.sub_id, pinned_owner_tag=COALESCE(wake_state.pinned_owner_tag, excluded.pinned_owner_tag), vault_blob=excluded.vault_blob, updated_at=excluded.updated_at'
  );
  const insertSeenStmt = db.prepare('INSERT OR IGNORE INTO seen_requests(challenge, seen_at) VALUES (?, ?)');
  const pruneSeenStmt = db.prepare('DELETE FROM seen_requests WHERE seen_at < ?');
  const hasDeliveredStmt = db.prepare('SELECT delivered_at FROM delivered_events WHERE event_id = ?');
  const insertDeliveredStmt = db.prepare(
    'INSERT OR IGNORE INTO delivered_events(event_id, msg_id, scope_kind, attempt, sub_id, delivered_at) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const countDeliveredStmt = db.prepare('SELECT COUNT(*) AS n FROM delivered_events');

  function loadState() {
    const row = getStateStmt.get();
    if (!row) return { state: 'empty', subId: null, pinnedOwnerTag: null, subscription: null, updatedAt: 0 };
    return {
      state: row.state,
      subId: row.sub_id || null,
      pinnedOwnerTag: row.pinned_owner_tag || null,
      subscription: row.vault_blob ? decryptSub(row.vault_blob) : null,
      updatedAt: row.updated_at
    };
  }

  function saveState({ state, subId = null, pinnedOwnerTag = null, subscription = null, updatedAt = Date.now() }) {
    const blob = encryptSub(subscription);
    putStateStmt.run(state, subId, pinnedOwnerTag, blob, updatedAt);
  }

  function recordChallenge(challenge, nowMs) {
    pruneSeenStmt.run(nowMs - 60000);
    const res = insertSeenStmt.run(challenge, nowMs);
    return res.changes === 1;
  }

  function isDelivered(eventId) {
    return Boolean(hasDeliveredStmt.get(eventId));
  }

  function markDelivered({ eventId, msgId, scopeKind, attempt, subId, deliveredAt }) {
    const res = insertDeliveredStmt.run(eventId, msgId, scopeKind, attempt, subId, deliveredAt);
    return res.changes === 1;
  }

  function deliveredCount() {
    const row = countDeliveredStmt.get();
    return Number(row?.n || 0);
  }

  function close() {
    keyBuf.fill(0);
    db.close();
  }

  return Object.freeze({
    loadState,
    saveState,
    recordChallenge,
    isDelivered,
    markDelivered,
    deliveredCount,
    close
  });
}
