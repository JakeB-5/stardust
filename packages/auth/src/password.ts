/**
 * @stardust/auth - Password Authentication
 *
 * Handles user registration, login, password change, and password reset flows.
 * Uses @stardust/crypto for secure password hashing (scrypt).
 */

import { hashPassword, verifyPassword } from '@stardust/crypto';
import { randomToken } from '@stardust/crypto';
import { hash } from '@stardust/crypto';
import type {
  UserCredentials,
  PasswordAuthStore,
  PasswordAuthConfig,
  RegisterResult,
  LoginResult,
} from './types.js';

export type { UserCredentials, PasswordAuthStore, PasswordAuthConfig, RegisterResult, LoginResult };

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class PasswordAuthError extends Error {
  readonly code: string;

  constructor(message: string, code = 'PASSWORD_AUTH_ERROR') {
    super(message);
    this.name = 'PasswordAuthError';
    this.code = code;
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

export class InvalidCredentialsError extends PasswordAuthError {
  constructor(message = 'Invalid email or password') {
    super(message, 'INVALID_CREDENTIALS');
    this.name = 'InvalidCredentialsError';
  }
}

export class UserAlreadyExistsError extends PasswordAuthError {
  constructor(email: string) {
    super(`A user with email '${email}' already exists`, 'USER_ALREADY_EXISTS');
    this.name = 'UserAlreadyExistsError';
  }
}

export class UserNotFoundError extends PasswordAuthError {
  constructor(identifier: string) {
    super(`User '${identifier}' not found`, 'USER_NOT_FOUND');
    this.name = 'UserNotFoundError';
  }
}

export class InvalidResetTokenError extends PasswordAuthError {
  constructor(message = 'Invalid or expired reset token') {
    super(message, 'INVALID_RESET_TOKEN');
    this.name = 'InvalidResetTokenError';
  }
}

export class InactiveAccountError extends PasswordAuthError {
  constructor(message = 'Account is inactive') {
    super(message, 'INACTIVE_ACCOUNT');
    this.name = 'InactiveAccountError';
  }
}

// ---------------------------------------------------------------------------
// In-Memory Store (for development / testing)
// ---------------------------------------------------------------------------

export class MemoryPasswordStore implements PasswordAuthStore {
  private readonly _users = new Map<string, UserCredentials>();
  private readonly _emailIndex = new Map<string, string>(); // email -> id
  private readonly _resetTokens = new Map<string, { userId: string; expiresAt: number }>();
  private _idCounter = 1;

  async findByEmail(email: string): Promise<UserCredentials | null> {
    const id = this._emailIndex.get(email.toLowerCase());
    if (!id) return null;
    const user = this._users.get(id);
    return user ? { ...user } : null;
  }

  async findById(id: string): Promise<UserCredentials | null> {
    const user = this._users.get(id);
    return user ? { ...user } : null;
  }

  async create(email: string, passwordHash: string): Promise<UserCredentials> {
    const id = String(this._idCounter++);
    const user: UserCredentials = {
      id,
      email: email.toLowerCase(),
      passwordHash,
      active: true,
    };
    this._users.set(id, user);
    this._emailIndex.set(email.toLowerCase(), id);
    return { ...user };
  }

  async updatePassword(userId: string, passwordHash: string): Promise<void> {
    const user = this._users.get(userId);
    if (!user) throw new UserNotFoundError(userId);
    user.passwordHash = passwordHash;
  }

  async saveResetToken(userId: string, tokenHash: string, expiresAt: number): Promise<void> {
    this._resetTokens.set(tokenHash, { userId, expiresAt });
  }

  async getResetToken(tokenHash: string): Promise<{ userId: string; expiresAt: number } | null> {
    return this._resetTokens.get(tokenHash) ?? null;
  }

  async deleteResetToken(tokenHash: string): Promise<void> {
    this._resetTokens.delete(tokenHash);
  }

  /** Clear all data (test helper). */
  clear(): void {
    this._users.clear();
    this._emailIndex.clear();
    this._resetTokens.clear();
  }

  get userCount(): number {
    return this._users.size;
  }
}

// ---------------------------------------------------------------------------
// PasswordAuth
// ---------------------------------------------------------------------------

/**
 * Password-based authentication service.
 *
 * @example
 * ```ts
 * const auth = new PasswordAuth({ store: myStore, jwtService });
 *
 * const { user, token } = await auth.register('user@example.com', 'S3cur3P@ss!');
 * const { user: loggedIn, token: jwt } = await auth.login('user@example.com', 'S3cur3P@ss!');
 * ```
 */
export class PasswordAuth {
  private readonly _store: PasswordAuthStore;
  private readonly _jwtService: import('./jwt.js').JWTService | undefined;
  private readonly _sessionManager: import('./session.js').SessionManager | undefined;
  private readonly _resetTokenTtl: number;
  private readonly _useJwt: boolean;

  constructor(config: PasswordAuthConfig = {}) {
    this._store = config.store ?? new MemoryPasswordStore();
    this._jwtService = config.jwtService;
    this._sessionManager = config.sessionManager;
    this._resetTokenTtl = config.resetTokenTtl ?? 3600; // 1 hour
    this._useJwt = config.useJwt ?? true;
  }

  // -------------------------------------------------------------------------
  // register
  // -------------------------------------------------------------------------

  /**
   * Register a new user with an email and password.
   *
   * @param email    - User's email address.
   * @param password - Plain-text password (will be hashed).
   * @returns        The created user and optionally a token/sessionId.
   */
  async register(email: string, password: string): Promise<RegisterResult> {
    const normalizedEmail = email.toLowerCase().trim();

    // Check if user already exists
    const existing = await this._store.findByEmail(normalizedEmail);
    if (existing) {
      throw new UserAlreadyExistsError(normalizedEmail);
    }

    // Hash password
    const passwordHash = await hashPassword(password);

    // Create user
    const user = await this._store.create(normalizedEmail, passwordHash);

    // Issue token or session
    const result: RegisterResult = { user };
    if (this._useJwt && this._jwtService) {
      result.token = this._jwtService.sign({ sub: user.id, email: user.email });
    } else if (this._sessionManager) {
      const session = await this._sessionManager.create(user.id, { email: user.email });
      result.sessionId = session.id;
    }

    return result;
  }

  // -------------------------------------------------------------------------
  // login
  // -------------------------------------------------------------------------

  /**
   * Authenticate a user by email and password.
   *
   * @param email    - User's email address.
   * @param password - Plain-text password to verify.
   * @returns        The user and optionally a token/sessionId.
   */
  async login(email: string, password: string): Promise<LoginResult> {
    const normalizedEmail = email.toLowerCase().trim();

    const user = await this._store.findByEmail(normalizedEmail);
    if (!user) {
      // Use constant-time-like delay to prevent user enumeration
      await hashPassword('dummy_password_to_prevent_timing_attack');
      throw new InvalidCredentialsError();
    }

    if (user.active === false) {
      throw new InactiveAccountError();
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      throw new InvalidCredentialsError();
    }

    // Issue token or session
    const result: LoginResult = { user };
    if (this._useJwt && this._jwtService) {
      result.token = this._jwtService.sign({ sub: user.id, email: user.email });
    } else if (this._sessionManager) {
      const session = await this._sessionManager.create(user.id, { email: user.email });
      result.sessionId = session.id;
    }

    return result;
  }

  // -------------------------------------------------------------------------
  // changePassword
  // -------------------------------------------------------------------------

  /**
   * Change a user's password after verifying the old one.
   *
   * @param userId    - User's unique identifier.
   * @param oldPw     - Current plain-text password.
   * @param newPw     - New plain-text password.
   */
  async changePassword(userId: string, oldPw: string, newPw: string): Promise<void> {
    const user = await this._store.findById(userId);
    if (!user) {
      throw new UserNotFoundError(userId);
    }

    const valid = await verifyPassword(oldPw, user.passwordHash);
    if (!valid) {
      throw new InvalidCredentialsError('Current password is incorrect');
    }

    const newHash = await hashPassword(newPw);
    await this._store.updatePassword(userId, newHash);

    // Invalidate all sessions if session manager is provided
    if (this._sessionManager) {
      await this._sessionManager.destroyAll(userId);
    }
  }

  // -------------------------------------------------------------------------
  // requestReset
  // -------------------------------------------------------------------------

  /**
   * Generate a password reset token and store it.
   * In a real application you would email the token to the user.
   *
   * @param email - User's email address.
   * @returns     The plain-text reset token (send via email — do not log).
   */
  async requestReset(email: string): Promise<string> {
    const normalizedEmail = email.toLowerCase().trim();
    const user = await this._store.findByEmail(normalizedEmail);

    // Generate token regardless of whether the user exists (prevent user enumeration)
    const token = randomToken(32); // 256-bit URL-safe token
    const tokenHash = hash(token, 'sha256'); // store only the hash
    const expiresAt = Math.floor(Date.now() / 1000) + this._resetTokenTtl;

    if (user) {
      await this._store.saveResetToken(user.id, tokenHash, expiresAt);
    }

    return token; // caller must send this via email
  }

  // -------------------------------------------------------------------------
  // resetPassword
  // -------------------------------------------------------------------------

  /**
   * Reset a user's password using a valid reset token.
   *
   * @param token   - Plain-text reset token.
   * @param newPw   - New plain-text password.
   */
  async resetPassword(token: string, newPw: string): Promise<void> {
    const tokenHash = hash(token, 'sha256');
    const stored = await this._store.getResetToken(tokenHash);

    if (!stored) {
      throw new InvalidResetTokenError();
    }

    if (Math.floor(Date.now() / 1000) > stored.expiresAt) {
      await this._store.deleteResetToken(tokenHash);
      throw new InvalidResetTokenError('Reset token has expired');
    }

    const newHash = await hashPassword(newPw);
    await this._store.updatePassword(stored.userId, newHash);
    await this._store.deleteResetToken(tokenHash);

    // Invalidate all sessions
    if (this._sessionManager) {
      await this._sessionManager.destroyAll(stored.userId);
    }
  }

  // -------------------------------------------------------------------------
  // verifyPassword (utility)
  // -------------------------------------------------------------------------

  /**
   * Verify a password against a stored hash without going through login flow.
   * Useful for re-authentication checks.
   */
  async verifyPassword(password: string, storedHash: string): Promise<boolean> {
    return verifyPassword(password, storedHash);
  }

  // -------------------------------------------------------------------------
  // Getters
  // -------------------------------------------------------------------------

  get store(): PasswordAuthStore {
    return this._store;
  }
}
