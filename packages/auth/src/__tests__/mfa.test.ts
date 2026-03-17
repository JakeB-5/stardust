import { describe, it, expect, beforeEach } from 'vitest';
import {
  MFAService,
  MFAError,
  InvalidTOTPCodeError,
  InvalidBackupCodeError,
  MemoryMFAStore,
} from '../mfa.js';
import type { TOTPSecret } from '../types.js';

describe('MemoryMFAStore', () => {
  let store: MemoryMFAStore;

  beforeEach(() => {
    store = new MemoryMFAStore();
  });

  it('saves and retrieves backup codes', async () => {
    const codes = [{ code: 'ABC-DEF', used: false }, { code: 'GHI-JKL', used: false }];
    await store.saveBackupCodes('user-1', codes);
    const retrieved = await store.getBackupCodes('user-1');
    expect(retrieved).toHaveLength(2);
    expect(retrieved[0]!.code).toBe('ABC-DEF');
  });

  it('returns empty array for user with no backup codes', async () => {
    expect(await store.getBackupCodes('nobody')).toHaveLength(0);
  });

  it('marks a backup code as used', async () => {
    await store.saveBackupCodes('user-1', [{ code: 'USE-ME', used: false }]);
    await store.markBackupCodeUsed('user-1', 'USE-ME');
    const codes = await store.getBackupCodes('user-1');
    expect(codes[0]!.used).toBe(true);
  });

  it('replacing backup codes overwrites old ones', async () => {
    await store.saveBackupCodes('user-1', [{ code: 'OLD-CODE', used: false }]);
    await store.saveBackupCodes('user-1', [{ code: 'NEW-CODE', used: false }]);
    const codes = await store.getBackupCodes('user-1');
    expect(codes).toHaveLength(1);
    expect(codes[0]!.code).toBe('NEW-CODE');
  });
});

describe('MFAService', () => {
  let mfa: MFAService;

  beforeEach(() => {
    mfa = new MFAService({ window: 1 });
  });

  // -------------------------------------------------------------------------
  // generateSecret
  // -------------------------------------------------------------------------

  describe('generateSecret', () => {
    it('returns a TOTPSecret object', () => {
      const secret = mfa.generateSecret();
      expect(secret.secret).toBeTruthy();
      expect(secret.algorithm).toBe('SHA1');
      expect(secret.digits).toBe(6);
      expect(secret.period).toBe(30);
    });

    it('secret is a non-empty Base32 string', () => {
      const secret = mfa.generateSecret();
      expect(/^[A-Z2-7]+$/.test(secret.secret)).toBe(true);
    });

    it('respects custom algorithm', () => {
      const secret = mfa.generateSecret({ algorithm: 'SHA256' });
      expect(secret.algorithm).toBe('SHA256');
    });

    it('respects custom digits', () => {
      const secret = mfa.generateSecret({ digits: 8 });
      expect(secret.digits).toBe(8);
    });

    it('respects custom period', () => {
      const secret = mfa.generateSecret({ period: 60 });
      expect(secret.period).toBe(60);
    });

    it('generates unique secrets on each call', () => {
      const s1 = mfa.generateSecret();
      const s2 = mfa.generateSecret();
      expect(s1.secret).not.toBe(s2.secret);
    });
  });

  // -------------------------------------------------------------------------
  // generateQRCode
  // -------------------------------------------------------------------------

  describe('generateQRCode', () => {
    it('returns an otpauth:// URL', () => {
      const secret = mfa.generateSecret();
      const url = mfa.generateQRCode(secret, 'user@example.com', 'MyApp');
      expect(url.startsWith('otpauth://totp/')).toBe(true);
    });

    it('includes the secret in the URL', () => {
      const secret = mfa.generateSecret();
      const url = mfa.generateQRCode(secret, 'user@example.com');
      expect(url).toContain(`secret=${secret.secret}`);
    });

    it('includes algorithm in URL', () => {
      const secret = mfa.generateSecret({ algorithm: 'SHA256' });
      const url = mfa.generateQRCode(secret, 'user@example.com');
      expect(url).toContain('algorithm=SHA256');
    });

    it('includes issuer when provided', () => {
      const secret = mfa.generateSecret();
      const url = mfa.generateQRCode(secret, 'user@example.com', 'Acme');
      expect(url).toContain('issuer=Acme');
    });

    it('encodes label with issuer prefix', () => {
      const secret = mfa.generateSecret();
      const url = mfa.generateQRCode(secret, 'user@example.com', 'Acme');
      expect(url).toContain(encodeURIComponent('Acme:user@example.com'));
    });
  });

  // -------------------------------------------------------------------------
  // verifyCode
  // -------------------------------------------------------------------------

  describe('verifyCode', () => {
    it('verifies a correct TOTP code', () => {
      const secret = mfa.generateSecret();
      const code = mfa.generateCurrentCode(secret);
      expect(mfa.verifyCode(secret, code)).toBe(true);
    });

    it('rejects an incorrect code', () => {
      const secret = mfa.generateSecret();
      expect(mfa.verifyCode(secret, '000000')).toBe(false);
    });

    it('rejects wrong-length code', () => {
      const secret = mfa.generateSecret();
      expect(mfa.verifyCode(secret, '12345')).toBe(false);
    });

    it('accepts codes within the time window', () => {
      const secret = mfa.generateSecret({ period: 30 });
      const now = Math.floor(Date.now() / 1000);
      // Previous time step
      const prevStep = now - 30;
      const prevCode = mfa.generateCurrentCode(secret, prevStep);
      expect(mfa.verifyCode(secret, prevCode, now)).toBe(true);
    });

    it('verifyCodeOrThrow throws for invalid code', () => {
      const secret = mfa.generateSecret();
      expect(() => mfa.verifyCodeOrThrow(secret, '000000')).toThrow(InvalidTOTPCodeError);
    });

    it('verifyCodeOrThrow does not throw for valid code', () => {
      const secret = mfa.generateSecret();
      const code = mfa.generateCurrentCode(secret);
      expect(() => mfa.verifyCodeOrThrow(secret, code)).not.toThrow();
    });

    it('works with SHA256 algorithm', () => {
      const secret = mfa.generateSecret({ algorithm: 'SHA256' });
      const code = mfa.generateCurrentCode(secret);
      expect(mfa.verifyCode(secret, code)).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // generateBackupCodes
  // -------------------------------------------------------------------------

  describe('generateBackupCodes', () => {
    it('generates the requested number of codes', () => {
      const codes = mfa.generateBackupCodes(8);
      expect(codes).toHaveLength(8);
    });

    it('all codes are initially unused', () => {
      const codes = mfa.generateBackupCodes(5);
      expect(codes.every((c) => !c.used)).toBe(true);
    });

    it('all codes are unique', () => {
      const codes = mfa.generateBackupCodes(10);
      const unique = new Set(codes.map((c) => c.code));
      expect(unique.size).toBe(10);
    });

    it('generates default 8 codes', () => {
      expect(mfa.generateBackupCodes().length).toBe(8);
    });

    it('generates numeric codes in numeric format', () => {
      const codes = mfa.generateBackupCodes(5, 'numeric');
      for (const c of codes) {
        expect(/^\d{8}$/.test(c.code)).toBe(true);
      }
    });

    it('generates alphanumeric codes with dash separator', () => {
      const codes = mfa.generateBackupCodes(5, 'alphanumeric');
      for (const c of codes) {
        expect(c.code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
      }
    });
  });

  // -------------------------------------------------------------------------
  // verifyBackupCode
  // -------------------------------------------------------------------------

  describe('verifyBackupCode', () => {
    it('verifies a valid unused backup code', async () => {
      const codes = mfa.generateBackupCodes(3);
      await mfa.saveBackupCodes('user-1', codes);
      await expect(mfa.verifyBackupCode('user-1', codes[0]!.code)).resolves.not.toThrow();
    });

    it('marks the code as used after verification', async () => {
      const codes = mfa.generateBackupCodes(3);
      await mfa.saveBackupCodes('user-1', codes);
      await mfa.verifyBackupCode('user-1', codes[0]!.code);
      const remaining = await mfa.getRemainingBackupCodes('user-1');
      expect(remaining).toHaveLength(2);
    });

    it('throws InvalidBackupCodeError for already-used code', async () => {
      const codes = mfa.generateBackupCodes(3);
      await mfa.saveBackupCodes('user-1', codes);
      await mfa.verifyBackupCode('user-1', codes[0]!.code);
      await expect(mfa.verifyBackupCode('user-1', codes[0]!.code))
        .rejects.toThrow(InvalidBackupCodeError);
    });

    it('throws InvalidBackupCodeError for unknown code', async () => {
      await mfa.saveBackupCodes('user-1', [{ code: 'REAL-CODE', used: false }]);
      await expect(mfa.verifyBackupCode('user-1', 'FAKE-CODE'))
        .rejects.toThrow(InvalidBackupCodeError);
    });

    it('is case-insensitive', async () => {
      const codes = [{ code: 'ABCD-EFGH', used: false }];
      await mfa.saveBackupCodes('user-1', codes);
      await expect(mfa.verifyBackupCode('user-1', 'abcd-efgh')).resolves.not.toThrow();
    });
  });

  // -------------------------------------------------------------------------
  // countRemainingBackupCodes
  // -------------------------------------------------------------------------

  describe('countRemainingBackupCodes', () => {
    it('returns correct count of unused codes', async () => {
      const codes = mfa.generateBackupCodes(5);
      await mfa.saveBackupCodes('user-1', codes);
      await mfa.verifyBackupCode('user-1', codes[0]!.code);
      expect(await mfa.countRemainingBackupCodes('user-1')).toBe(4);
    });

    it('returns 0 for user with no codes', async () => {
      expect(await mfa.countRemainingBackupCodes('no-one')).toBe(0);
    });
  });
});
