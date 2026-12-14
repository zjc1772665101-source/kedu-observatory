// Strict OpenAI MCP Events callback sender:
// Re-resolves DNS on every connection, rejects any non-public IP,
// connects directly to the verified IP with original hostname SNI/Host/cert check,
// disables redirects, and never logs callback URL, secrets, headers or body.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { BlockList, isIP } from 'node:net';
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';

export function equal(x, y) {
  if (typeof x !== 'string' || typeof y !== 'string') return false;
  const a = Buffer.from(x), b = Buffer.from(y);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function signingKey(s) {
  if (typeof s !== 'string' || !/^whsec_[A-Za-z0-9+/]{32,86}={0,2}$/.test(s)) throw Error('secret');
  const key = Buffer.from(s.slice(6), 'base64');
  if (key.length < 24 || key.length > 64 || ![key.toString('base64'), key.toString('base64').replace(/=+$/, '')].includes(s.slice(6))) {
    throw Error('secret');
  }
  return key;
}

export function signed({ id, seconds, body, secrets, subscription }) {
  const value = secrets.map(s => 'v1,' + createHmac('sha256', signingKey(s))
    .update(id + '.' + seconds + '.').update(body).digest('base64')).join(' ');
  return {
    'content-type': 'application/json',
    'webhook-id': id,
    'webhook-timestamp': String(seconds),
    'webhook-signature': value,
    'x-mcp-subscription-id': subscription
  };
}

export function hostName(s) {
  if (typeof s !== 'string' || s.length > 253 || isIP(s) || !s.includes('.') ||
      !s.split('.').every(x => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(x)) ||
      !/^[a-z]{2,63}$/.test(s.split('.').at(-1))) {
    throw Error('host');
  }
  return s;
}

export function callback(raw, expected) {
  if (typeof raw !== 'string' || raw.length > 4096 || /[\s\\#\u0000-\u001f\u007f]/u.test(raw)) throw Error('callback');
  const u = new URL(raw);
  if (!raw.startsWith('https://' + hostName(expected) + '/') || u.hostname !== expected || u.port ||
      u.protocol !== 'https:' || u.username || u.password || u.hash || u.href !== raw ||
      u.pathname === '/' || u.pathname.startsWith('//')) {
    throw Error('callback');
  }
  return u;
}

const deny = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]
]) {
  deny.addSubnet(address, prefix, isIP(address) === 4 ? 'ipv4' : 'ipv6');
}
const v6Global = new BlockList();
v6Global.addSubnet('2000::', 3, 'ipv6');

export function publicIP(ip) {
  if (typeof ip !== 'string' || ip.includes('%')) return false;
  const f = isIP(ip);
  return f === 4 ? !deny.check(ip, 'ipv4') : f === 6 && v6Global.check(ip, 'ipv6') && !deny.check(ip, 'ipv6');
}

export async function pinned(url, host, resolve = lookup) {
  const u = callback(url, host);
  const addresses = await resolve(host, { all: true, verbatim: true });
  if (!Array.isArray(addresses) || !addresses.length || !addresses.every(a => a && publicIP(a.address) && isIP(a.address) === a.family)) {
    throw Error('unsafe_dns');
  }
  const { address, family } = addresses.find(a => a.family === 4) || addresses[0];
  // Direct TLS to the selected public address; original hostname stays in SNI, cert check, and Host header.
  return {
    hostname: address,
    port: 443,
    family,
    servername: host,
    method: 'POST',
    path: u.pathname + u.search,
    agent: false,
    rejectUnauthorized: true,
    minVersion: 'TLSv1.2'
  };
}

export function httpsSender(host, { resolve = lookup, requestImpl = request } = {}) {
  hostName(host);
  if (!/(?:^|\.)(?:chatgpt|openai)\.com$/.test(host)) throw Error('unapproved_callback_domain');
  return async ({ url, headers, body, signal }) => {
    const opts = await pinned(url, host, resolve);
    signal.throwIfAborted();
    return new Promise((resolvePromise, rejectPromise) => {
      const fail = () => rejectPromise(Error('transport'));
      const req = requestImpl({
        ...opts,
        signal,
        headers: { ...headers, host, 'content-length': Buffer.byteLength(body) }
      }, res => {
        // No redirects; discard non-success bodies. Never log URL, secret, body or headers.
        if (res.statusCode < 200 || res.statusCode >= 300) {
          resolvePromise({ status: res.statusCode });
          res.destroy();
          return;
        }
        let n = 0;
        const chunks = [];
        res.on('error', fail);
        res.on('data', b => {
          if ((n += b.length) > 8192) {
            fail();
            res.destroy();
          } else {
            chunks.push(b);
          }
        });
        res.on('end', () => resolvePromise({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
      });
      req.on('error', fail);
      req.end(body);
    });
  };
}
