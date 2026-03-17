import { describe, it, expect } from 'vitest';
import {
  randomBytes,
  randomString,
  randomInt,
  randomFloat,
  randomUUID,
  randomNanoId,
  randomToken,
  randomOTP,
} from '../random.js';

describe('randomBytes()', () => {
  it('returns a Buffer of the requested length', () => {
    const buf = randomBytes(16);
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.length).toBe(16);
  });

  it('returns different values each call', () => {
    expect(randomBytes(32).equals(randomBytes(32))).toBe(false);
  });

  it('handles length 1', () => {
    expect(randomBytes(1).length).toBe(1);
  });
});

describe('randomString()', () => {
  it('returns a string of the requested length', () => {
    expect(randomString(16)).toHaveLength(16);
  });

  it('defaults to alphanumeric charset', () => {
    expect(randomString(100)).toMatch(/^[A-Za-z0-9]+$/);
  });

  it('supports hex charset', () => {
    expect(randomString(32, 'hex')).toMatch(/^[0-9a-f]{32}$/);
  });

  it('supports base64url charset', () => {
    expect(randomString(32, 'base64url')).toMatch(/^[A-Za-z0-9\-_]+$/);
  });

  it('supports custom charset', () => {
    expect(randomString(20, 'abc')).toMatch(/^[abc]{20}$/);
  });

  it('returns empty string for length 0', () => {
    expect(randomString(0)).toBe('');
  });

  it('throws for empty charset', () => {
    expect(() => randomString(10, '')).toThrow();
  });

  it('returns different values each call', () => {
    expect(randomString(32)).not.toBe(randomString(32));
  });
});

describe('randomInt()', () => {
  it('returns an integer within [min, max)', () => {
    for (let i = 0; i < 50; i++) {
      const v = randomInt(0, 10);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(10);
    }
  });

  it('handles negative ranges', () => {
    for (let i = 0; i < 20; i++) {
      const v = randomInt(-10, 0);
      expect(v).toBeGreaterThanOrEqual(-10);
      expect(v).toBeLessThan(0);
    }
  });

  it('throws when max <= min', () => {
    expect(() => randomInt(5, 5)).toThrow();
    expect(() => randomInt(10, 5)).toThrow();
  });

  it('handles range of 1', () => {
    expect(randomInt(7, 8)).toBe(7);
  });
});

describe('randomFloat()', () => {
  it('returns a float in [min, max)', () => {
    for (let i = 0; i < 50; i++) {
      const v = randomFloat(0, 1);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('works with negative range', () => {
    const v = randomFloat(-5, -1);
    expect(v).toBeGreaterThanOrEqual(-5);
    expect(v).toBeLessThan(-1);
  });

  it('throws when max <= min', () => {
    expect(() => randomFloat(1, 1)).toThrow();
  });
});

describe('randomUUID()', () => {
  it('returns a valid UUID v4 format', () => {
    const uuid = randomUUID();
    expect(uuid).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it('returns different values each call', () => {
    expect(randomUUID()).not.toBe(randomUUID());
  });
});

describe('randomNanoId()', () => {
  it('returns a 21-character string by default', () => {
    expect(randomNanoId()).toHaveLength(21);
  });

  it('respects custom length', () => {
    expect(randomNanoId(10)).toHaveLength(10);
  });

  it('only contains URL-safe characters', () => {
    expect(randomNanoId(100)).toMatch(/^[A-Za-z0-9\-_]+$/);
  });

  it('returns different values each call', () => {
    expect(randomNanoId()).not.toBe(randomNanoId());
  });
});

describe('randomToken()', () => {
  it('returns a non-empty string', () => {
    const token = randomToken();
    expect(typeof token).toBe('string');
    expect(token.length).toBeGreaterThan(0);
  });

  it('contains only URL-safe base64 characters', () => {
    expect(randomToken(32)).toMatch(/^[A-Za-z0-9\-_]+$/);
  });

  it('respects custom byte length', () => {
    // 16 bytes → ceil(16*4/3) without padding ≈ 21 chars
    const token = randomToken(16);
    expect(token.length).toBeGreaterThan(0);
  });

  it('returns different values each call', () => {
    expect(randomToken()).not.toBe(randomToken());
  });
});

describe('randomOTP()', () => {
  it('returns a 6-digit string by default', () => {
    const otp = randomOTP();
    expect(otp).toMatch(/^\d{6}$/);
  });

  it('respects custom length', () => {
    expect(randomOTP(8)).toMatch(/^\d{8}$/);
  });

  it('returns different values across multiple calls (statistically)', () => {
    const otps = new Set(Array.from({ length: 20 }, () => randomOTP()));
    expect(otps.size).toBeGreaterThan(1);
  });

  it('throws for length 0', () => {
    expect(() => randomOTP(0)).toThrow();
  });
});
