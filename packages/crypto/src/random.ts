import { randomBytes as cryptoRandomBytes, randomUUID as cryptoRandomUUID } from 'node:crypto';

// ---------------------------------------------------------------------------
// Charsets
// ---------------------------------------------------------------------------

const CHARSETS = {
  alphanumeric: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
  alphabetic: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz',
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  numeric: '0123456789',
  hex: '0123456789abcdef',
  base64url: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',
  /** URL-safe alphabet used by nanoid / token generation */
  urlsafe: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',
} as const;

export type CharsetName = keyof typeof CHARSETS;

// ---------------------------------------------------------------------------
// Core byte generation
// ---------------------------------------------------------------------------

/**
 * Return `length` cryptographically secure random bytes.
 */
export function randomBytes(length: number): Buffer {
  return cryptoRandomBytes(length);
}

// ---------------------------------------------------------------------------
// Random string
// ---------------------------------------------------------------------------

/**
 * Generate a random string of the specified length.
 * The `charset` parameter can be a `CharsetName` key or any custom string of
 * characters to draw from.
 * Defaults to the `alphanumeric` charset.
 */
export function randomString(length: number, charset: CharsetName | string = 'alphanumeric'): string {
  const chars = charset in CHARSETS ? CHARSETS[charset as CharsetName] : charset;
  const charCount = chars.length;

  if (charCount === 0) throw new Error('charset must not be empty');
  if (length <= 0) return '';

  // Use rejection sampling to avoid modulo bias.
  // Find the largest multiple of charCount that fits in a byte (0–255).
  const maxUnbiased = 256 - (256 % charCount);
  const bytes = cryptoRandomBytes(length * 4); // over-allocate to reduce refills
  let result = '';
  let byteIdx = 0;

  while (result.length < length) {
    if (byteIdx >= bytes.length) {
      // Refill if we run out (rare for small lengths)
      byteIdx = 0;
      bytes.set(cryptoRandomBytes(length * 4));
    }
    const byte = bytes[byteIdx++] ?? 0;
    if (byte < maxUnbiased) {
      result += chars[byte % charCount];
    }
    // else: reject and try next byte
  }

  return result;
}

// ---------------------------------------------------------------------------
// Random integers and floats
// ---------------------------------------------------------------------------

/**
 * Return a cryptographically secure random integer in [min, max).
 * Both `min` and `max` must be safe integers; max > min.
 */
export function randomInt(min: number, max: number): number {
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max)) {
    throw new TypeError('min and max must be safe integers');
  }
  if (max <= min) throw new RangeError('max must be greater than min');

  const range = max - min;

  // Use a 32-bit random value for ranges that fit, 48-bit for larger ranges.
  if (range <= 0xffffffff) {
    const maxUnbiased = (0x100000000 - (0x100000000 % range)) >>> 0;
    let rand: number;
    do {
      rand = cryptoRandomBytes(4).readUInt32BE(0);
    } while (rand >= maxUnbiased);
    return min + (rand % range);
  }

  // 48-bit path for large ranges
  const maxUnbiased48 = 2 ** 48 - (2 ** 48 % range);
  let rand: number;
  do {
    const buf = cryptoRandomBytes(6);
    rand =
      buf.readUInt16BE(0) * 2 ** 32 +
      buf.readUInt32BE(2);
  } while (rand >= maxUnbiased48);
  return min + (rand % range);
}

/**
 * Return a cryptographically-seeded random float in [min, max).
 */
export function randomFloat(min: number, max: number): number {
  if (max <= min) throw new RangeError('max must be greater than min');
  // Use 53 bits of entropy to match JavaScript float precision.
  const buf = cryptoRandomBytes(7);
  const hi = buf.readUInt32BE(0);          // 32 bits
  const lo = buf.readUInt16BE(4);          // 16 bits  (only 21 bits used)
  const fraction = (hi * 2097152 + (lo >> 5)) / 2 ** 53; // [0, 1)
  return min + fraction * (max - min);
}

// ---------------------------------------------------------------------------
// UUID v4
// ---------------------------------------------------------------------------

/**
 * Generate a cryptographically secure UUID v4.
 */
export function randomUUID(): string {
  return cryptoRandomUUID();
}

// ---------------------------------------------------------------------------
// NanoID-style URL-safe ID
// ---------------------------------------------------------------------------

const NANO_ALPHABET = CHARSETS.urlsafe;
const NANO_ALPHABET_LEN = NANO_ALPHABET.length; // 64

/**
 * Generate a URL-safe unique ID similar to nanoid.
 * Defaults to 21 characters (~126 bits of entropy).
 */
export function randomNanoId(length = 21): string {
  // Each character draws from 64-symbol alphabet; use 6 bits per byte (no bias).
  const bytes = cryptoRandomBytes(length);
  let result = '';
  for (let i = 0; i < length; i++) {
    result += NANO_ALPHABET[(bytes[i] ?? 0) & 63];
  }
  return result;
}

// ---------------------------------------------------------------------------
// URL-safe token
// ---------------------------------------------------------------------------

/**
 * Generate a URL-safe random token encoded as base64url.
 * Defaults to 32 bytes (256 bits) of entropy, producing a 43-character string.
 */
export function randomToken(length = 32): string {
  return cryptoRandomBytes(length)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

// ---------------------------------------------------------------------------
// Numeric OTP
// ---------------------------------------------------------------------------

/**
 * Generate a numeric one-time password of the specified digit length.
 * Defaults to 6 digits.
 */
export function randomOTP(length = 6): string {
  if (length <= 0) throw new RangeError('OTP length must be positive');
  // Generate each digit independently to avoid modulo bias.
  const maxUnbiased = 256 - (256 % 10); // 250
  const bytes = cryptoRandomBytes(length * 4);
  let result = '';
  let byteIdx = 0;

  while (result.length < length) {
    if (byteIdx >= bytes.length) {
      byteIdx = 0;
      bytes.set(cryptoRandomBytes(length * 4));
    }
    const byte = bytes[byteIdx++] ?? 0;
    if (byte < maxUnbiased) {
      result += byte % 10;
    }
  }

  return result;
}
