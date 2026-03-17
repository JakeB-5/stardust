/**
 * @stardust/auth - Session Management
 *
 * Provides session creation, retrieval, update, and destruction.
 * Supports pluggable session stores (memory, db, redis, etc.).
 */

import { randomToken } from '@stardust/crypto';
import type { Session, SessionStore, SessionManagerConfig } from './types.js';

export type { Session, SessionStore, SessionManagerConfig };

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class SessionError extends Error {
  readonly code: string;

  constructor(message: string, code = 'SESSION_ERROR') {
    super(message);
    this.name = 'SessionError';
    this.code = code;
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

export class SessionNotFoundError extends SessionError {
  constructor(sessionId: string) {
    super(`Session '${sessionId}' not found`, 'SESSION_NOT_FOUND');
    this.name = 'SessionNotFoundError';
  }
}

export class SessionExpiredError extends SessionError {
  constructor(sessionId: string) {
    super(`Session '${sessionId}' has expired`, 'SESSION_EXPIRED');
    this.name = 'SessionExpiredError';
  }
}

// ---------------------------------------------------------------------------
// MemorySessionStore
// ---------------------------------------------------------------------------

/**
 * In-memory session store.
 * Suitable for development and testing; not recommended for production.
 */
export class MemorySessionStore implements SessionStore {
  private readonly _sessions = new Map<string, Session>();

  async get(sessionId: string): Promise<Session | null> {
    const session = this._sessions.get(sessionId);
    if (!session) return null;
    // Check expiry
    if (session.expiresAt !== undefined && Date.now() > session.expiresAt) {
      this._sessions.delete(sessionId);
      return null;
    }
    return { ...session, data: { ...session.data } };
  }

  async set(session: Session): Promise<void> {
    this._sessions.set(session.id, { ...session, data: { ...session.data } });
  }

  async delete(sessionId: string): Promise<void> {
    this._sessions.delete(sessionId);
  }

  async deleteByUserId(userId: string): Promise<void> {
    for (const [id, session] of this._sessions.entries()) {
      if (session.userId === userId) {
        this._sessions.delete(id);
      }
    }
  }

  async touch(sessionId: string, expiresAt?: number): Promise<void> {
    const session = this._sessions.get(sessionId);
    if (!session) return;
    session.lastAccessedAt = Date.now();
    if (expiresAt !== undefined) {
      session.expiresAt = expiresAt;
    }
  }

  /** Number of active sessions in the store. */
  get size(): number {
    return this._sessions.size;
  }

  /** Remove all expired sessions. */
  prune(): void {
    const now = Date.now();
    for (const [id, session] of this._sessions.entries()) {
      if (session.expiresAt !== undefined && now > session.expiresAt) {
        this._sessions.delete(id);
      }
    }
  }

  /** Clear all sessions (test helper). */
  clear(): void {
    this._sessions.clear();
  }
}

// ---------------------------------------------------------------------------
// SessionManager
// ---------------------------------------------------------------------------

/**
 * Manages user sessions: create, get, update, and destroy.
 *
 * @example
 * ```ts
 * const manager = new SessionManager({ ttl: 3600 });
 * const session = await manager.create('user-123', { ip: '1.2.3.4' });
 * const found = await manager.get(session.id);
 * await manager.destroy(session.id);
 * ```
 */
export class SessionManager {
  private readonly _store: SessionStore;
  private readonly _ttl: number;
  private readonly _rolling: boolean;
  readonly cookieName: string;

  constructor(config: SessionManagerConfig = {}) {
    this._ttl = config.ttl ?? 86400; // 24 hours default
    this._rolling = config.rolling ?? true;
    this._store = config.store ?? new MemorySessionStore();
    this.cookieName = config.cookieName ?? 'sid';
  }

  // -------------------------------------------------------------------------
  // create
  // -------------------------------------------------------------------------

  /**
   * Create a new session for the given user.
   *
   * @param userId - The user's unique identifier.
   * @param data   - Optional initial session data.
   * @returns      The created session.
   */
  async create(userId: string, data: Record<string, unknown> = {}): Promise<Session> {
    const now = Date.now();
    const session: Session = {
      id: this._generateId(),
      userId,
      data: { ...data },
      createdAt: now,
      lastAccessedAt: now,
      expiresAt: this._ttl > 0 ? now + this._ttl * 1000 : undefined,
    };

    await this._store.set(session);
    return { ...session, data: { ...session.data } };
  }

  // -------------------------------------------------------------------------
  // get
  // -------------------------------------------------------------------------

  /**
   * Retrieve a session by ID.
   * Returns null if the session does not exist or has expired.
   * Automatically renews the session if rolling is enabled.
   */
  async get(sessionId: string): Promise<Session | null> {
    const session = await this._store.get(sessionId);
    if (!session) return null;

    // Rolling: renew expiry on access
    if (this._rolling && this._ttl > 0) {
      const newExpiry = Date.now() + this._ttl * 1000;
      await this._store.touch(sessionId, newExpiry);
      return { ...session, lastAccessedAt: Date.now(), expiresAt: newExpiry };
    }

    return session;
  }

  /**
   * Retrieve a session, throwing if not found or expired.
   */
  async getOrThrow(sessionId: string): Promise<Session> {
    const session = await this._store.get(sessionId);
    if (!session) {
      throw new SessionNotFoundError(sessionId);
    }
    if (session.expiresAt !== undefined && Date.now() > session.expiresAt) {
      await this._store.delete(sessionId);
      throw new SessionExpiredError(sessionId);
    }

    if (this._rolling && this._ttl > 0) {
      const newExpiry = Date.now() + this._ttl * 1000;
      await this._store.touch(sessionId, newExpiry);
      return { ...session, lastAccessedAt: Date.now(), expiresAt: newExpiry };
    }

    return session;
  }

  // -------------------------------------------------------------------------
  // update
  // -------------------------------------------------------------------------

  /**
   * Update session data (shallow-merged with existing data).
   *
   * @param sessionId - Session identifier.
   * @param data      - Data to merge into the session.
   * @returns         Updated session.
   */
  async update(sessionId: string, data: Record<string, unknown>): Promise<Session> {
    const session = await this._store.get(sessionId);
    if (!session) {
      throw new SessionNotFoundError(sessionId);
    }

    const updated: Session = {
      ...session,
      data: { ...session.data, ...data },
      lastAccessedAt: Date.now(),
      expiresAt:
        this._rolling && this._ttl > 0
          ? Date.now() + this._ttl * 1000
          : session.expiresAt,
    };

    await this._store.set(updated);
    return { ...updated, data: { ...updated.data } };
  }

  /**
   * Replace the session data entirely (not merged).
   */
  async replace(sessionId: string, data: Record<string, unknown>): Promise<Session> {
    const session = await this._store.get(sessionId);
    if (!session) {
      throw new SessionNotFoundError(sessionId);
    }

    const updated: Session = {
      ...session,
      data: { ...data },
      lastAccessedAt: Date.now(),
      expiresAt:
        this._rolling && this._ttl > 0
          ? Date.now() + this._ttl * 1000
          : session.expiresAt,
    };

    await this._store.set(updated);
    return { ...updated, data: { ...updated.data } };
  }

  // -------------------------------------------------------------------------
  // destroy
  // -------------------------------------------------------------------------

  /**
   * Destroy a specific session.
   */
  async destroy(sessionId: string): Promise<void> {
    await this._store.delete(sessionId);
  }

  /**
   * Destroy all sessions belonging to a user.
   */
  async destroyAll(userId: string): Promise<void> {
    await this._store.deleteByUserId(userId);
  }

  // -------------------------------------------------------------------------
  // touch
  // -------------------------------------------------------------------------

  /**
   * Extend a session's expiry without modifying its data.
   */
  async touch(sessionId: string): Promise<void> {
    if (this._ttl <= 0) return;
    const newExpiry = Date.now() + this._ttl * 1000;
    await this._store.touch(sessionId, newExpiry);
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  /** Check whether a session exists and is valid. */
  async exists(sessionId: string): Promise<boolean> {
    const session = await this._store.get(sessionId);
    return session !== null;
  }

  /** Get the TTL in seconds. */
  get ttl(): number {
    return this._ttl;
  }

  /** Get the underlying store. */
  get store(): SessionStore {
    return this._store;
  }

  /** Generate a secure session ID. */
  private _generateId(): string {
    return randomToken(32); // 256 bits of entropy
  }
}
