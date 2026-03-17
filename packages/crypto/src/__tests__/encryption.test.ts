import { describe, it, expect } from 'vitest';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  encrypt,
  decrypt,
  encryptString,
  decryptString,
  generateEncryptionKey,
  deriveKey,
  StreamEncryptor,
  StreamDecryptor,
} from '../encryption.js';

// Helper: get a fresh 32-byte key
function makeKey(): Buffer {
  return generateEncryptionKey();
}

describe('generateEncryptionKey()', () => {
  it('returns a 32-byte Buffer', () => {
    const key = makeKey();
    expect(Buffer.isBuffer(key)).toBe(true);
    expect(key.length).toBe(32);
  });

  it('returns different values each call', () => {
    expect(makeKey().equals(makeKey())).toBe(false);
  });
});

describe('encrypt() / decrypt()', () => {
  it('round-trips a Buffer', () => {
    const key = makeKey();
    const data = Buffer.from('Hello, World!');
    const payload = encrypt(data, key);
    expect(decrypt(payload, key).equals(data)).toBe(true);
  });

  it('round-trips a string', () => {
    const key = makeKey();
    const payload = encrypt('secret message', key);
    expect(decrypt(payload, key).toString('utf8')).toBe('secret message');
  });

  it('produces different ciphertexts for the same plaintext (random IV)', () => {
    const key = makeKey();
    const p1 = encrypt('same', key);
    const p2 = encrypt('same', key);
    expect(p1.ciphertext).not.toBe(p2.ciphertext);
    expect(p1.iv).not.toBe(p2.iv);
  });

  it('payload has iv, tag, ciphertext fields', () => {
    const key = makeKey();
    const payload = encrypt('data', key);
    expect(payload).toHaveProperty('iv');
    expect(payload).toHaveProperty('tag');
    expect(payload).toHaveProperty('ciphertext');
  });

  it('throws on wrong key', () => {
    const key1 = makeKey();
    const key2 = makeKey();
    const payload = encrypt('secret', key1);
    expect(() => decrypt(payload, key2)).toThrow();
  });

  it('throws on tampered ciphertext', () => {
    const key = makeKey();
    const payload = encrypt('secret', key);
    const tampered = { ...payload, ciphertext: Buffer.from('bad').toString('base64') };
    expect(() => decrypt(tampered, key)).toThrow();
  });

  it('throws on wrong key length', () => {
    expect(() => encrypt('data', Buffer.alloc(16))).toThrow();
  });

  it('supports additional authenticated data (AAD)', () => {
    const key = makeKey();
    const aad = 'user-id:42';
    const payload = encrypt('sensitive', key, { aad });
    // Correct AAD decrypts fine
    expect(decrypt(payload, key).toString()).toBe('sensitive');
  });

  it('rejects tampered AAD', () => {
    const key = makeKey();
    const payload = encrypt('sensitive', key, { aad: 'aad-value' });
    const tampered = { ...payload, aad: Buffer.from('wrong-aad').toString('base64') };
    expect(() => decrypt(tampered, key)).toThrow();
  });
});

describe('encryptString() / decryptString()', () => {
  it('returns a base64 string', () => {
    const key = makeKey();
    const ct = encryptString('hello', key);
    expect(typeof ct).toBe('string');
    expect(() => Buffer.from(ct, 'base64')).not.toThrow();
  });

  it('round-trips a plaintext string', () => {
    const key = makeKey();
    const ct = encryptString('round trip test', key);
    expect(decryptString(ct, key)).toBe('round trip test');
  });

  it('handles unicode content', () => {
    const key = makeKey();
    const plain = '日本語テスト 🚀';
    expect(decryptString(encryptString(plain, key), key)).toBe(plain);
  });

  it('throws on wrong key during decryptString', () => {
    const key1 = makeKey();
    const key2 = makeKey();
    const ct = encryptString('secret', key1);
    expect(() => decryptString(ct, key2)).toThrow();
  });

  it('throws on malformed base64', () => {
    const key = makeKey();
    expect(() => decryptString('not-valid-json-base64!!!', key)).toThrow();
  });
});

describe('deriveKey()', () => {
  it('returns a Buffer of default length 32', async () => {
    const key = await deriveKey('password', 'salt');
    expect(Buffer.isBuffer(key)).toBe(true);
    expect(key.length).toBe(32);
  });

  it('is deterministic for same inputs', async () => {
    const k1 = await deriveKey('password', 'salt', { iterations: 1000 });
    const k2 = await deriveKey('password', 'salt', { iterations: 1000 });
    expect(k1.equals(k2)).toBe(true);
  });

  it('different passwords produce different keys', async () => {
    const opts = { iterations: 1000 };
    const k1 = await deriveKey('pw1', 'salt', opts);
    const k2 = await deriveKey('pw2', 'salt', opts);
    expect(k1.equals(k2)).toBe(false);
  });

  it('respects custom keyLength', async () => {
    const key = await deriveKey('password', 'salt', { iterations: 1000, keyLength: 64 });
    expect(key.length).toBe(64);
  });

  it('accepts Buffer inputs', async () => {
    const key = await deriveKey(
      Buffer.from('password'),
      Buffer.from('salt'),
      { iterations: 1000 },
    );
    expect(key.length).toBe(32);
  });
}, { timeout: 30000 });

describe('StreamEncryptor / StreamDecryptor', () => {
  async function roundTripStream(plaintext: string, aad?: Buffer): Promise<string> {
    const key = makeKey();
    const enc = new StreamEncryptor(key, aad);
    const dec = new StreamDecryptor(key, aad);

    const chunks: Buffer[] = [];
    dec.on('data', (chunk: Buffer) => chunks.push(chunk));

    await pipeline(Readable.from([Buffer.from(plaintext, 'utf8')]), enc, dec);
    return Buffer.concat(chunks).toString('utf8');
  }

  it('round-trips a short string', async () => {
    expect(await roundTripStream('hello stream')).toBe('hello stream');
  });

  it('round-trips a longer payload', async () => {
    const payload = 'x'.repeat(10000);
    expect(await roundTripStream(payload)).toBe(payload);
  });

  it('round-trips with AAD', async () => {
    const aad = Buffer.from('context-data');
    expect(await roundTripStream('authenticated', aad)).toBe('authenticated');
  });

  it('throws when decrypting with wrong key', async () => {
    const key1 = makeKey();
    const key2 = makeKey();
    const enc = new StreamEncryptor(key1);
    const dec = new StreamDecryptor(key2);

    const chunks: Buffer[] = [];
    const errors: Error[] = [];

    dec.on('data', (c: Buffer) => chunks.push(c));

    await new Promise<void>((resolve) => {
      dec.on('error', (e) => { errors.push(e); resolve(); });
      dec.on('end', resolve);
      Readable.from([Buffer.from('secret')]).pipe(enc).pipe(dec);
    });

    expect(errors.length).toBeGreaterThan(0);
  });
});
