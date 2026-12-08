import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { socialSecret, type SocialPlatform } from './config';

// Server-only. Access tokens are encrypted (AES-256-GCM) before they are
// stored, and the OAuth "state" is signed so a callback can't be forged or
// attached to someone else's account.

const key = () => createHash('sha256').update(`tokens:${socialSecret}`).digest();
const signingKey = () => createHash('sha256').update(`state:${socialSecret}`).digest();

export function encryptToken(plain: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.');
}

export function decryptToken(stored: string) {
  const [version, iv, tag, data] = stored.split('.');
  if (version !== 'v1' || !iv || !tag || !data) throw new Error('Unreadable stored token.');
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
}

/** Where to send the creator after connecting (only known pages). */
export type ReturnTo = 'profile' | 'approved-content';
type StatePayload = { c: string; p: SocialPlatform; e: number; n: string; r?: ReturnTo };
const STATE_TTL_MS = 15 * 60 * 1000;

export function signState(creatorId: string, platform: SocialPlatform, returnTo: ReturnTo = 'profile') {
  const payload: StatePayload = { c: creatorId, p: platform, e: Date.now() + STATE_TTL_MS, n: randomBytes(8).toString('hex'), r: returnTo };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', signingKey()).update(body).digest('base64url');
  return `${body}.${signature}`;
}

export function verifyState(state: string | null, platform: SocialPlatform): { creatorId: string; returnTo: ReturnTo } | null {
  if (!state) return null;
  const [body, signature] = state.split('.');
  if (!body || !signature) return null;
  const expected = createHmac('sha256', signingKey()).update(body).digest();
  const given = Buffer.from(signature, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as StatePayload;
    if (payload.p !== platform || payload.e < Date.now() || typeof payload.c !== 'string') return null;
    return { creatorId: payload.c, returnTo: payload.r === 'approved-content' ? 'approved-content' : 'profile' };
  } catch {
    return null;
  }
}
