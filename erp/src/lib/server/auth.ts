import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { env } from '$env/dynamic/private';

const scryptAsync = promisify(scrypt);
export const cookieName = 'fuelme_erp_session';
export const maxAge = 8 * 60 * 60;
const windowMs = 10 * 60_000;
const maxAttempts = 6;
let attempts = 0;
let resetsAt = 0;

function settings() {
  try {
    const file = env.FUELME_ADMIN_AUTH_FILE || resolve('.fuelme-admin.json');
    const stat = statSync(file);
    if (!stat.isFile() || stat.size > 4096 || (process.platform !== 'win32' && (stat.mode & 0o077))) return null;
    const value = JSON.parse(readFileSync(file, 'utf8'));
    if (value?.version !== 1 || typeof value.salt !== 'string' || typeof value.hash !== 'string' ||
      typeof value.sessionKey !== 'string' || !/^[a-f0-9]{32}$/.test(value.salt) ||
      !/^[a-f0-9]{64}$/.test(value.hash) || !/^[a-f0-9]{64}$/.test(value.sessionKey)) return null;
    return { salt: Buffer.from(value.salt, 'hex'), hash: Buffer.from(value.hash, 'hex'), key: Buffer.from(value.sessionKey, 'hex') };
  } catch { return null; }
}

export function configured() { return settings() !== null; }

function signature(payload: string, key: Buffer) {
  return createHmac('sha256', key).update(payload).digest('base64url');
}

export function validSession(token?: string) {
  const config = settings();
  if (!config || !token || !/^\d{10}\.[A-Za-z0-9_-]{32}\.[A-Za-z0-9_-]{43}$/.test(token)) return false;
  const [exp, nonce, mac] = token.split('.');
  const now = Math.floor(Date.now() / 1000);
  if (Number(exp) <= now || Number(exp) > now + maxAge) return false;
  return timingSafeEqual(Buffer.from(mac), Buffer.from(signature(exp + '.' + nonce, config.key)));
}

export function newSession() {
  const config = settings();
  if (!config) throw new Error('Prijava še ni nastavljena.');
  const payload = (Math.floor(Date.now() / 1000) + maxAge) + '.' + randomBytes(24).toString('base64url');
  return payload + '.' + signature(payload, config.key);
}

export async function tryPassword(password: string): Promise<'ok' | 'invalid' | 'limited' | 'unconfigured'> {
  const config = settings();
  if (!config) return 'unconfigured';
  if (Buffer.byteLength(password) > 256) return 'invalid';
  const now = Date.now();
  if (now >= resetsAt) { resetsAt = now + windowMs; attempts = 0; }
  if (attempts >= maxAttempts) return 'limited';
  attempts++;
  const a = await scryptAsync(password, config.salt, 32) as Buffer;
  if (!timingSafeEqual(a, config.hash)) return 'invalid';
  attempts = 0;
  return 'ok';
}
