import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { BinaryLike } from 'node:crypto';

// Supported HMAC algorithms
export type HmacAlgorithm = 'sha256' | 'sha384' | 'sha512';

/**
 * Create an HMAC signature for the given data using the provided key.
 * Returns a hex-encoded string.
 */
export function hmacSign(
  data: BinaryLike,
  key: BinaryLike,
  algorithm: HmacAlgorithm = 'sha256',
): string {
  return createHmac(algorithm, key).update(data).digest('hex');
}

/**
 * Verify an HMAC signature in constant time to prevent timing attacks.
 * Returns true if the signature is valid.
 */
export function hmacVerify(
  data: BinaryLike,
  key: BinaryLike,
  signature: string,
  algorithm: HmacAlgorithm = 'sha256',
): boolean {
  const expected = hmacSign(data, key, algorithm);
  // Compare using timingSafeEqual to prevent timing attacks.
  // Both buffers must be the same length for timingSafeEqual.
  const expectedBuf = Buffer.from(expected, 'hex');
  let signatureBuf: Buffer;
  try {
    signatureBuf = Buffer.from(signature, 'hex');
  } catch {
    return false;
  }
  if (expectedBuf.length !== signatureBuf.length) {
    return false;
  }
  return timingSafeEqual(expectedBuf, signatureBuf);
}

/**
 * Generate a cryptographically secure random HMAC key.
 * Defaults to 32 bytes (256 bits).
 */
export function createHmacKey(length = 32): Buffer {
  return randomBytes(length);
}
