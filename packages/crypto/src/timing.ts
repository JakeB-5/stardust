import { timingSafeEqual as cryptoTimingSafeEqual } from 'node:crypto';

/**
 * Constant-time equality check for strings or Buffers.
 * Returns `true` if `a` and `b` have identical contents.
 *
 * Unlike `===`, this function takes the same amount of time regardless of
 * where the first differing byte occurs, preventing timing-based attacks.
 *
 * Note: if the lengths differ the function returns `false` immediately (the
 * length difference itself leaks no secret information because it is not a
 * secret in typical usage; if length must also be hidden, pad both inputs to
 * equal length before calling).
 */
export function timingSafeEqual(a: Buffer | string, b: Buffer | string): boolean {
  const bufA = typeof a === 'string' ? Buffer.from(a, 'utf8') : a;
  const bufB = typeof b === 'string' ? Buffer.from(b, 'utf8') : b;

  if (bufA.length !== bufB.length) {
    return false;
  }

  return cryptoTimingSafeEqual(bufA, bufB);
}

/**
 * Constant-time three-way comparison for strings or Buffers.
 * Returns:
 *   -1 if a < b  (lexicographically)
 *    0 if a === b
 *    1 if a > b
 *
 * The comparison itself takes constant time with respect to the content of
 * the buffers (not their lengths).
 */
export function timingSafeCompare(a: Buffer | string, b: Buffer | string): -1 | 0 | 1 {
  const bufA = typeof a === 'string' ? Buffer.from(a, 'utf8') : a;
  const bufB = typeof b === 'string' ? Buffer.from(b, 'utf8') : b;

  const minLen = Math.min(bufA.length, bufB.length);
  const padA = Buffer.alloc(minLen);
  const padB = Buffer.alloc(minLen);

  bufA.copy(padA, 0, 0, minLen);
  bufB.copy(padB, 0, 0, minLen);

  // Compute the comparison result in constant time across the shared prefix.
  // We do a full scan and record the result at the first differing byte without
  // short-circuiting so that the time taken is independent of content.
  let result = 0;
  let foundDiff = false;
  for (let i = 0; i < minLen; i++) {
    const byteA = padA[i] ?? 0;
    const byteB = padB[i] ?? 0;
    if (!foundDiff && byteA !== byteB) {
      result = byteA < byteB ? -1 : 1;
      foundDiff = true;
    }
  }

  if (foundDiff) return result as -1 | 0 | 1;

  // Shared prefix is identical – fall back to length comparison.
  if (bufA.length < bufB.length) return -1;
  if (bufA.length > bufB.length) return 1;
  return 0;
}
