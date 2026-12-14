// One-time RSA-OAEP-256 + AES-256-GCM sealed staging/prod config importer.
// - init: generates a 3072-bit RSA keypair (0600 private key stays on Oregon; public PEM & SPKI SHA-256 returned).
// - import: unseals from file or stdin (never argv), generates local KEDU_WAKE_VAULT_KEY on Oregon,
//           writes 0600 wake.env and 0640 nginx route file, zeroizes & unlinks the one-time private key,
//           and prints only non-sensitive digests.
import {
  constants,
  createCipheriv,
  createDecipheriv,
  createHash,
  createPublicKey,
  generateKeyPairSync,
  privateDecrypt,
  publicEncrypt,
  randomBytes
} from 'node:crypto';
import { chmodSync, existsSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assert, hashOK, hex32OK, REG } from './control.mjs';

export const SEAL_ALG = 'RSA-OAEP-256+A256GCM';
export const SEAL_AAD = 'kedu/wake-seal/v1';

const shaHex = buf => createHash('sha256').update(buf).digest('hex');
const isPosix = process.platform !== 'win32';
const validPath = p => typeof p === 'string' && p.length >= REG.length && p.length <= 160 &&
  p.startsWith('/') && p.endsWith(REG) && !p.includes('//') && !p.includes('..') && /^\/[A-Za-z0-9/_-]+$/.test(p);
const validToken = s => typeof s === 'string' && s.length >= 32 && s.length <= 256 && /^[!-~]+$/.test(s);

export function publicKeyFingerprint(pubPem) {
  const spki = createPublicKey(pubPem).export({ type: 'spki', format: 'der' });
  return {
    spkiSha256: shaHex(spki),
    pemSha256: shaHex(Buffer.from(pubPem, 'utf8'))
  };
}

export function initOneTimeKey({ keyFile, pubFile }) {
  assert(keyFile && pubFile && keyFile !== pubFile, 'key_paths');
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 3072,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
  });
  writeFileSync(keyFile, privateKey, { mode: 0o600 });
  if (isPosix) chmodSync(keyFile, 0o600);
  writeFileSync(pubFile, publicKey, { mode: 0o644 });
  if (isPosix) chmodSync(pubFile, 0o644);
  return {
    alg: SEAL_ALG,
    aad: SEAL_AAD,
    pubFile,
    ...publicKeyFingerprint(publicKey)
  };
}

export function sealPayload(pubPem, payloadObj) {
  const dek = randomBytes(32);
  const iv = randomBytes(12);
  try {
    const cipher = createCipheriv('aes-256-gcm', dek, iv);
    cipher.setAAD(Buffer.from(SEAL_AAD, 'utf8'));
    const ct = Buffer.concat([cipher.update(JSON.stringify(payloadObj), 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const ek = publicEncrypt(
      { key: pubPem, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
      dek
    );
    return {
      v: 1,
      alg: SEAL_ALG,
      ek: ek.toString('base64'),
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      ct: ct.toString('base64')
    };
  } finally {
    dek.fill(0);
  }
}

export function unsealPayload(privPem, envelope) {
  assert(envelope && typeof envelope === 'object' && !Array.isArray(envelope), 'bad_envelope');
  assert(envelope.v === 1 && envelope.alg === SEAL_ALG, 'bad_alg');
  assert(['ek', 'iv', 'tag', 'ct'].every(k => typeof envelope[k] === 'string' && envelope[k].length > 0), 'missing_fields');
  const ek = Buffer.from(envelope.ek, 'base64');
  const iv = Buffer.from(envelope.iv, 'base64');
  const tag = Buffer.from(envelope.tag, 'base64');
  const ct = Buffer.from(envelope.ct, 'base64');
  assert(iv.length === 12 && tag.length === 16 && ct.length > 0 && ct.length <= 16384, 'bad_sizes');
  const dek = privateDecrypt(
    { key: privPem, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
    ek
  );
  try {
    assert(dek.length === 32, 'bad_dek');
    const decipher = createDecipheriv('aes-256-gcm', dek, iv);
    decipher.setAAD(Buffer.from(SEAL_AAD, 'utf8'));
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
    return JSON.parse(plain);
  } finally {
    dek.fill(0);
  }
}

export function validateSealedConfig(cfg) {
  assert(cfg && typeof cfg === 'object' && !Array.isArray(cfg), 'cfg_object');
  const allowedKeys = new Set(['scope', 'epoch', 'roomTag', 'ownerTag', 'controlKey', 'authToken', 'wakePath', 'expiry']);
  for (const k of Object.keys(cfg)) assert(allowedKeys.has(k), 'unexpected_key_' + k);
  assert(hex32OK(cfg.scope), 'scope');
  const epoch = Number(cfg.epoch);
  assert(Number.isSafeInteger(epoch) && epoch > 0, 'epoch');
  assert(hashOK(cfg.roomTag), 'roomTag');
  assert(hashOK(cfg.controlKey), 'controlKey');
  assert(cfg.roomTag !== cfg.controlKey, 'distinct_room_control');
  let ownerTag = cfg.ownerTag ?? 'site-derived';
  if (ownerTag === '' || ownerTag === null) ownerTag = 'site-derived';
  const ownerTagMode = ownerTag === 'site-derived' ? 'site-derived' : 'static';
  if (ownerTagMode === 'static') {
    assert(hashOK(ownerTag) && ownerTag !== cfg.roomTag && ownerTag !== cfg.controlKey, 'ownerTag');
  }
  assert(validToken(cfg.authToken), 'authToken');
  assert(validPath(cfg.wakePath), 'wakePath');
  let expiry = '';
  if (cfg.expiry !== undefined && cfg.expiry !== null && cfg.expiry !== '') {
    const exp = Number(cfg.expiry);
    assert(Number.isSafeInteger(exp) && exp % 1000 === 0 && exp > Date.now(), 'expiry');
    expiry = String(exp);
  }
  return {
    scope: cfg.scope,
    epoch,
    roomTag: cfg.roomTag,
    ownerTag,
    ownerTagMode,
    controlKey: cfg.controlKey,
    authToken: cfg.authToken,
    wakePath: cfg.wakePath,
    expiry
  };
}

function destroyKeyFile(filePath) {
  if (!existsSync(filePath)) return false;
  const size = statSync(filePath).size;
  writeFileSync(filePath, randomBytes(Math.max(size, 64)));
  unlinkSync(filePath);
  return true;
}

export function importSealedBundle({
  keyFile,
  envelope,
  envOut,
  routeOut,
  stateDir = '/var/lib/kedu-wake',
  controlSocket = '/run/kedu-wake/control.sock',
  port = 18930,
  requireCfRay = true,
  destroyKey = true
}) {
  const privPem = readFileSync(keyFile, 'utf8');
  const raw = unsealPayload(privPem, envelope);
  const cfg = validateSealedConfig(raw);
  const vaultKey = randomBytes(32).toString('hex');

  const envLines = [
    `KEDU_MESSAGE_SCOPE=${cfg.scope}`,
    `KEDU_MESSAGE_EPOCH=${cfg.epoch}`,
    `KEDU_MESSAGE_OWNER_TAG=${cfg.ownerTag}`,
    `KEDU_MESSAGE_ROOM_TAG=${cfg.roomTag}`,
    `KEDU_MESSAGE_CONTROL_KEY=${cfg.controlKey}`,
    `KEDU_WAKE_VAULT_KEY=${vaultKey}`,
    `KEDU_WAKE_AUTH_TOKEN=${cfg.authToken}`,
    `KEDU_WAKE_PATH=${cfg.wakePath}`,
    `KEDU_WAKE_HOST=127.0.0.1`,
    `KEDU_WAKE_PORT=${port}`,
    `KEDU_WAKE_REQUIRE_CF_RAY=${requireCfRay ? '1' : '0'}`,
    `KEDU_WAKE_STATE_DIR=${stateDir}`,
    `KEDU_WAKE_CONTROL_SOCKET=${controlSocket}`
  ];
  if (cfg.expiry) envLines.push(`KEDU_MESSAGE_EXPIRY=${cfg.expiry}`);

  writeFileSync(envOut, envLines.join('\n') + '\n', { mode: 0o600 });
  if (isPosix) chmodSync(envOut, 0o600);

  if (routeOut) {
    const routeText = [
      `location = ${cfg.wakePath} {`,
      `    limit_except POST { deny all; }`,
      `    limit_req zone=kedu_wake_rl burst=20 nodelay;`,
      `    if ($http_cf_ray = "") { return 444; }`,
      `    if ($http_x_kedu_relay_auth = "") { return 403; }`,
      `    client_max_body_size 16k;`,
      `    proxy_pass http://127.0.0.1:${port};`,
      `    proxy_http_version 1.1;`,
      `    proxy_set_header Host $host;`,
      `    proxy_set_header CF-Ray $http_cf_ray;`,
      `    proxy_set_header X-Kedu-Relay-Auth $http_x_kedu_relay_auth;`,
      `    proxy_set_header Content-Type $http_content_type;`,
      `    proxy_read_timeout 12s;`,
      `    proxy_connect_timeout 3s;`,
      `    access_log off;`,
      `}`,
      ''
    ].join('\n');
    writeFileSync(routeOut, routeText, { mode: 0o640 });
    if (isPosix) chmodSync(routeOut, 0o640);
  }

  const oneTimeKeyDestroyed = destroyKey ? destroyKeyFile(keyFile) : false;

  // Never output wakePath, authToken, controlKey, vaultKey, or raw private key
  return {
    imported: true,
    scope: cfg.scope,
    epoch: cfg.epoch,
    ownerTagMode: cfg.ownerTagMode,
    roomTag: cfg.roomTag,
    wakePathSha256: shaHex(Buffer.from(cfg.wakePath, 'utf8')),
    oneTimeKeyDestroyed
  };
}

function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const flag = name => {
    const i = rest.indexOf(name);
    return i >= 0 && i + 1 < rest.length ? rest[i + 1] : null;
  };
  if (cmd === 'init') {
    const keyFile = flag('--key-file');
    const pubFile = flag('--pub-file');
    const info = initOneTimeKey({ keyFile, pubFile });
    console.log(JSON.stringify(info, null, 2));
    return;
  }
  if (cmd === 'import') {
    const keyFile = flag('--key-file');
    const inFile = flag('--in') || '-';
    const envOut = flag('--env-out');
    const routeOut = flag('--route-out');
    assert(keyFile && envOut, 'key_file_and_env_out_required');
    const rawText = inFile === '-' ? readFileSync(0, 'utf8') : readFileSync(inFile, 'utf8');
    const envelope = JSON.parse(rawText);
    const receipt = importSealedBundle({
      keyFile,
      envelope,
      envOut,
      routeOut,
      stateDir: flag('--state-dir') || '/var/lib/kedu-wake',
      controlSocket: flag('--control-socket') || '/run/kedu-wake/control.sock',
      port: Number(flag('--port') || '18930'),
      requireCfRay: flag('--require-cf-ray') !== '0',
      destroyKey: !rest.includes('--keep-key')
    });
    console.log(JSON.stringify(receipt, null, 2));
    return;
  }
  console.error('Usage: node import-sealed.mjs <init --key-file <p> --pub-file <p> | import --key-file <p> --in <file|-> --env-out <p> [--route-out <p>]>');
  process.exit(2);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    main();
  } catch (err) {
    console.error(JSON.stringify({ imported: false, error: err?.message || 'failed' }));
    process.exit(1);
  }
}
