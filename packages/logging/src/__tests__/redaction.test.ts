/**
 * Tests for data redaction
 */

import { describe, it, expect } from 'vitest';
import { Redactor, redact, DEFAULT_PATTERNS } from '../redaction.js';

describe('Redactor', () => {
  let redactor: Redactor;

  beforeEach(() => {
    redactor = new Redactor();
  });

  describe('built-in patterns', () => {
    it('redacts password field', () => {
      const result = redactor.redact({ password: 'secret123' });
      expect(result['password']).toBe('[REDACTED]');
    });

    it('redacts token field', () => {
      const result = redactor.redact({ token: 'abc123' });
      expect(result['token']).toBe('[REDACTED]');
    });

    it('redacts secret field', () => {
      const result = redactor.redact({ secret: 'mysecret' });
      expect(result['secret']).toBe('[REDACTED]');
    });

    it('redacts authorization field', () => {
      const result = redactor.redact({ authorization: 'Bearer xyz' });
      expect(result['authorization']).toBe('[REDACTED]');
    });

    it('redacts cookie field', () => {
      const result = redactor.redact({ cookie: 'session=abc' });
      expect(result['cookie']).toBe('[REDACTED]');
    });

    it('redacts api_key field', () => {
      const result = redactor.redact({ api_key: 'key-123' });
      expect(result['api_key']).toBe('[REDACTED]');
    });

    it('is case-insensitive', () => {
      const result = redactor.redact({ PASSWORD: 'secret', Token: 'abc' });
      expect(result['PASSWORD']).toBe('[REDACTED]');
      expect(result['Token']).toBe('[REDACTED]');
    });

    it('preserves non-sensitive fields', () => {
      const result = redactor.redact({ userId: 42, name: 'Alice', action: 'login' });
      expect(result['userId']).toBe(42);
      expect(result['name']).toBe('Alice');
      expect(result['action']).toBe('login');
    });
  });

  describe('deep redaction', () => {
    it('redacts nested sensitive fields', () => {
      const result = redactor.redact({
        user: { name: 'Alice', password: 'secret' },
      });
      expect((result['user'] as Record<string, unknown>)['password']).toBe('[REDACTED]');
      expect((result['user'] as Record<string, unknown>)['name']).toBe('Alice');
    });

    it('redacts deeply nested fields', () => {
      const result = redactor.redact({
        a: { b: { c: { token: 'deep-secret' } } },
      });
      expect(
        ((result['a'] as Record<string, unknown>)['b'] as Record<string, unknown>)['c'] as Record<string, unknown>,
      ).toMatchObject({ token: '[REDACTED]' });
    });

    it('redacts sensitive fields in arrays of objects', () => {
      const result = redactor.redact({
        users: [{ name: 'Alice', password: 'p1' }, { name: 'Bob', password: 'p2' }],
      });
      const users = result['users'] as Array<Record<string, unknown>>;
      expect(users[0]!['password']).toBe('[REDACTED]');
      expect(users[1]!['password']).toBe('[REDACTED]');
      expect(users[0]!['name']).toBe('Alice');
    });

    it('disables deep redaction when deep is false', () => {
      const shallow = new Redactor({ deep: false });
      const result = shallow.redact({ user: { password: 'secret' } });
      // Top-level 'user' is not sensitive, and deep is off
      expect((result['user'] as Record<string, unknown>)['password']).toBe('secret');
    });
  });

  describe('explicit path redaction', () => {
    it('redacts fields at explicit dot-notation paths', () => {
      const result = redactor.redact(
        { meta: { internal: 'sensitive' } },
        ['meta.internal'],
      );
      expect((result['meta'] as Record<string, unknown>)['internal']).toBe('[REDACTED]');
    });

    it('redacts top-level explicit path', () => {
      const result = redactor.redact({ ssn: '123-45-6789', name: 'Alice' }, ['ssn']);
      expect(result['ssn']).toBe('[REDACTED]');
      expect(result['name']).toBe('Alice');
    });
  });

  describe('custom replacement', () => {
    it('uses custom replacement string', () => {
      const r = new Redactor({ replacement: '***' });
      const result = r.redact({ password: 'secret' });
      expect(result['password']).toBe('***');
    });
  });

  describe('custom patterns', () => {
    it('redacts fields matching additional patterns', () => {
      const r = new Redactor({ additionalPatterns: [/^myCustomField$/] });
      const result = r.redact({ myCustomField: 'sensitive', safe: 'ok' });
      expect(result['myCustomField']).toBe('[REDACTED]');
      expect(result['safe']).toBe('ok');
    });
  });

  describe('isSensitiveKey', () => {
    it('returns true for known sensitive keys', () => {
      expect(redactor.isSensitiveKey('password')).toBe(true);
      expect(redactor.isSensitiveKey('token')).toBe(true);
    });

    it('returns false for non-sensitive keys', () => {
      expect(redactor.isSensitiveKey('username')).toBe(false);
      expect(redactor.isSensitiveKey('userId')).toBe(false);
    });
  });

  describe('module-level redact()', () => {
    it('works as standalone function', () => {
      const result = redact({ password: 'secret', name: 'Alice' });
      expect(result['password']).toBe('[REDACTED]');
      expect(result['name']).toBe('Alice');
    });
  });

  describe('does not mutate input', () => {
    it('original object is unchanged', () => {
      const original = { password: 'secret', name: 'Alice' };
      redactor.redact(original);
      expect(original['password']).toBe('secret');
    });
  });

  describe('DEFAULT_PATTERNS', () => {
    it('is a non-empty array of RegExp', () => {
      expect(Array.isArray(DEFAULT_PATTERNS)).toBe(true);
      expect(DEFAULT_PATTERNS.length).toBeGreaterThan(0);
      expect(DEFAULT_PATTERNS[0]).toBeInstanceOf(RegExp);
    });
  });
});
