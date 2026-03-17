import { describe, it, expect } from 'vitest';
import { hmacSign, hmacVerify, createHmacKey } from '../hmac.js';

describe('hmacSign()', () => {
  it('returns a hex string', () => {
    const sig = hmacSign('hello', 'secret');
    expect(sig).toMatch(/^[0-9a-f]+$/);
  });

  it('SHA-256 produces 64-char hex string', () => {
    expect(hmacSign('hello', 'key', 'sha256')).toHaveLength(64);
  });

  it('SHA-384 produces 96-char hex string', () => {
    expect(hmacSign('hello', 'key', 'sha384')).toHaveLength(96);
  });

  it('SHA-512 produces 128-char hex string', () => {
    expect(hmacSign('hello', 'key', 'sha512')).toHaveLength(128);
  });

  it('is deterministic', () => {
    expect(hmacSign('data', 'key')).toBe(hmacSign('data', 'key'));
  });

  it('different data produces different signatures', () => {
    expect(hmacSign('foo', 'key')).not.toBe(hmacSign('bar', 'key'));
  });

  it('different keys produce different signatures', () => {
    expect(hmacSign('data', 'key1')).not.toBe(hmacSign('data', 'key2'));
  });

  it('matches known HMAC-SHA256 vector', () => {
    // HMAC-SHA256 of "The quick brown fox jumps over the lazy dog" with key "key"
    const expected = 'f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8';
    expect(hmacSign('The quick brown fox jumps over the lazy dog', 'key')).toBe(expected);
  });
});

describe('hmacVerify()', () => {
  it('returns true for a valid signature', () => {
    const key = 'supersecret';
    const data = 'important message';
    const sig = hmacSign(data, key);
    expect(hmacVerify(data, key, sig)).toBe(true);
  });

  it('returns false for a tampered signature', () => {
    const key = 'supersecret';
    const sig = hmacSign('original', key);
    expect(hmacVerify('tampered', key, sig)).toBe(false);
  });

  it('returns false for a wrong key', () => {
    const sig = hmacSign('data', 'correctkey');
    expect(hmacVerify('data', 'wrongkey', sig)).toBe(false);
  });

  it('returns false for an all-zeros signature of wrong length', () => {
    expect(hmacVerify('data', 'key', '0000')).toBe(false);
  });

  it('works with sha384', () => {
    const key = 'mykey';
    const data = 'test data';
    const sig = hmacSign(data, key, 'sha384');
    expect(hmacVerify(data, key, sig, 'sha384')).toBe(true);
    expect(hmacVerify(data, key, sig, 'sha256')).toBe(false);
  });
});

describe('createHmacKey()', () => {
  it('returns a Buffer of default length 32', () => {
    const key = createHmacKey();
    expect(Buffer.isBuffer(key)).toBe(true);
    expect(key.length).toBe(32);
  });

  it('respects a custom length', () => {
    expect(createHmacKey(64).length).toBe(64);
  });

  it('returns different values each call', () => {
    const k1 = createHmacKey();
    const k2 = createHmacKey();
    expect(k1.equals(k2)).toBe(false);
  });
});
