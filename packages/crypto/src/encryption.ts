import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  pbkdf2,
  type CipherGCM,
  type DecipherGCM,
} from 'node:crypto';
import { promisify } from 'node:util';
import { Transform, type TransformCallback } from 'node:stream';

const pbkdf2Async = promisify(pbkdf2);

// AES-256-GCM constants
const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH = 32;   // 256 bits
const IV_LENGTH = 12;    // 96 bits – recommended for GCM
const TAG_LENGTH = 16;   // 128-bit authentication tag

export interface EncryptedPayload {
  /** Base64-encoded initialisation vector */
  iv: string;
  /** Base64-encoded authentication tag */
  tag: string;
  /** Base64-encoded ciphertext */
  ciphertext: string;
  /** Base64-encoded additional authenticated data (optional) */
  aad?: string;
}

export interface EncryptOptions {
  /** Additional authenticated data (not encrypted, but authenticated) */
  aad?: Buffer | string;
}

export interface DeriveKeyOptions {
  /** Number of PBKDF2 iterations. Default: 310000 */
  iterations?: number;
  /** Digest algorithm for PBKDF2. Default: sha256 */
  digest?: string;
  /** Desired key length in bytes. Default: 32 */
  keyLength?: number;
}

// ---------------------------------------------------------------------------
// Core encrypt / decrypt (Buffer in, EncryptedPayload out)
// ---------------------------------------------------------------------------

/**
 * Encrypt data using AES-256-GCM.
 * The key must be exactly 32 bytes.
 */
export function encrypt(data: Buffer | string, key: Buffer, options?: EncryptOptions): EncryptedPayload {
  const keyBuf = ensureKeyLength(key);
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, keyBuf, iv) as CipherGCM;

  let aadBuf: Buffer | undefined;
  if (options?.aad !== undefined) {
    aadBuf = typeof options.aad === 'string' ? Buffer.from(options.aad, 'utf8') : options.aad;
    cipher.setAAD(aadBuf);
  }

  const dataBuf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  const encrypted = Buffer.concat([cipher.update(dataBuf), cipher.final()]);
  const tag = cipher.getAuthTag();

  const payload: EncryptedPayload = {
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };

  if (aadBuf !== undefined) {
    payload.aad = aadBuf.toString('base64');
  }

  return payload;
}

/**
 * Decrypt an AES-256-GCM encrypted payload.
 * Returns the original plaintext as a Buffer.
 */
export function decrypt(payload: EncryptedPayload, key: Buffer): Buffer {
  const keyBuf = ensureKeyLength(key);
  const iv = Buffer.from(payload.iv, 'base64');
  const tag = Buffer.from(payload.tag, 'base64');
  const ciphertext = Buffer.from(payload.ciphertext, 'base64');

  const decipher = createDecipheriv(ALGORITHM, keyBuf, iv) as DecipherGCM;
  decipher.setAuthTag(tag);

  if (payload.aad !== undefined) {
    decipher.setAAD(Buffer.from(payload.aad, 'base64'));
  }

  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

// ---------------------------------------------------------------------------
// String convenience wrappers (plaintext string <-> base64 JSON string)
// ---------------------------------------------------------------------------

/**
 * Encrypt a plaintext string and return a compact base64-encoded JSON string.
 */
export function encryptString(plaintext: string, key: Buffer, options?: EncryptOptions): string {
  const payload = encrypt(Buffer.from(plaintext, 'utf8'), key, options);
  return Buffer.from(JSON.stringify(payload)).toString('base64');
}

/**
 * Decrypt a base64-encoded JSON string previously produced by encryptString.
 */
export function decryptString(ciphertext: string, key: Buffer): string {
  const payload = JSON.parse(Buffer.from(ciphertext, 'base64').toString('utf8')) as EncryptedPayload;
  return decrypt(payload, key).toString('utf8');
}

// ---------------------------------------------------------------------------
// Key generation / derivation
// ---------------------------------------------------------------------------

/**
 * Generate a cryptographically secure random AES-256 key (32 bytes).
 */
export function generateEncryptionKey(): Buffer {
  return randomBytes(KEY_LENGTH);
}

/**
 * Derive a key from a password and salt using PBKDF2.
 */
export async function deriveKey(
  password: string | Buffer,
  salt: string | Buffer,
  options: DeriveKeyOptions = {},
): Promise<Buffer> {
  const iterations = options.iterations ?? 310000;
  const digest = options.digest ?? 'sha256';
  const keylen = options.keyLength ?? KEY_LENGTH;

  const passwordBuf = typeof password === 'string' ? Buffer.from(password, 'utf8') : password;
  const saltBuf = typeof salt === 'string' ? Buffer.from(salt, 'utf8') : salt;

  return pbkdf2Async(passwordBuf, saltBuf, iterations, keylen, digest);
}

// ---------------------------------------------------------------------------
// Streaming encryption / decryption
// ---------------------------------------------------------------------------

/**
 * A Transform stream that encrypts data chunk-by-chunk using AES-256-GCM.
 *
 * Because GCM requires the auth tag only after all data is processed, the
 * stream buffers the entire ciphertext and emits a single framed output:
 *   [4-byte IV length][IV][ciphertext][16-byte auth tag]
 *
 * This matches the framing expected by StreamDecryptor.
 */
export class StreamEncryptor extends Transform {
  private readonly key: Buffer;
  private readonly aad?: Buffer;
  private readonly iv: Buffer;
  private readonly cipher: CipherGCM;
  private chunks: Buffer[] = [];

  constructor(key: Buffer, aad?: Buffer) {
    super();
    this.key = ensureKeyLength(key);
    this.aad = aad;
    this.iv = randomBytes(IV_LENGTH);
    this.cipher = createCipheriv(ALGORITHM, this.key, this.iv) as CipherGCM;
    if (this.aad !== undefined) {
      this.cipher.setAAD(this.aad);
    }
  }

  _transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback): void {
    this.chunks.push(this.cipher.update(chunk));
    callback();
  }

  _flush(callback: TransformCallback): void {
    this.chunks.push(this.cipher.final());
    const ciphertext = Buffer.concat(this.chunks);
    const tag = this.cipher.getAuthTag();

    // Frame: [4-byte ivLen][iv][ciphertext][16-byte tag]
    const ivLen = Buffer.alloc(4);
    ivLen.writeUInt32BE(this.iv.length, 0);

    this.push(Buffer.concat([ivLen, this.iv, ciphertext, tag]));
    callback();
  }
}

/**
 * A Transform stream that decrypts data produced by StreamEncryptor.
 */
export class StreamDecryptor extends Transform {
  private readonly key: Buffer;
  private readonly aad?: Buffer;
  private buffer: Buffer = Buffer.alloc(0);

  constructor(key: Buffer, aad?: Buffer) {
    super();
    this.key = ensureKeyLength(key);
    this.aad = aad;
  }

  _transform(chunk: Buffer, _encoding: BufferEncoding, callback: TransformCallback): void {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    callback();
  }

  _flush(callback: TransformCallback): void {
    const buf = this.buffer;
    if (buf.length < 4 + IV_LENGTH + TAG_LENGTH) {
      callback(new Error('StreamDecryptor: input too short'));
      return;
    }

    const ivLen = buf.readUInt32BE(0);
    const iv = buf.subarray(4, 4 + ivLen);
    // ciphertext is everything between iv and the final TAG_LENGTH bytes
    const ciphertext = buf.subarray(4 + ivLen, buf.length - TAG_LENGTH);
    const tag = buf.subarray(buf.length - TAG_LENGTH);

    const decipher = createDecipheriv(ALGORITHM, this.key, iv) as DecipherGCM;
    decipher.setAuthTag(tag);
    if (this.aad !== undefined) {
      decipher.setAAD(this.aad);
    }

    try {
      const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      this.push(plaintext);
      callback();
    } catch (err) {
      callback(err instanceof Error ? err : new Error(String(err)));
    }
  }
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function ensureKeyLength(key: Buffer): Buffer {
  if (key.length === KEY_LENGTH) return key;
  throw new Error(`Encryption key must be exactly ${KEY_LENGTH} bytes, got ${key.length}`);
}
