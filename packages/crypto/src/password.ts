import { scrypt, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);

// Default scrypt parameters (OWASP recommended minimums)
const DEFAULT_COST = 16384;       // N – CPU/memory cost (power of 2)
const DEFAULT_BLOCK_SIZE = 8;     // r
const DEFAULT_PARALLELIZATION = 1; // p
const DEFAULT_KEY_LENGTH = 32;    // derived key length in bytes
const DEFAULT_SALT_LENGTH = 16;   // random salt length in bytes

export interface ScryptOptions {
  /** CPU/memory cost factor (N). Must be a power of 2. Default: 16384 */
  cost?: number;
  /** Block size (r). Default: 8 */
  blockSize?: number;
  /** Parallelization factor (p). Default: 1 */
  parallelization?: number;
  /** Derived key length in bytes. Default: 32 */
  keyLength?: number;
  /** Random salt length in bytes. Default: 16 */
  saltLength?: number;
}

/**
 * Hash a password using scrypt.
 * Returns a self-contained string in the format:
 *   $scrypt$N=<N>,r=<r>,p=<p>,len=<len>$<salt_hex>$<hash_hex>
 */
export async function hashPassword(
  password: string,
  options: ScryptOptions = {},
): Promise<string> {
  const N = options.cost ?? DEFAULT_COST;
  const r = options.blockSize ?? DEFAULT_BLOCK_SIZE;
  const p = options.parallelization ?? DEFAULT_PARALLELIZATION;
  const keylen = options.keyLength ?? DEFAULT_KEY_LENGTH;
  const saltLen = options.saltLength ?? DEFAULT_SALT_LENGTH;

  const salt = randomBytes(saltLen);
  const derivedKey = (await scryptAsync(password, salt, keylen, { N, r, p })) as Buffer;

  const params = `N=${N},r=${r},p=${p},len=${keylen}`;
  const saltHex = salt.toString('hex');
  const hashHex = derivedKey.toString('hex');

  return `$scrypt$${params}$${saltHex}$${hashHex}`;
}

/**
 * Verify a password against a stored scrypt hash.
 * Uses constant-time comparison to prevent timing attacks.
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  // Parse the stored hash format: $scrypt$params$salt$hash
  const parts = storedHash.split('$');
  // parts[0] = '', parts[1] = 'scrypt', parts[2] = params, parts[3] = salt, parts[4] = hash
  if (parts.length !== 5 || parts[1] !== 'scrypt') {
    throw new Error('Invalid password hash format');
  }

  const paramsStr = parts[2] ?? '';
  const saltHex = parts[3] ?? '';
  const hashHex = parts[4] ?? '';

  // Parse params: N=<N>,r=<r>,p=<p>,len=<len>
  const paramMap: Record<string, number> = {};
  for (const kv of paramsStr.split(',')) {
    const [k, v] = kv.split('=');
    if (k !== undefined && v !== undefined) {
      paramMap[k] = parseInt(v, 10);
    }
  }

  const N = paramMap['N'] ?? DEFAULT_COST;
  const r = paramMap['r'] ?? DEFAULT_BLOCK_SIZE;
  const p = paramMap['p'] ?? DEFAULT_PARALLELIZATION;
  const keylen = paramMap['len'] ?? DEFAULT_KEY_LENGTH;

  const salt = Buffer.from(saltHex, 'hex');
  const expectedHash = Buffer.from(hashHex, 'hex');

  let derivedKey: Buffer;
  try {
    derivedKey = (await scryptAsync(password, salt, keylen, { N, r, p })) as Buffer;
  } catch {
    return false;
  }

  if (derivedKey.length !== expectedHash.length) {
    return false;
  }

  return timingSafeEqual(derivedKey, expectedHash);
}

// ---------------------------------------------------------------------------
// Password Policy
// ---------------------------------------------------------------------------

export interface PasswordPolicyOptions {
  /** Minimum password length. Default: 8 */
  minLength?: number;
  /** Require at least one uppercase letter. Default: false */
  requireUppercase?: boolean;
  /** Require at least one lowercase letter. Default: false */
  requireLowercase?: boolean;
  /** Require at least one digit. Default: false */
  requireDigits?: boolean;
  /** Require at least one special character. Default: false */
  requireSpecialChars?: boolean;
  /** Custom set of allowed special characters. Default: !@#$%^&*()_+-=[]{}|;:,.<>? */
  specialChars?: string;
}

export interface PasswordValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * PasswordPolicy validates passwords against configurable rules.
 */
export class PasswordPolicy {
  private readonly minLength: number;
  private readonly requireUppercase: boolean;
  private readonly requireLowercase: boolean;
  private readonly requireDigits: boolean;
  private readonly requireSpecialChars: boolean;
  private readonly specialChars: string;

  constructor(options: PasswordPolicyOptions = {}) {
    this.minLength = options.minLength ?? 8;
    this.requireUppercase = options.requireUppercase ?? false;
    this.requireLowercase = options.requireLowercase ?? false;
    this.requireDigits = options.requireDigits ?? false;
    this.requireSpecialChars = options.requireSpecialChars ?? false;
    this.specialChars = options.specialChars ?? '!@#$%^&*()_+-=[]{}|;:,.<>?';
  }

  /**
   * Validate a password against the policy.
   * Returns an object with `valid` flag and list of `errors`.
   */
  validate(password: string): PasswordValidationResult {
    const errors: string[] = [];

    if (password.length < this.minLength) {
      errors.push(`Password must be at least ${this.minLength} characters long`);
    }

    if (this.requireUppercase && !/[A-Z]/.test(password)) {
      errors.push('Password must contain at least one uppercase letter');
    }

    if (this.requireLowercase && !/[a-z]/.test(password)) {
      errors.push('Password must contain at least one lowercase letter');
    }

    if (this.requireDigits && !/[0-9]/.test(password)) {
      errors.push('Password must contain at least one digit');
    }

    if (this.requireSpecialChars) {
      const escaped = this.specialChars.replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
      const re = new RegExp(`[${escaped}]`);
      if (!re.test(password)) {
        errors.push(`Password must contain at least one special character (${this.specialChars})`);
      }
    }

    return { valid: errors.length === 0, errors };
  }

  /**
   * Returns true if the password meets the policy.
   */
  isValid(password: string): boolean {
    return this.validate(password).valid;
  }
}
