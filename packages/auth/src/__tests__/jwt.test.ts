import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  JWTService,
  JWTError,
  TokenExpiredError,
  TokenBlacklistedError,
  TokenInvalidError,
  MemoryTokenBlacklist,
} from '../jwt.js';

const SECRET = 'test-secret-key-for-unit-tests';

describe('JWTService', () => {
  let jwt: JWTService;

  beforeEach(() => {
    jwt = new JWTService({ secret: SECRET, expiresIn: '1h', issuer: 'test-issuer' });
  });

  // -------------------------------------------------------------------------
  // sign
  // -------------------------------------------------------------------------

  describe('sign', () => {
    it('creates a three-part JWT string', () => {
      const token = jwt.sign({ sub: 'user-1' });
      expect(token.split('.')).toHaveLength(3);
    });

    it('embeds sub claim', () => {
      const token = jwt.sign({ sub: 'user-42' });
      const decoded = jwt.decode(token);
      expect(decoded.payload.sub).toBe('user-42');
    });

    it('embeds custom claims', () => {
      const token = jwt.sign({ sub: 'u1', role: 'admin', org: 'acme' });
      const decoded = jwt.decode(token);
      expect(decoded.payload['role']).toBe('admin');
      expect(decoded.payload['org']).toBe('acme');
    });

    it('sets iat automatically', () => {
      const before = Math.floor(Date.now() / 1000);
      const token = jwt.sign({ sub: 'u1' });
      const after = Math.floor(Date.now() / 1000);
      const { iat } = jwt.decode(token).payload;
      expect(iat).toBeGreaterThanOrEqual(before);
      expect(iat).toBeLessThanOrEqual(after);
    });

    it('sets exp from default expiresIn', () => {
      const token = jwt.sign({ sub: 'u1' });
      const { iat, exp } = jwt.decode(token).payload;
      expect(exp).toBe((iat ?? 0) + 3600);
    });

    it('overrides expiresIn per-call', () => {
      const token = jwt.sign({ sub: 'u1' }, { expiresIn: '30m' });
      const { iat, exp } = jwt.decode(token).payload;
      expect(exp).toBe((iat ?? 0) + 1800);
    });

    it('sets default issuer', () => {
      const token = jwt.sign({ sub: 'u1' });
      expect(jwt.decode(token).payload.iss).toBe('test-issuer');
    });

    it('sets jti automatically', () => {
      const token = jwt.sign({ sub: 'u1' });
      expect(jwt.decode(token).payload.jti).toBeTruthy();
    });

    it('uses custom jwtId', () => {
      const token = jwt.sign({ sub: 'u1' }, { jwtId: 'my-jti' });
      expect(jwt.decode(token).payload.jti).toBe('my-jti');
    });

    it('supports HS384 algorithm', () => {
      const svc = new JWTService({ secret: SECRET, algorithm: 'HS384' });
      const token = svc.sign({ sub: 'u1' });
      expect(svc.decode(token).header.alg).toBe('HS384');
    });

    it('supports HS512 algorithm', () => {
      const svc = new JWTService({ secret: SECRET, algorithm: 'HS512' });
      const token = svc.sign({ sub: 'u1' });
      expect(svc.decode(token).header.alg).toBe('HS512');
    });
  });

  // -------------------------------------------------------------------------
  // verify
  // -------------------------------------------------------------------------

  describe('verify', () => {
    it('returns payload for valid token', () => {
      const token = jwt.sign({ sub: 'u1', role: 'admin' });
      const payload = jwt.verify(token);
      expect(payload.sub).toBe('u1');
      expect(payload['role']).toBe('admin');
    });

    it('throws TokenInvalidError for tampered token', () => {
      const token = jwt.sign({ sub: 'u1' });
      const parts = token.split('.');
      parts[2] = 'invalidsignature';
      expect(() => jwt.verify(parts.join('.'))).toThrow(TokenInvalidError);
    });

    it('throws TokenExpiredError for expired token', () => {
      const svc = new JWTService({ secret: SECRET, expiresIn: -1 });
      const token = svc.sign({ sub: 'u1' });
      expect(() => svc.verify(token)).toThrow(TokenExpiredError);
    });

    it('throws TokenInvalidError for malformed token', () => {
      expect(() => jwt.verify('not.a.jwt')).toThrow(TokenInvalidError);
    });

    it('validates issuer', () => {
      const token = jwt.sign({ sub: 'u1' });
      expect(() => jwt.verify(token, { issuer: 'wrong-issuer' })).toThrow(TokenInvalidError);
    });

    it('validates audience', () => {
      const svc = new JWTService({ secret: SECRET });
      const token = svc.sign({ sub: 'u1' }, { audience: 'api' });
      expect(() => svc.verify(token, { audience: 'wrong' })).toThrow(TokenInvalidError);
    });
  });

  // -------------------------------------------------------------------------
  // verifyAsync
  // -------------------------------------------------------------------------

  describe('verifyAsync', () => {
    it('resolves payload for valid token', async () => {
      const token = jwt.sign({ sub: 'u99' });
      const payload = await jwt.verifyAsync(token);
      expect(payload.sub).toBe('u99');
    });

    it('rejects for expired token', async () => {
      const svc = new JWTService({ secret: SECRET, expiresIn: -1 });
      const token = svc.sign({ sub: 'u1' });
      await expect(svc.verifyAsync(token)).rejects.toThrow(TokenExpiredError);
    });
  });

  // -------------------------------------------------------------------------
  // decode
  // -------------------------------------------------------------------------

  describe('decode', () => {
    it('decodes without verifying signature', () => {
      const token = jwt.sign({ sub: 'u1', foo: 'bar' });
      const parts = token.split('.');
      parts[2] = 'badsig';
      const decoded = jwt.decode(parts.join('.'));
      expect(decoded.payload.sub).toBe('u1');
      expect(decoded.payload['foo']).toBe('bar');
    });

    it('throws TokenInvalidError for completely invalid string', () => {
      expect(() => jwt.decode('garbage')).toThrow(TokenInvalidError);
    });
  });

  // -------------------------------------------------------------------------
  // refresh
  // -------------------------------------------------------------------------

  describe('refresh', () => {
    it('returns a new token with fresh expiry', async () => {
      const token = jwt.sign({ sub: 'u1' });
      const originalExp = jwt.decode(token).payload.exp;
      // Small wait to ensure different iat
      await new Promise((r) => setTimeout(r, 1100));
      const newToken = await jwt.refresh(token);
      const newExp = jwt.decode(newToken).payload.exp;
      expect(newExp).toBeGreaterThan(originalExp ?? 0);
    });

    it('blacklists the old token', async () => {
      const token = jwt.sign({ sub: 'u1' });
      await jwt.refresh(token);
      await expect(jwt.verifyAsync(token)).rejects.toThrow(TokenBlacklistedError);
    });

    it('preserves sub claim', async () => {
      const token = jwt.sign({ sub: 'user-abc' });
      const newToken = await jwt.refresh(token);
      expect(jwt.decode(newToken).payload.sub).toBe('user-abc');
    });
  });

  // -------------------------------------------------------------------------
  // revoke
  // -------------------------------------------------------------------------

  describe('revoke', () => {
    it('blacklists a token so verify fails', async () => {
      const token = jwt.sign({ sub: 'u1' });
      await jwt.revoke(token);
      await expect(jwt.verifyAsync(token)).rejects.toThrow(TokenBlacklistedError);
    });
  });

  // -------------------------------------------------------------------------
  // isExpired / isValid
  // -------------------------------------------------------------------------

  describe('isExpired', () => {
    it('returns false for fresh token', () => {
      const token = jwt.sign({ sub: 'u1' });
      expect(jwt.isExpired(token)).toBe(false);
    });

    it('returns true for expired token', () => {
      const svc = new JWTService({ secret: SECRET, expiresIn: -1 });
      const token = svc.sign({ sub: 'u1' });
      expect(svc.isExpired(token)).toBe(true);
    });
  });

  describe('isValid', () => {
    it('returns true for valid token', () => {
      const token = jwt.sign({ sub: 'u1' });
      expect(jwt.isValid(token)).toBe(true);
    });

    it('returns false for tampered token', () => {
      const token = jwt.sign({ sub: 'u1' });
      const parts = token.split('.');
      parts[2] = 'bad';
      expect(jwt.isValid(parts.join('.'))).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // MemoryTokenBlacklist
  // -------------------------------------------------------------------------

  describe('MemoryTokenBlacklist', () => {
    it('stores and checks JTIs', () => {
      const bl = new MemoryTokenBlacklist();
      const exp = Math.floor(Date.now() / 1000) + 3600;
      bl.add('jti-1', exp);
      expect(bl.has('jti-1')).toBe(true);
      expect(bl.has('jti-2')).toBe(false);
    });

    it('prunes expired entries', () => {
      const bl = new MemoryTokenBlacklist();
      const pastExp = Math.floor(Date.now() / 1000) - 1;
      bl.add('jti-old', pastExp);
      expect(bl.has('jti-old')).toBe(false); // auto-prunes on check
    });

    it('prune() removes expired entries', () => {
      const bl = new MemoryTokenBlacklist();
      bl.add('jti-ok', Math.floor(Date.now() / 1000) + 3600);
      bl.add('jti-expired', Math.floor(Date.now() / 1000) - 1);
      bl.prune();
      expect(bl.size).toBe(1);
    });
  });
});
