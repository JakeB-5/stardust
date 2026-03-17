import { describe, it, expect, vi, afterEach } from 'vitest';
import { createJWT, verifyJWT, decodeJWT } from '../tokens.js';

const SECRET = 'super-secret-key-for-testing';

afterEach(() => {
  vi.useRealTimers();
});

describe('createJWT()', () => {
  it('returns a three-part dot-separated string', () => {
    const token = createJWT({ sub: 'user1' }, SECRET);
    const parts = token.split('.');
    expect(parts).toHaveLength(3);
  });

  it('header encodes alg and typ', () => {
    const token = createJWT({}, SECRET, { algorithm: 'HS256' });
    const { header } = decodeJWT(token);
    expect(header.alg).toBe('HS256');
    expect(header.typ).toBe('JWT');
  });

  it('defaults to HS256', () => {
    const token = createJWT({}, SECRET);
    expect(decodeJWT(token).header.alg).toBe('HS256');
  });

  it('supports HS384', () => {
    const token = createJWT({}, SECRET, { algorithm: 'HS384' });
    expect(decodeJWT(token).header.alg).toBe('HS384');
  });

  it('supports HS512', () => {
    const token = createJWT({}, SECRET, { algorithm: 'HS512' });
    expect(decodeJWT(token).header.alg).toBe('HS512');
  });

  it('sets iat automatically', () => {
    const before = Math.floor(Date.now() / 1000);
    const token = createJWT({}, SECRET);
    const after = Math.floor(Date.now() / 1000);
    const { payload } = decodeJWT(token);
    expect(payload.iat).toBeGreaterThanOrEqual(before);
    expect(payload.iat).toBeLessThanOrEqual(after);
  });

  it('sets exp when expiresIn (number) is provided', () => {
    const now = Math.floor(Date.now() / 1000);
    const token = createJWT({}, SECRET, { expiresIn: 3600 });
    const { payload } = decodeJWT(token);
    expect(payload.exp).toBeGreaterThanOrEqual(now + 3600 - 2);
    expect(payload.exp).toBeLessThanOrEqual(now + 3600 + 2);
  });

  it('sets exp when expiresIn is "1h"', () => {
    const now = Math.floor(Date.now() / 1000);
    const token = createJWT({}, SECRET, { expiresIn: '1h' });
    const { payload } = decodeJWT(token);
    expect(payload.exp).toBeGreaterThanOrEqual(now + 3599);
  });

  it('sets exp when expiresIn is "7d"', () => {
    const now = Math.floor(Date.now() / 1000);
    const token = createJWT({}, SECRET, { expiresIn: '7d' });
    const { payload } = decodeJWT(token);
    expect(payload.exp).toBeGreaterThanOrEqual(now + 7 * 86400 - 2);
  });

  it('sets iss when issuer is provided', () => {
    const token = createJWT({}, SECRET, { issuer: 'my-service' });
    expect(decodeJWT(token).payload.iss).toBe('my-service');
  });

  it('sets aud when audience is provided', () => {
    const token = createJWT({}, SECRET, { audience: 'my-app' });
    expect(decodeJWT(token).payload.aud).toBe('my-app');
  });

  it('preserves custom payload claims', () => {
    const token = createJWT({ userId: 42, role: 'admin' }, SECRET);
    const { payload } = decodeJWT(token);
    expect(payload['userId']).toBe(42);
    expect(payload['role']).toBe('admin');
  });

  it('throws on invalid expiresIn format', () => {
    expect(() => createJWT({}, SECRET, { expiresIn: 'bad' })).toThrow();
  });
});

describe('verifyJWT()', () => {
  it('returns the payload for a valid token', () => {
    const token = createJWT({ sub: 'user1' }, SECRET);
    const payload = verifyJWT(token, SECRET);
    expect(payload.sub).toBe('user1');
  });

  it('throws on wrong secret', () => {
    const token = createJWT({}, SECRET);
    expect(() => verifyJWT(token, 'wrong-secret')).toThrow(/signature/i);
  });

  it('throws on tampered payload', () => {
    const token = createJWT({ sub: 'user1' }, SECRET);
    const parts = token.split('.');
    // Replace payload with a different base64url string
    const tampered = `${parts[0]}.${Buffer.from('{"sub":"admin"}').toString('base64url')}.${parts[2]}`;
    expect(() => verifyJWT(tampered, SECRET)).toThrow();
  });

  it('throws on expired token', () => {
    const token = createJWT({}, SECRET, { expiresIn: -10 }); // already expired
    expect(() => verifyJWT(token, SECRET)).toThrow(/expired/i);
  });

  it('accepts token within clock tolerance', () => {
    const token = createJWT({}, SECRET, { expiresIn: -2 });
    // With 5-second tolerance it should pass
    expect(() => verifyJWT(token, SECRET, { clockTolerance: 5 })).not.toThrow();
  });

  it('skips expiry when ignoreExpiration is true', () => {
    const token = createJWT({}, SECRET, { expiresIn: -100 });
    expect(() => verifyJWT(token, SECRET, { ignoreExpiration: true })).not.toThrow();
  });

  it('validates issuer', () => {
    const token = createJWT({}, SECRET, { issuer: 'correct-issuer' });
    expect(() => verifyJWT(token, SECRET, { issuer: 'wrong-issuer' })).toThrow(/issuer/i);
    expect(() => verifyJWT(token, SECRET, { issuer: 'correct-issuer' })).not.toThrow();
  });

  it('validates audience', () => {
    const token = createJWT({}, SECRET, { audience: 'my-app' });
    expect(() => verifyJWT(token, SECRET, { audience: 'other-app' })).toThrow(/audience/i);
    expect(() => verifyJWT(token, SECRET, { audience: 'my-app' })).not.toThrow();
  });

  it('throws on malformed token', () => {
    expect(() => verifyJWT('not.a.valid.jwt.token', SECRET)).toThrow();
    expect(() => verifyJWT('onlytwoparts.here', SECRET)).toThrow();
  });
});

describe('decodeJWT()', () => {
  it('decodes header and payload without verification', () => {
    const token = createJWT({ sub: 'user1', role: 'admin' }, SECRET);
    const decoded = decodeJWT(token);
    expect(decoded.header.alg).toBe('HS256');
    expect(decoded.payload.sub).toBe('user1');
    expect(decoded.payload['role']).toBe('admin');
    expect(typeof decoded.signature).toBe('string');
  });

  it('does not throw for a valid token with wrong secret (no verification)', () => {
    const token = createJWT({}, 'secret1');
    expect(() => decodeJWT(token)).not.toThrow();
  });

  it('throws for a malformed token', () => {
    expect(() => decodeJWT('bad')).toThrow();
  });
});
