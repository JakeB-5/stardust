/**
 * @stardust/auth - JWT Service
 *
 * A class-based wrapper around @stardust/crypto JWT primitives.
 * Adds token blacklisting, token refresh, and configurable defaults.
 */

import { createJWT, verifyJWT, decodeJWT } from '@stardust/crypto';
import { randomUUID } from '@stardust/crypto';
import type {
  JWTClaims,
  JWTSignOptions,
  JWTVerifyOptions,
  JWTServiceConfig,
  JWTAlgorithm,
} from './types.js';

// Re-export underlying types for consumers
export type { JWTClaims, JWTSignOptions, JWTVerifyOptions, JWTServiceConfig, JWTAlgorithm };

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class JWTError extends Error {
  readonly code: string;

  constructor(message: string, code = 'JWT_ERROR') {
    super(message);
    this.name = 'JWTError';
    this.code = code;
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

export class TokenExpiredError extends JWTError {
  constructor(message = 'Token has expired') {
    super(message, 'TOKEN_EXPIRED');
    this.name = 'TokenExpiredError';
  }
}

export class TokenBlacklistedError extends JWTError {
  constructor(message = 'Token has been revoked') {
    super(message, 'TOKEN_BLACKLISTED');
    this.name = 'TokenBlacklistedError';
  }
}

export class TokenInvalidError extends JWTError {
  constructor(message = 'Token is invalid') {
    super(message, 'TOKEN_INVALID');
    this.name = 'TokenInvalidError';
  }
}

// ---------------------------------------------------------------------------
// Blacklist store interface
// ---------------------------------------------------------------------------

/** Interface for storing blacklisted token JTIs. */
export interface TokenBlacklist {
  add(jti: string, expiresAt: number): Promise<void> | void;
  has(jti: string): Promise<boolean> | boolean;
  /** Optional: remove expired entries. */
  prune?(): Promise<void> | void;
}

/** In-memory blacklist implementation. */
export class MemoryTokenBlacklist implements TokenBlacklist {
  private readonly _store = new Map<string, number>();

  add(jti: string, expiresAt: number): void {
    this._store.set(jti, expiresAt);
  }

  has(jti: string): boolean {
    const exp = this._store.get(jti);
    if (exp === undefined) return false;
    // Auto-prune expired entry
    if (Date.now() / 1000 > exp) {
      this._store.delete(jti);
      return false;
    }
    return true;
  }

  prune(): void {
    const now = Date.now() / 1000;
    for (const [jti, exp] of this._store.entries()) {
      if (now > exp) {
        this._store.delete(jti);
      }
    }
  }

  get size(): number {
    return this._store.size;
  }
}

// ---------------------------------------------------------------------------
// Decoded token shape
// ---------------------------------------------------------------------------

export interface DecodedToken {
  header: {
    alg: JWTAlgorithm;
    typ: 'JWT';
  };
  payload: JWTClaims;
  signature: string;
}

// ---------------------------------------------------------------------------
// JWTService
// ---------------------------------------------------------------------------

/**
 * High-level JWT service with blacklisting and refresh support.
 *
 * @example
 * ```ts
 * const jwt = new JWTService({ secret: 'my-secret', expiresIn: '1h' });
 * const token = jwt.sign({ sub: 'user-123', role: 'admin' });
 * const payload = jwt.verify(token);
 * ```
 */
export class JWTService {
  private readonly _secret: string | Buffer;
  private readonly _algorithm: JWTAlgorithm;
  private readonly _expiresIn: number | string;
  private readonly _issuer: string | undefined;
  private readonly _audience: string | string[] | undefined;
  private readonly _blacklist: TokenBlacklist;

  constructor(config: JWTServiceConfig, blacklist?: TokenBlacklist) {
    this._secret = config.secret;
    this._algorithm = config.algorithm ?? 'HS256';
    this._expiresIn = config.expiresIn ?? '1h';
    this._issuer = config.issuer;
    this._audience = config.audience;
    this._blacklist = blacklist ?? new MemoryTokenBlacklist();
  }

  // -------------------------------------------------------------------------
  // sign
  // -------------------------------------------------------------------------

  /**
   * Create a signed JWT token.
   *
   * @param payload  - Custom claims to embed in the token.
   * @param options  - Override default sign options.
   * @returns        Signed JWT string.
   */
  sign(payload: JWTClaims, options?: JWTSignOptions): string {
    const jti = options?.jwtId ?? randomUUID();
    const mergedOptions = {
      algorithm: options?.algorithm ?? this._algorithm,
      expiresIn: options?.expiresIn ?? this._expiresIn,
      issuer: options?.issuer ?? this._issuer,
      audience: options?.audience ?? this._audience,
      notBefore: options?.notBefore,
      jwtId: jti,
    };

    // Remove undefined keys to avoid polluting claims
    const cleanOptions: JWTSignOptions = {};
    if (mergedOptions.algorithm) cleanOptions.algorithm = mergedOptions.algorithm;
    if (mergedOptions.expiresIn !== undefined) cleanOptions.expiresIn = mergedOptions.expiresIn;
    if (mergedOptions.issuer !== undefined) cleanOptions.issuer = mergedOptions.issuer;
    if (mergedOptions.audience !== undefined) cleanOptions.audience = mergedOptions.audience;
    if (mergedOptions.notBefore !== undefined) cleanOptions.notBefore = mergedOptions.notBefore;
    cleanOptions.jwtId = mergedOptions.jwtId;

    return createJWT(payload, this._secret, cleanOptions);
  }

  // -------------------------------------------------------------------------
  // verify
  // -------------------------------------------------------------------------

  /**
   * Verify a token's signature, expiry, and blacklist status.
   *
   * @throws {TokenBlacklistedError} if the token has been revoked.
   * @throws {TokenExpiredError}     if the token has expired.
   * @throws {TokenInvalidError}     for any other verification failure.
   */
  verify(token: string, options?: JWTVerifyOptions): JWTClaims {
    let payload: JWTClaims;
    try {
      payload = verifyJWT(token, this._secret, {
        issuer: options?.issuer ?? this._issuer,
        audience: options?.audience ?? this._audience,
        clockTolerance: options?.clockTolerance,
        ignoreExpiration: options?.ignoreExpiration,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('expired')) {
        throw new TokenExpiredError(msg);
      }
      throw new TokenInvalidError(msg);
    }

    // Check blacklist
    if (payload.jti) {
      const blacklisted = this._blacklist.has(payload.jti);
      if (blacklisted instanceof Promise) {
        // Synchronous caller cannot await — surface an error eagerly in async path
        throw new TokenInvalidError('Blacklist check requires async verify — use verifyAsync');
      }
      if (blacklisted) {
        throw new TokenBlacklistedError();
      }
    }

    return payload;
  }

  /**
   * Async version of verify — supports async blacklist stores.
   */
  async verifyAsync(token: string, options?: JWTVerifyOptions): Promise<JWTClaims> {
    let payload: JWTClaims;
    try {
      payload = verifyJWT(token, this._secret, {
        issuer: options?.issuer ?? this._issuer,
        audience: options?.audience ?? this._audience,
        clockTolerance: options?.clockTolerance,
        ignoreExpiration: options?.ignoreExpiration,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('expired')) {
        throw new TokenExpiredError(msg);
      }
      throw new TokenInvalidError(msg);
    }

    if (payload.jti) {
      const blacklisted = await this._blacklist.has(payload.jti);
      if (blacklisted) {
        throw new TokenBlacklistedError();
      }
    }

    return payload;
  }

  // -------------------------------------------------------------------------
  // decode
  // -------------------------------------------------------------------------

  /**
   * Decode a token without verifying the signature.
   * Useful for inspecting claims in non-sensitive contexts.
   */
  decode(token: string): DecodedToken {
    try {
      return decodeJWT(token) as DecodedToken;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new TokenInvalidError(`Failed to decode token: ${msg}`);
    }
  }

  // -------------------------------------------------------------------------
  // refresh
  // -------------------------------------------------------------------------

  /**
   * Refresh a token by verifying the old one and issuing a new one
   * with the same subject/claims but a fresh expiry.
   *
   * The old token is added to the blacklist.
   *
   * @param token   - Existing (possibly near-expiry) token.
   * @param options - Override sign options for the new token.
   */
  async refresh(token: string, options?: JWTSignOptions): Promise<string> {
    // Allow expired tokens during refresh (clock tolerance is generous)
    const payload = await this.verifyAsync(token, { ignoreExpiration: true });

    // Blacklist old token
    if (payload.jti) {
      const exp = payload.exp ?? Math.floor(Date.now() / 1000) + 3600;
      await this._blacklist.add(payload.jti, exp);
    }

    // Strip time-based claims; the sign method will regenerate them
    const { iat, exp, nbf, jti, ...rest } = payload;
    void iat; void exp; void nbf; void jti;

    return this.sign(rest, options);
  }

  // -------------------------------------------------------------------------
  // revoke
  // -------------------------------------------------------------------------

  /**
   * Revoke a token by adding its JTI to the blacklist.
   * The token must be valid (not expired) for the JTI to be extracted.
   * Pass `ignoreExpiration: true` in options to revoke expired tokens too.
   */
  async revoke(token: string, options?: { ignoreExpiration?: boolean }): Promise<void> {
    let payload: JWTClaims;
    try {
      payload = verifyJWT(token, this._secret, {
        ignoreExpiration: options?.ignoreExpiration,
      });
    } catch {
      // Decode without verification to get JTI even if invalid
      try {
        const decoded = this.decode(token);
        payload = decoded.payload;
      } catch {
        return; // Cannot extract JTI — nothing to blacklist
      }
    }

    if (payload.jti) {
      const exp = payload.exp ?? Math.floor(Date.now() / 1000) + 86400;
      await this._blacklist.add(payload.jti, exp);
    }
  }

  // -------------------------------------------------------------------------
  // isExpired / isValid
  // -------------------------------------------------------------------------

  /**
   * Check whether a token is expired without throwing.
   */
  isExpired(token: string): boolean {
    try {
      const decoded = this.decode(token);
      if (decoded.payload.exp === undefined) return false;
      return Math.floor(Date.now() / 1000) > decoded.payload.exp;
    } catch {
      return true;
    }
  }

  /**
   * Check whether a token is valid (signature + expiry + blacklist).
   * Returns false instead of throwing.
   */
  isValid(token: string): boolean {
    try {
      this.verify(token);
      return true;
    } catch {
      return false;
    }
  }

  // -------------------------------------------------------------------------
  // getExpiry
  // -------------------------------------------------------------------------

  /**
   * Get the expiry timestamp (Unix seconds) of a token without verification.
   * Returns undefined if the token has no exp claim.
   */
  getExpiry(token: string): number | undefined {
    try {
      return this.decode(token).payload.exp;
    } catch {
      return undefined;
    }
  }

  // -------------------------------------------------------------------------
  // pruneBlacklist
  // -------------------------------------------------------------------------

  /** Remove expired entries from the in-memory blacklist. */
  pruneBlacklist(): void {
    if (this._blacklist.prune) {
      void this._blacklist.prune();
    }
  }

  // -------------------------------------------------------------------------
  // Getters
  // -------------------------------------------------------------------------

  get algorithm(): JWTAlgorithm {
    return this._algorithm;
  }

  get issuer(): string | undefined {
    return this._issuer;
  }
}
