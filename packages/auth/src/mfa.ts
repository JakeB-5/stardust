/**
 * @stardust/auth - Multi-Factor Authentication (MFA)
 *
 * Implements TOTP (RFC 6238) for time-based one-time passwords,
 * QR code URL generation, and backup code management.
 */

import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';
import { randomString } from '@stardust/crypto';
import type { TOTPSecret, BackupCode, MFAStore } from './types.js';

export type { TOTPSecret, BackupCode, MFAStore };

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class MFAError extends Error {
  readonly code: string;

  constructor(message: string, code = 'MFA_ERROR') {
    super(message);
    this.name = 'MFAError';
    this.code = code;
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

export class InvalidTOTPCodeError extends MFAError {
  constructor(message = 'Invalid or expired TOTP code') {
    super(message, 'INVALID_TOTP_CODE');
    this.name = 'InvalidTOTPCodeError';
  }
}

export class InvalidBackupCodeError extends MFAError {
  constructor(message = 'Invalid or already-used backup code') {
    super(message, 'INVALID_BACKUP_CODE');
    this.name = 'InvalidBackupCodeError';
  }
}

// ---------------------------------------------------------------------------
// In-Memory MFA Store
// ---------------------------------------------------------------------------

export class MemoryMFAStore implements MFAStore {
  private readonly _codes = new Map<string, BackupCode[]>();

  async saveBackupCodes(userId: string, codes: BackupCode[]): Promise<void> {
    this._codes.set(userId, codes.map((c) => ({ ...c })));
  }

  async getBackupCodes(userId: string): Promise<BackupCode[]> {
    return (this._codes.get(userId) ?? []).map((c) => ({ ...c }));
  }

  async markBackupCodeUsed(userId: string, code: string): Promise<void> {
    const codes = this._codes.get(userId);
    if (!codes) return;
    const entry = codes.find((c) => c.code === code);
    if (entry) entry.used = true;
  }

  clear(): void {
    this._codes.clear();
  }
}

// ---------------------------------------------------------------------------
// Base32 encoding/decoding (RFC 4648)
// ---------------------------------------------------------------------------

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Encode a Buffer to Base32 (no padding). */
function base32Encode(buf: Buffer): string {
  let result = '';
  let bits = 0;
  let value = 0;

  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | (buf[i] ?? 0);
    bits += 8;

    while (bits >= 5) {
      bits -= 5;
      result += BASE32_ALPHABET[(value >>> bits) & 0x1f];
    }
  }

  if (bits > 0) {
    result += BASE32_ALPHABET[(value << (5 - bits)) & 0x1f];
  }

  return result;
}

/** Decode a Base32 string to a Buffer. Ignores padding. */
function base32Decode(str: string): Buffer {
  // Remove padding and normalize to uppercase
  const normalized = str.toUpperCase().replace(/=+$/, '').replace(/\s/g, '');
  let bits = 0;
  let value = 0;
  const output: number[] = [];

  for (const char of normalized) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) throw new MFAError(`Invalid Base32 character: '${char}'`, 'BASE32_ERROR');
    value = (value << 5) | idx;
    bits += 5;

    if (bits >= 8) {
      bits -= 8;
      output.push((value >>> bits) & 0xff);
    }
  }

  return Buffer.from(output);
}

// ---------------------------------------------------------------------------
// TOTP implementation (RFC 6238 / RFC 4226)
// ---------------------------------------------------------------------------

/**
 * Compute HOTP (RFC 4226) for given key and counter.
 * @param key     - HMAC key (Base32-decoded secret)
 * @param counter - 8-byte counter value
 * @param digits  - OTP length (default: 6)
 * @param algo    - HMAC algorithm (default: sha1)
 */
function computeHOTP(
  key: Buffer,
  counter: bigint,
  digits: number,
  algo: 'sha1' | 'sha256' | 'sha512',
): string {
  // Pack counter as 8-byte big-endian buffer
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(counter);

  const hmac = createHmac(algo, key).update(counterBuf).digest();

  // Dynamic truncation (RFC 4226 §5.3)
  const offset = (hmac[hmac.length - 1] ?? 0) & 0x0f;
  const code =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);

  const otp = code % Math.pow(10, digits);
  return String(otp).padStart(digits, '0');
}

/**
 * Map TOTPSecret algorithm to Node.js HMAC digest name.
 */
function algoToDigest(algorithm: 'SHA1' | 'SHA256' | 'SHA512'): 'sha1' | 'sha256' | 'sha512' {
  switch (algorithm) {
    case 'SHA1': return 'sha1';
    case 'SHA256': return 'sha256';
    case 'SHA512': return 'sha512';
  }
}

// ---------------------------------------------------------------------------
// MFAService
// ---------------------------------------------------------------------------

/**
 * Multi-Factor Authentication service.
 *
 * @example
 * ```ts
 * const mfa = new MFAService();
 *
 * const secret = mfa.generateSecret();
 * const qrUrl = mfa.generateQRCode(secret, 'user@example.com', 'MyApp');
 * const valid = mfa.verifyCode(secret, userEnteredCode);
 *
 * const backupCodes = await mfa.generateBackupCodes(8);
 * await mfa.saveBackupCodes('user-id', backupCodes);
 * ```
 */
export class MFAService {
  private readonly _store: MFAStore;
  /** Number of time steps to check before/after current (clock drift tolerance). */
  private readonly _window: number;

  constructor(options: { store?: MFAStore; window?: number } = {}) {
    this._store = options.store ?? new MemoryMFAStore();
    this._window = options.window ?? 1;
  }

  // -------------------------------------------------------------------------
  // generateSecret
  // -------------------------------------------------------------------------

  /**
   * Generate a new TOTP secret.
   *
   * @param options - Override default TOTP parameters.
   * @returns       A TOTPSecret with the Base32-encoded secret.
   */
  generateSecret(options: {
    algorithm?: 'SHA1' | 'SHA256' | 'SHA512';
    digits?: number;
    period?: number;
    secretLength?: number;
  } = {}): TOTPSecret {
    const secretLength = options.secretLength ?? 20; // 160 bits (recommended for SHA1)
    const secretBytes = randomBytes(secretLength);
    const secret = base32Encode(secretBytes);

    return {
      secret,
      algorithm: options.algorithm ?? 'SHA1',
      digits: options.digits ?? 6,
      period: options.period ?? 30,
    };
  }

  // -------------------------------------------------------------------------
  // generateQRCode
  // -------------------------------------------------------------------------

  /**
   * Generate an `otpauth://` URL for QR code display in authenticator apps.
   *
   * @param totpSecret - TOTPSecret from generateSecret().
   * @param label      - Account label (typically user email).
   * @param issuer     - Service/app name.
   * @returns          URL string that can be encoded as a QR code.
   */
  generateQRCode(totpSecret: TOTPSecret, label: string, issuer?: string): string {
    const params = new URLSearchParams({
      secret: totpSecret.secret,
      algorithm: totpSecret.algorithm,
      digits: String(totpSecret.digits),
      period: String(totpSecret.period),
    });

    if (issuer) {
      params.set('issuer', issuer);
    }

    const encodedLabel = encodeURIComponent(
      issuer ? `${issuer}:${label}` : label,
    );

    return `otpauth://totp/${encodedLabel}?${params.toString()}`;
  }

  // -------------------------------------------------------------------------
  // verifyCode
  // -------------------------------------------------------------------------

  /**
   * Verify a TOTP code against the secret.
   * Checks within the configured time window (±window steps).
   *
   * @param totpSecret - The stored TOTP secret.
   * @param code       - 6-digit (or configured-length) code entered by the user.
   * @param timestamp  - Unix seconds to check against. Defaults to now.
   * @returns          true if valid, false otherwise.
   */
  verifyCode(totpSecret: TOTPSecret, code: string, timestamp?: number): boolean {
    if (!code || code.length !== totpSecret.digits) return false;

    const now = timestamp ?? Math.floor(Date.now() / 1000);
    const currentStep = Math.floor(now / totpSecret.period);
    const key = base32Decode(totpSecret.secret);
    const digest = algoToDigest(totpSecret.algorithm);

    // Check current step and window steps before/after
    for (let i = -this._window; i <= this._window; i++) {
      const step = BigInt(currentStep + i);
      const expected = computeHOTP(key, step, totpSecret.digits, digest);
      // Constant-time comparison to prevent timing attacks
      if (timingSafeCompareStrings(expected, code)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Verify and throw if the code is invalid.
   *
   * @throws {InvalidTOTPCodeError} if the code is invalid.
   */
  verifyCodeOrThrow(totpSecret: TOTPSecret, code: string, timestamp?: number): void {
    if (!this.verifyCode(totpSecret, code, timestamp)) {
      throw new InvalidTOTPCodeError();
    }
  }

  // -------------------------------------------------------------------------
  // generateCurrentCode (for testing / display)
  // -------------------------------------------------------------------------

  /**
   * Generate the current TOTP code for a secret.
   * Primarily useful for testing.
   */
  generateCurrentCode(totpSecret: TOTPSecret, timestamp?: number): string {
    const now = timestamp ?? Math.floor(Date.now() / 1000);
    const step = BigInt(Math.floor(now / totpSecret.period));
    const key = base32Decode(totpSecret.secret);
    const digest = algoToDigest(totpSecret.algorithm);
    return computeHOTP(key, step, totpSecret.digits, digest);
  }

  // -------------------------------------------------------------------------
  // generateBackupCodes
  // -------------------------------------------------------------------------

  /**
   * Generate a set of single-use backup codes.
   *
   * @param count  - Number of codes to generate. Default: 8.
   * @param format - Code format: 'alphanumeric' (default) or 'numeric'.
   * @returns      Array of unused BackupCode objects.
   */
  generateBackupCodes(
    count = 8,
    format: 'alphanumeric' | 'numeric' = 'alphanumeric',
  ): BackupCode[] {
    const codes: BackupCode[] = [];
    const seen = new Set<string>();

    while (codes.length < count) {
      let code: string;
      if (format === 'numeric') {
        // 8-digit numeric code
        code = randomString(8, 'numeric');
      } else {
        // Format: XXXX-XXXX (8 alphanumeric chars with hyphen)
        const part1 = randomString(4, 'alphanumeric').toUpperCase();
        const part2 = randomString(4, 'alphanumeric').toUpperCase();
        code = `${part1}-${part2}`;
      }

      if (!seen.has(code)) {
        seen.add(code);
        codes.push({ code, used: false });
      }
    }

    return codes;
  }

  // -------------------------------------------------------------------------
  // saveBackupCodes
  // -------------------------------------------------------------------------

  /**
   * Persist backup codes for a user (replaces existing codes).
   */
  async saveBackupCodes(userId: string, codes: BackupCode[]): Promise<void> {
    await this._store.saveBackupCodes(userId, codes);
  }

  // -------------------------------------------------------------------------
  // verifyBackupCode
  // -------------------------------------------------------------------------

  /**
   * Verify and consume a backup code.
   * Marks the code as used if valid.
   *
   * @throws {InvalidBackupCodeError} if the code is not found or already used.
   */
  async verifyBackupCode(userId: string, code: string): Promise<void> {
    const storedCodes = await this._store.getBackupCodes(userId);
    const normalizedCode = code.trim().toUpperCase();

    const entry = storedCodes.find(
      (c) => c.code.toUpperCase() === normalizedCode,
    );

    if (!entry) {
      throw new InvalidBackupCodeError();
    }

    if (entry.used) {
      throw new InvalidBackupCodeError('Backup code has already been used');
    }

    await this._store.markBackupCodeUsed(userId, entry.code);
  }

  /**
   * Get remaining (unused) backup codes for a user.
   */
  async getRemainingBackupCodes(userId: string): Promise<BackupCode[]> {
    const codes = await this._store.getBackupCodes(userId);
    return codes.filter((c) => !c.used);
  }

  /**
   * Count remaining backup codes for a user.
   */
  async countRemainingBackupCodes(userId: string): Promise<number> {
    const remaining = await this.getRemainingBackupCodes(userId);
    return remaining.length;
  }

  // -------------------------------------------------------------------------
  // Getters
  // -------------------------------------------------------------------------

  get store(): MFAStore {
    return this._store;
  }

  get window(): number {
    return this._window;
  }
}

// ---------------------------------------------------------------------------
// Timing-safe string comparison
// ---------------------------------------------------------------------------

/**
 * Constant-time string comparison to prevent timing attacks.
 */
function timingSafeCompareStrings(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return timingSafeEqual(bufA, bufB);
}
