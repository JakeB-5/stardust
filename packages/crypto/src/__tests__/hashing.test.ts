import { describe, it, expect } from 'vitest';
import { writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hash, hashFile, md5, murmur3, crc32 } from '../hashing.js';

describe('hash()', () => {
  it('produces a SHA-256 hex string by default', () => {
    const result = hash('hello');
    expect(result).toMatch(/^[0-9a-f]{64}$/);
  });

  it('SHA-256 matches known vector', () => {
    // node -e "require('crypto').createHash('sha256').update('abc').digest('hex')"
    expect(hash('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('SHA-384 produces 96-char hex string', () => {
    expect(hash('hello', 'sha384')).toMatch(/^[0-9a-f]{96}$/);
  });

  it('SHA-512 produces 128-char hex string', () => {
    expect(hash('hello', 'sha512')).toMatch(/^[0-9a-f]{128}$/);
  });

  it('different inputs produce different hashes', () => {
    expect(hash('foo')).not.toBe(hash('bar'));
  });

  it('same input always produces same hash', () => {
    expect(hash('deterministic')).toBe(hash('deterministic'));
  });

  it('accepts a Buffer as input', () => {
    const buf = Buffer.from('hello', 'utf8');
    expect(hash(buf)).toBe(hash('hello'));
  });

  it('empty string has a defined hash', () => {
    // SHA-256 of empty string
    expect(hash('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });
});

describe('hashFile()', () => {
  it('hashes a temp file correctly', async () => {
    const content = 'file content for hashing';
    const filePath = join(tmpdir(), `hash-test-${Date.now()}.txt`);
    writeFileSync(filePath, content);
    try {
      const result = await hashFile(filePath);
      expect(result).toBe(hash(content));
    } finally {
      unlinkSync(filePath);
    }
  });

  it('supports sha512 algorithm', async () => {
    const filePath = join(tmpdir(), `hash-test-512-${Date.now()}.txt`);
    writeFileSync(filePath, 'test data');
    try {
      const result = await hashFile(filePath, 'sha512');
      expect(result).toMatch(/^[0-9a-f]{128}$/);
    } finally {
      unlinkSync(filePath);
    }
  });

  it('rejects for nonexistent file', async () => {
    await expect(hashFile('/nonexistent/file/path.txt')).rejects.toThrow();
  });
});

describe('md5()', () => {
  it('produces a 32-char hex string', () => {
    expect(md5('hello')).toMatch(/^[0-9a-f]{32}$/);
  });

  it('matches known MD5 vector', () => {
    // echo -n "abc" | md5sum
    expect(md5('abc')).toBe('900150983cd24fb0d6963f7d28e17f72');
  });

  it('is deterministic', () => {
    expect(md5('test')).toBe(md5('test'));
  });
});

describe('murmur3()', () => {
  it('returns an unsigned 32-bit integer', () => {
    const result = murmur3('hello');
    expect(Number.isInteger(result)).toBe(true);
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThanOrEqual(0xffffffff);
  });

  it('is deterministic', () => {
    expect(murmur3('hello')).toBe(murmur3('hello'));
  });

  it('different inputs produce different hashes (in general)', () => {
    expect(murmur3('foo')).not.toBe(murmur3('bar'));
  });

  it('accepts a Buffer', () => {
    const buf = Buffer.from('hello', 'utf8');
    expect(murmur3(buf)).toBe(murmur3('hello'));
  });

  it('handles empty string', () => {
    const result = murmur3('');
    expect(Number.isInteger(result)).toBe(true);
  });

  it('seed changes the output', () => {
    expect(murmur3('hello', 0)).not.toBe(murmur3('hello', 42));
  });
});

describe('crc32()', () => {
  it('returns an unsigned 32-bit integer', () => {
    const result = crc32('hello');
    expect(Number.isInteger(result)).toBe(true);
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThanOrEqual(0xffffffff);
  });

  it('matches known CRC32 vector for "123456789"', () => {
    // Standard CRC32 check value
    expect(crc32('123456789')).toBe(0xcbf43926);
  });

  it('is deterministic', () => {
    expect(crc32('test')).toBe(crc32('test'));
  });

  it('accepts a Buffer', () => {
    const buf = Buffer.from('hello', 'utf8');
    expect(crc32(buf)).toBe(crc32('hello'));
  });

  it('different inputs produce different checksums', () => {
    expect(crc32('foo')).not.toBe(crc32('bar'));
  });
});
