/**
 * @stardust/ratelimit - In-Memory Store
 *
 * Thread-safe (single-process) in-memory store for rate limit data.
 * Automatically evicts expired entries to prevent memory leaks.
 */

import type { RateLimitStore, StoreEntry } from '../types.js';

interface MemoryRecord {
  entry: StoreEntry;
  expiresAt: number;
}

export class MemoryStore implements RateLimitStore {
  private readonly store = new Map<string, MemoryRecord>();
  private cleanupInterval: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly cleanupIntervalMs = 60_000) {
    this.startCleanup();
  }

  async get(key: string): Promise<StoreEntry | undefined> {
    const record = this.store.get(key);
    if (!record) return undefined;

    if (Date.now() > record.expiresAt) {
      this.store.delete(key);
      return undefined;
    }

    return record.entry;
  }

  async set(key: string, entry: StoreEntry, ttlMs = 3_600_000): Promise<void> {
    this.store.set(key, {
      entry,
      expiresAt: Date.now() + ttlMs,
    });
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  async clear(): Promise<void> {
    this.store.clear();
  }

  /** Number of entries currently in the store (including possibly expired) */
  get size(): number {
    return this.store.size;
  }

  /** Stop the cleanup interval (useful for testing) */
  destroy(): void {
    if (this.cleanupInterval !== null) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
  }

  private startCleanup(): void {
    this.cleanupInterval = setInterval(() => {
      this.evictExpired();
    }, this.cleanupIntervalMs);

    // Allow the process to exit even if the interval is active
    if (typeof this.cleanupInterval === 'object' && this.cleanupInterval !== null) {
      const interval = this.cleanupInterval as NodeJS.Timeout;
      if (typeof interval.unref === 'function') {
        interval.unref();
      }
    }
  }

  private evictExpired(): void {
    const now = Date.now();
    for (const [key, record] of this.store) {
      if (now > record.expiresAt) {
        this.store.delete(key);
      }
    }
  }
}
