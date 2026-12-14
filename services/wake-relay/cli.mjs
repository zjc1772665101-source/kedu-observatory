// Safe local operator CLI:
// - keygen: generates fresh isolated production keys/tags (never reuses trial B secrets) and writes 0600 files when --out-dir is given.
// - status / disable / enable / withdraw: controls the local running kedu-wake-service via loopback UNIX socket.
import { createHash, randomBytes } from 'node:crypto';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, hashOK, hex32OK, REG } from './control.mjs';

const sha = s => createHash('sha256').update(s).digest('hex');

export function generatePairingBundle({ ownerSha256, wakeOrigin, pathPrefix = null, epoch = 1, pair = null }) {
  assert(hashOK(ownerSha256), 'invalid_owner_sha256');
  assert(typeof wakeOrigin === 'string' && wakeOrigin.startsWith('https://') && new URL(wakeOrigin).origin === wakeOrigin, 'invalid_origin');
  assert(Number.isSafeInteger(epoch) && epoch > 0, 'invalid_epoch');
  const scope = randomBytes(16).toString('hex');
  const pairCode = pair || randomBytes(16).toString('hex');
  assert(hex32OK(pairCode), 'invalid_pair');
  const controlKey = randomBytes(32).toString('hex');
  const vaultKey = randomBytes(32).toString('hex');
  const authToken = randomBytes(32).toString('hex');
  const prefix = pathPrefix || ('kw-' + randomBytes(12).toString('hex'));
  assert(/^[A-Za-z0-9_-]{8,64}$/.test(prefix), 'invalid_prefix');
  const wakePath = '/' + prefix + REG;

  const ownerTag = sha(JSON.stringify(['kedu/owner/v1', scope, epoch, ownerSha256]));
  const roomTag = sha(JSON.stringify(['kedu/room/v1', scope, epoch, pairCode]));

  const siteEnv = {
    KEDU_MESSAGE_EVENTS: 'owner-v2',
    KEDU_LEASE_OUTBOUND: 'enabled',
    KEDU_WAKE_TRANSPORT: 'direct-v1',
    KEDU_WAKE_ORIGIN: wakeOrigin,
    KEDU_WAKE_PATH: wakePath,
    KEDU_WAKE_AUTH_TOKEN: authToken,
    KEDU_MESSAGE_SCOPE: scope,
    KEDU_MESSAGE_EPOCH: String(epoch),
    KEDU_MESSAGE_OWNER_TAG: ownerTag,
    KEDU_MESSAGE_ROOM_TAG: roomTag,
    KEDU_MESSAGE_CONTROL_KEY: controlKey
  };

  const oregonEnv = {
    KEDU_MESSAGE_SCOPE: scope,
    KEDU_MESSAGE_EPOCH: String(epoch),
    KEDU_MESSAGE_OWNER_TAG: ownerTag,
    KEDU_MESSAGE_ROOM_TAG: roomTag,
    KEDU_MESSAGE_CONTROL_KEY: controlKey,
    KEDU_WAKE_VAULT_KEY: vaultKey,
    KEDU_WAKE_AUTH_TOKEN: authToken,
    KEDU_WAKE_PATH: wakePath,
    KEDU_WAKE_HOST: '127.0.0.1',
    KEDU_WAKE_PORT: '18930',
    KEDU_WAKE_REQUIRE_CF_RAY: '1',
    KEDU_WAKE_STATE_DIR: '/var/lib/kedu-wake',
    KEDU_WAKE_CONTROL_SOCKET: '/run/kedu-wake/control.sock'
  };

  return {
    publicSummary: { scope, epoch, wakeOrigin, wakePathSha256: sha(wakePath), ownerTag, roomTag },
    pairCode,
    siteEnv,
    oregonEnv
  };
}

function formatEnv(obj) {
  return Object.entries(obj).map(([k, v]) => `${k}=${v}`).join('\n') + '\n';
}

function adminCall(socketPath, method, urlPath) {
  return new Promise((resolve, reject) => {
    const req = request({ socketPath, path: urlPath, method }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const flag = name => {
    const i = rest.indexOf(name);
    return i >= 0 && i + 1 < rest.length ? rest[i + 1] : null;
  };
  if (cmd === 'keygen') {
    const ownerSha256 = flag('--owner-sha256');
    const wakeOrigin = flag('--origin');
    const outDir = flag('--out-dir');
    const epoch = Number(flag('--epoch') || '1');
    assert(outDir, 'out_dir_required_to_avoid_stdout_secret_leak');
    const bundle = generatePairingBundle({ ownerSha256, wakeOrigin, epoch });
    mkdirSync(outDir, { recursive: true, mode: 0o700 });
    const files = [
      ['site.env', formatEnv(bundle.siteEnv)],
      ['oregon.env', formatEnv(bundle.oregonEnv)],
      ['luo-pair.txt', bundle.pairCode + '\n']
    ];
    for (const [name, content] of files) {
      const p = join(outDir, name);
      writeFileSync(p, content, { mode: 0o600 });
      if (process.platform !== 'win32') chmodSync(p, 0o600);
    }
    console.log(JSON.stringify({ writtenTo: outDir, files: files.map(f => f[0]), publicSummary: bundle.publicSummary }, null, 2));
    return;
  }
  if (['status', 'disable', 'enable', 'withdraw'].includes(cmd)) {
    const sock = flag('--socket') || process.env.KEDU_WAKE_CONTROL_SOCKET || '/run/kedu-wake/control.sock';
    const res = await adminCall(sock, cmd === 'status' ? 'GET' : 'POST', '/admin/' + cmd);
    console.log(JSON.stringify(res, null, 2));
    process.exit(res.status === 200 ? 0 : 1);
  }
  console.error('Usage: node cli.mjs <keygen --owner-sha256 <hex64> --origin <https://...> --out-dir <dir> | status | disable | enable | withdraw>');
  process.exit(2);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(err => {
    console.error(err?.message || 'error');
    process.exit(1);
  });
}
