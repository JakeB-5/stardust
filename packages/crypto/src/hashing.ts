import { createHash, type BinaryLike } from 'node:crypto';
import { createReadStream } from 'node:fs';

// Supported cryptographic hash algorithms
export type HashAlgorithm = 'sha256' | 'sha384' | 'sha512';

/**
 * Compute a cryptographic hash of the given data.
 * Defaults to SHA-256.
 */
export function hash(data: BinaryLike, algorithm: HashAlgorithm = 'sha256'): string {
  return createHash(algorithm).update(data).digest('hex');
}

/**
 * Compute a cryptographic hash of a file's contents.
 */
export function hashFile(path: string, algorithm: HashAlgorithm = 'sha256'): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash(algorithm);
    const stream = createReadStream(path);
    stream.on('data', (chunk) => h.update(chunk));
    stream.on('end', () => resolve(h.digest('hex')));
    stream.on('error', reject);
  });
}

/**
 * Compute an MD5 hash of the given data.
 * Not for cryptographic security – use for checksums or caching only.
 */
export function md5(data: BinaryLike): string {
  return createHash('md5').update(data).digest('hex');
}

// ---------------------------------------------------------------------------
// MurmurHash3 (32-bit) – pure TypeScript implementation
// Based on the public-domain reference implementation by Austin Appleby.
// ---------------------------------------------------------------------------

function fmix32(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h;
}

/**
 * MurmurHash3 (32-bit) – fast, non-cryptographic hash.
 * Accepts a string or Buffer; returns an unsigned 32-bit integer.
 */
export function murmur3(data: string | Buffer, seed = 0): number {
  const buf: Buffer = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  const len = buf.length;
  const nblocks = len >>> 2; // number of 4-byte blocks

  let h1 = seed >>> 0;

  const C1 = 0xcc9e2d51;
  const C2 = 0x1b873593;

  // Body
  for (let i = 0; i < nblocks; i++) {
    const offset = i * 4;
    let k1 =
      ((buf[offset] ?? 0)) |
      ((buf[offset + 1] ?? 0) << 8) |
      ((buf[offset + 2] ?? 0) << 16) |
      ((buf[offset + 3] ?? 0) << 24);

    k1 = Math.imul(k1, C1);
    k1 = (k1 << 15) | (k1 >>> 17); // rotl32(k1, 15)
    k1 = Math.imul(k1, C2);

    h1 ^= k1;
    h1 = (h1 << 13) | (h1 >>> 19); // rotl32(h1, 13)
    h1 = (Math.imul(h1, 5) + 0xe6546b64) | 0;
  }

  // Tail
  const tail = nblocks * 4;
  let k1 = 0;

  switch (len & 3) {
    case 3:
      k1 ^= (buf[tail + 2] ?? 0) << 16;
    // falls through
    case 2:
      k1 ^= (buf[tail + 1] ?? 0) << 8;
    // falls through
    case 1:
      k1 ^= buf[tail] ?? 0;
      k1 = Math.imul(k1, C1);
      k1 = (k1 << 15) | (k1 >>> 17);
      k1 = Math.imul(k1, C2);
      h1 ^= k1;
      break;
  }

  // Finalization
  h1 ^= len;
  h1 = fmix32(h1);

  return h1 >>> 0; // ensure unsigned
}

// ---------------------------------------------------------------------------
// CRC32 – pure TypeScript implementation
// Uses the standard IEEE 802.3 polynomial (0xEDB88320).
// ---------------------------------------------------------------------------

// Build the lookup table once at module load time.
const CRC32_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c;
  }
  return table;
})();

/**
 * CRC32 checksum.
 * Returns an unsigned 32-bit integer.
 */
export function crc32(data: string | Buffer): number {
  const buf: Buffer = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    const byte = buf[i] ?? 0;
    crc = (CRC32_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
