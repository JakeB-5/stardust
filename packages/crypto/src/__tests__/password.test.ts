import { describe, it, expect } from 'vitest';
import { hashPassword, verifyPassword, PasswordPolicy } from '../password.js';

describe('hashPassword()', () => {
  it('returns a string in $scrypt$...$...$... format', async () => {
    const h = await hashPassword('mypassword');
    expect(h).toMatch(/^\$scrypt\$.+\$.+\$.+$/);
  });

  it('produces different hashes for the same password (random salt)', async () => {
    const h1 = await hashPassword('same');
    const h2 = await hashPassword('same');
    expect(h1).not.toBe(h2);
  });

  it('encodes N, r, p, len in the params segment', async () => {
    const h = await hashPassword('pw', { cost: 1024, blockSize: 4, parallelization: 2, keyLength: 16 });
    expect(h).toContain('N=1024');
    expect(h).toContain('r=4');
    expect(h).toContain('p=2');
    expect(h).toContain('len=16');
  });

  it('custom saltLength affects hash', async () => {
    const h = await hashPassword('pw', { cost: 1024, saltLength: 32 });
    const parts = h.split('$');
    // parts[3] is the salt hex; 32-byte salt → 64 hex chars
    expect(parts[3]).toHaveLength(64);
  });
}, { timeout: 30000 });

describe('verifyPassword()', () => {
  it('returns true for correct password', async () => {
    const h = await hashPassword('correct', { cost: 1024 });
    expect(await verifyPassword('correct', h)).toBe(true);
  });

  it('returns false for wrong password', async () => {
    const h = await hashPassword('correct', { cost: 1024 });
    expect(await verifyPassword('wrong', h)).toBe(false);
  });

  it('throws on malformed hash', async () => {
    await expect(verifyPassword('pw', 'not-a-valid-hash')).rejects.toThrow();
  });

  it('throws on wrong scheme', async () => {
    await expect(verifyPassword('pw', '$bcrypt$...$...$...')).rejects.toThrow();
  });

  it('is consistent across calls', async () => {
    const h = await hashPassword('stable', { cost: 1024 });
    expect(await verifyPassword('stable', h)).toBe(true);
    expect(await verifyPassword('stable', h)).toBe(true);
  });

  it('returns false for empty password vs non-empty hash', async () => {
    const h = await hashPassword('notempty', { cost: 1024 });
    expect(await verifyPassword('', h)).toBe(false);
  });
}, { timeout: 30000 });

describe('PasswordPolicy', () => {
  it('accepts a password meeting minimum length', () => {
    const policy = new PasswordPolicy({ minLength: 6 });
    expect(policy.isValid('abcdef')).toBe(true);
  });

  it('rejects a password below minimum length', () => {
    const policy = new PasswordPolicy({ minLength: 8 });
    const result = policy.validate('short');
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('8 characters');
  });

  it('enforces uppercase requirement', () => {
    const policy = new PasswordPolicy({ requireUppercase: true });
    expect(policy.isValid('nouppercase1!')).toBe(false);
    expect(policy.isValid('HasUpper1!')).toBe(true);
  });

  it('enforces lowercase requirement', () => {
    const policy = new PasswordPolicy({ requireLowercase: true });
    expect(policy.isValid('NOLOWERCASE1!')).toBe(false);
    expect(policy.isValid('HasLower1!')).toBe(true);
  });

  it('enforces digit requirement', () => {
    const policy = new PasswordPolicy({ requireDigits: true });
    expect(policy.isValid('NoDigitHere!')).toBe(false);
    expect(policy.isValid('HasDigit1!')).toBe(true);
  });

  it('enforces special character requirement', () => {
    const policy = new PasswordPolicy({ requireSpecialChars: true });
    expect(policy.isValid('NoSpecial1')).toBe(false);
    expect(policy.isValid('HasSpecial1!')).toBe(true);
  });

  it('accumulates multiple errors', () => {
    const policy = new PasswordPolicy({
      minLength: 12,
      requireUppercase: true,
      requireDigits: true,
    });
    const result = policy.validate('short');
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThanOrEqual(2);
  });

  it('accepts all-requirements-met password', () => {
    const policy = new PasswordPolicy({
      minLength: 8,
      requireUppercase: true,
      requireLowercase: true,
      requireDigits: true,
      requireSpecialChars: true,
    });
    expect(policy.isValid('Abcdef1!')).toBe(true);
  });

  it('default policy accepts any 8+ char password', () => {
    const policy = new PasswordPolicy();
    expect(policy.isValid('12345678')).toBe(true);
    expect(policy.isValid('1234567')).toBe(false);
  });
});
