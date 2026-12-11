import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { config } from './config';

// No 0/O/1/I/L: codes are read aloud and typed by staff.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function toAlphabet(bytes: Buffer, length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

function hmac(key: string, message: string): Buffer {
  return createHmac('sha256', key).update(message).digest();
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export const randomToken = () => randomBytes(32).toString('base64url');

/** Unbiased Fisher–Yates shuffle with a cryptographic RNG. */
export function shuffle<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/* ── QR tokens ──────────────────────────────────────────────────────────
 * Each pack gets a new unguessable token every period (week). The token is
 * derived from the secret, so nothing needs to be stored; a leaked photo of a
 * QR code stops working when the week ends.
 */

export function qrToken(packId: string, period: string): string {
  return hmac(config.qrSecret, `qr:${packId}:${period}`).toString('base64url').slice(0, 22);
}

export function qrLink(packId: string, period: string): string {
  return `${config.appScheme}://pack/${packId}?t=${qrToken(packId, period)}`;
}

/* ── Entry codes ────────────────────────────────────────────────────────
 * Format XXXX-XXXX-SSSS: 8 random characters plus a 4-character signature.
 * Staff lookup rejects forged or mistyped codes before touching the database.
 */

function signature(body: string): string {
  return toAlphabet(hmac(config.entrySecret, `entry:${body}`), 4);
}

export function newEntryCode(): string {
  const body = toAlphabet(randomBytes(8), 8);
  return `${body.slice(0, 4)}-${body.slice(4)}-${signature(body)}`;
}

export function normalizeEntryCode(input: string): string {
  const raw = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return raw.length === 12 ? `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}` : input.toUpperCase().trim();
}

export function isEntryCodeSigned(code: string): boolean {
  const match = /^([A-Z0-9]{4})-([A-Z0-9]{4})-([A-Z0-9]{4})$/.exec(code);
  if (!match) return false;
  return safeEqual(signature(match[1] + match[2]), match[3]);
}

/* ── Admin CSRF token ─────────────────────────────────────────────────── */

export const csrfToken = () => hmac(config.entrySecret, `csrf:${config.adminUser}`).toString('base64url');
