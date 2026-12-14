// AES-256-GCM control envelope codec, byte-compatible with kedu-v21/src/control.mjs.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export const REG = '/v1/room/subscription';
export const EVENT = 'kedu.message_ready';

export const assert = (x, msg = 'rejected') => {
  if (!x) throw Error(msg);
};

export const hashOK = k => typeof k === 'string' && /^[0-9a-f]{64}$/.test(k);
export const hex32OK = k => typeof k === 'string' && /^[0-9a-f]{32}$/.test(k);

const aad = dir => Buffer.from('kedu/room-clock/v1|' + REG + '|' + dir, 'utf8');

export function box(keyHex, dir, data) {
  assert(hashOK(keyHex));
  const key = Buffer.from(keyHex, 'hex');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad(dir));
  const raw = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  key.fill(0);
  return { frame: Buffer.concat([iv, raw, tag]).toString('hex') };
}

export function unbox(keyHex, dir, obj) {
  assert(hashOK(keyHex));
  assert(obj && typeof obj === 'object' && !Array.isArray(obj) && Object.keys(obj).length === 1);
  assert(typeof obj.frame === 'string' && obj.frame.length <= 15000 && /^(?:[0-9a-f]{2}){29,7500}$/.test(obj.frame));
  const buf = Buffer.from(obj.frame, 'hex');
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(buf.length - 16);
  const ciphertext = buf.subarray(12, buf.length - 16);
  const key = Buffer.from(keyHex, 'hex');
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(aad(dir));
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    return JSON.parse(plain);
  } finally {
    key.fill(0);
  }
}

export function parseCanonicalJson(text) {
  const obj = JSON.parse(text);
  assert(obj && typeof obj === 'object' && !Array.isArray(obj) && JSON.stringify(obj) === text);
  return obj;
}
