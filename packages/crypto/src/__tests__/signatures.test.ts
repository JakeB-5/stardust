import { describe, it, expect } from 'vitest';
import { generateKeyPair, sign, verify } from '../signatures.js';

describe('generateKeyPair()', () => {
  it('generates an Ed25519 key pair by default', () => {
    const kp = generateKeyPair();
    expect(kp.algorithm).toBe('ed25519');
    expect(kp.privateKey).toContain('BEGIN PRIVATE KEY');
    expect(kp.publicKey).toContain('BEGIN PUBLIC KEY');
  });

  it('generates an RSA key pair when requested', () => {
    const kp = generateKeyPair('rsa', { modulusLength: 1024 });
    expect(kp.algorithm).toBe('rsa');
    expect(kp.privateKey).toContain('BEGIN PRIVATE KEY');
    expect(kp.publicKey).toContain('BEGIN PUBLIC KEY');
  });

  it('throws on unsupported algorithm', () => {
    // @ts-expect-error intentional bad value
    expect(() => generateKeyPair('dsa')).toThrow();
  });

  it('generates different key pairs each call', () => {
    const kp1 = generateKeyPair();
    const kp2 = generateKeyPair();
    expect(kp1.privateKey).not.toBe(kp2.privateKey);
    expect(kp1.publicKey).not.toBe(kp2.publicKey);
  });
}, { timeout: 30000 });

describe('sign() / verify() – Ed25519', () => {
  it('creates and verifies a signature for a string', () => {
    const kp = generateKeyPair('ed25519');
    const data = 'hello, digital signatures';
    const sig = sign(data, kp.privateKey);
    expect(verify(data, sig, kp.publicKey)).toBe(true);
  });

  it('creates and verifies a signature for a Buffer', () => {
    const kp = generateKeyPair('ed25519');
    const data = Buffer.from([1, 2, 3, 4, 5]);
    const sig = sign(data, kp.privateKey);
    expect(verify(data, sig, kp.publicKey)).toBe(true);
  });

  it('returns false for tampered data', () => {
    const kp = generateKeyPair('ed25519');
    const sig = sign('original', kp.privateKey);
    expect(verify('tampered', sig, kp.publicKey)).toBe(false);
  });

  it('returns false for wrong public key', () => {
    const kp1 = generateKeyPair('ed25519');
    const kp2 = generateKeyPair('ed25519');
    const sig = sign('data', kp1.privateKey);
    expect(verify('data', sig, kp2.publicKey)).toBe(false);
  });

  it('returns false for a corrupted signature', () => {
    const kp = generateKeyPair('ed25519');
    expect(verify('data', 'AAAAAAAAAAAAAAAA', kp.publicKey)).toBe(false);
  });

  it('signature is a base64 string', () => {
    const kp = generateKeyPair('ed25519');
    const sig = sign('test', kp.privateKey);
    expect(() => Buffer.from(sig, 'base64')).not.toThrow();
    expect(sig.length).toBeGreaterThan(0);
  });
});

describe('sign() / verify() – RSA', () => {
  // Use 1024-bit key to keep test fast
  it('creates and verifies an RSA-SHA256 signature', () => {
    const kp = generateKeyPair('rsa', { modulusLength: 1024 });
    const data = 'RSA signing test';
    const sig = sign(data, kp.privateKey);
    expect(verify(data, sig, kp.publicKey)).toBe(true);
  });

  it('returns false for tampered data with RSA key', () => {
    const kp = generateKeyPair('rsa', { modulusLength: 1024 });
    const sig = sign('original', kp.privateKey);
    expect(verify('different', sig, kp.publicKey)).toBe(false);
  });

  it('cross-algorithm verification returns false', () => {
    const ed = generateKeyPair('ed25519');
    const rsa = generateKeyPair('rsa', { modulusLength: 1024 });
    const sig = sign('data', ed.privateKey);
    // Verifying an Ed25519 sig with an RSA public key should fail gracefully
    expect(verify('data', sig, rsa.publicKey)).toBe(false);
  });
}, { timeout: 30000 });
