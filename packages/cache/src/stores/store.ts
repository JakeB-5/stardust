/**
 * @stardust/cache - CacheStore Interface
 *
 * Defines the contract that all cache store implementations must satisfy.
 */

import type { CacheEntry, CacheStats, TTL } from '../types.js';

// ---------------------------------------------------------------------------
// CacheStore Interface
// ---------------------------------------------------------------------------

/**
 * The core interface every cache store must implement.
 * All key arguments are raw (namespace handled by CacheManager or MultiTierStore).
 */
export interface CacheStore {
  /**
   * Retrieve an entry by key.
   * Returns undefined if not found or expired.
   */
  get<T>(key: string): Promise<CacheEntry<T> | undefined>;

  /**
   * Store an entry. TTL is in seconds; 0/undefined means no expiry.
   */
  set<T>(key: string, value: T, ttl?: TTL, tags?: string[]): Promise<void>;

  /**
   * Returns true if the key exists and has not expired.
   */
  has(key: string): Promise<boolean>;

  /**
   * Delete an entry by key.
   * Returns true if the key existed, false otherwise.
   */
  delete(key: string): Promise<boolean>;

  /**
   * Remove all entries from the store.
   */
  clear(): Promise<void>;

  /**
   * List all (non-expired) keys. Optional glob-style pattern filter.
   * Supports * (any characters) and ? (single character) wildcards.
   */
  keys(pattern?: string): Promise<string[]>;

  /**
   * Return the number of non-expired entries currently stored.
   */
  size(): Promise<number>;

  /**
   * Atomically increment a numeric value. Creates entry with value 0 + amount if missing.
   * Returns the new value.
   */
  increment(key: string, amount?: number, ttl?: TTL): Promise<number>;

  /**
   * Atomically decrement a numeric value. Creates entry with value 0 - amount if missing.
   * Returns the new value.
   */
  decrement(key: string, amount?: number, ttl?: TTL): Promise<number>;

  /**
   * Return store statistics.
   */
  stats(): Promise<CacheStats>;

  /**
   * Gracefully shut down (stop timers, flush buffers, close connections).
   */
  close(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Helper: check if an entry is still alive
// ---------------------------------------------------------------------------

/**
 * Returns true if the entry is valid (not expired).
 */
export function isEntryAlive(entry: CacheEntry): boolean {
  if (entry.expiresAt === 0) return true; // no expiry
  return Date.now() < entry.expiresAt;
}

/**
 * Build an expiry timestamp from a TTL in seconds.
 * Returns 0 when ttl is falsy (no expiry).
 */
export function buildExpiry(ttl: TTL): number {
  if (!ttl || ttl <= 0) return 0;
  return Date.now() + ttl * 1000;
}

/**
 * Remaining TTL in seconds for an entry.
 * Returns Infinity if no expiry, or 0 if already expired.
 */
export function remainingTtl(entry: CacheEntry): number {
  if (entry.expiresAt === 0) return Infinity;
  const remaining = (entry.expiresAt - Date.now()) / 1000;
  return remaining > 0 ? remaining : 0;
}

/**
 * Convert a glob-style pattern (*, ?) to a RegExp.
 */
export function globToRegex(pattern: string): RegExp {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&') // escape regex special chars
    .replace(/\*/g, '.*')                   // * → .*
    .replace(/\?/g, '.');                   // ? → .
  return new RegExp(`^${escaped}$`);
}
