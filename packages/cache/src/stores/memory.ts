/**
 * @stardust/cache - MemoryStore
 *
 * In-process cache store backed by an LRUCache.
 * Supports TTL with lazy expiration + periodic sweep, LRU eviction,
 * value cloning, and statistics.
 */

import type { CacheEntry, CacheStats, MemoryStoreOptions, TTL } from '../types.js';
import { buildExpiry, globToRegex, isEntryAlive } from './store.js';
import { LRUCache } from './lru.js';

const DEFAULT_MAX_ENTRIES = 10_000;
const DEFAULT_CLEANUP_INTERVAL_MS = 60_000;

export class MemoryStore {
  private readonly lru: LRUCache<string, CacheEntry<unknown>>;
  private readonly cloneValues: boolean;
  private readonly defaultTtl: number;
  private readonly cleanupTimer: ReturnType<typeof setInterval> | null;

  // Statistics
  private statHits = 0;
  private statMisses = 0;
  private statSets = 0;
  private statDeletes = 0;
  private statEvictions = 0;

  constructor(options: MemoryStoreOptions = {}) {
    const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
    const cleanupInterval = options.cleanupInterval ?? DEFAULT_CLEANUP_INTERVAL_MS;
    this.cloneValues = options.cloneValues !== false; // default true
    this.defaultTtl = options.defaultTtl ?? 0;

    this.lru = new LRUCache<string, CacheEntry<unknown>>({
      maxSize: maxEntries,
      onEvict: (_key, _entry) => {
        this.statEvictions++;
      },
    });

    // Periodic expired-entry sweep
    if (cleanupInterval > 0) {
      this.cleanupTimer = setInterval(() => this.sweep(), cleanupInterval);
      // Allow the process to exit even if this timer is active
      if (typeof this.cleanupTimer === 'object' && this.cleanupTimer !== null) {
        (this.cleanupTimer as NodeJS.Timeout).unref?.();
      }
    } else {
      this.cleanupTimer = null;
    }
  }

  // ---------------------------------------------------------------------------
  // CacheStore implementation
  // ---------------------------------------------------------------------------

  async get<T>(key: string): Promise<CacheEntry<T> | undefined> {
    const entry = this.lru.peek(key) as CacheEntry<T> | undefined;
    if (!entry) {
      this.statMisses++;
      return undefined;
    }

    // Lazy expiration
    if (!isEntryAlive(entry)) {
      this.lru.delete(key);
      this.statMisses++;
      return undefined;
    }

    // Update recency in LRU
    this.lru.get(key);

    // Update access metadata
    entry.accessedAt = Date.now();
    entry.hitCount++;
    this.statHits++;

    if (this.cloneValues) {
      return {
        ...entry,
        value: deepClone(entry.value) as T,
      };
    }
    return entry as CacheEntry<T>;
  }

  async set<T>(key: string, value: T, ttl?: TTL, tags?: string[]): Promise<void> {
    const effectiveTtl = ttl !== undefined ? ttl : this.defaultTtl;
    const now = Date.now();
    const entry: CacheEntry<T> = {
      value: this.cloneValues ? (deepClone(value) as T) : value,
      expiresAt: buildExpiry(effectiveTtl),
      createdAt: now,
      accessedAt: now,
      hitCount: 0,
      tags,
    };
    this.lru.set(key, entry as CacheEntry<unknown>);
    this.statSets++;
  }

  async has(key: string): Promise<boolean> {
    const entry = this.lru.peek(key);
    if (!entry) return false;
    if (!isEntryAlive(entry)) {
      this.lru.delete(key);
      return false;
    }
    return true;
  }

  async delete(key: string): Promise<boolean> {
    const existed = this.lru.delete(key);
    if (existed) this.statDeletes++;
    return existed;
  }

  async clear(): Promise<void> {
    this.lru.clear();
  }

  async keys(pattern?: string): Promise<string[]> {
    const regex = pattern ? globToRegex(pattern) : null;
    const result: string[] = [];
    const expired: string[] = [];

    for (const [key, entry] of this.lru.entries()) {
      if (!isEntryAlive(entry)) {
        expired.push(key);
        continue;
      }
      if (!regex || regex.test(key)) {
        result.push(key);
      }
    }

    // Lazy cleanup of expired keys found during scan
    for (const k of expired) this.lru.delete(k);

    return result;
  }

  async size(): Promise<number> {
    // Sweep expired first for an accurate count
    this.sweep();
    return this.lru.size;
  }

  async increment(key: string, amount = 1, ttl?: TTL): Promise<number> {
    const entry = this.lru.peek(key);
    let current = 0;
    if (entry && isEntryAlive(entry)) {
      current = typeof entry.value === 'number' ? entry.value : 0;
    }
    const next = current + amount;
    await this.set(key, next, ttl);
    return next;
  }

  async decrement(key: string, amount = 1, ttl?: TTL): Promise<number> {
    return this.increment(key, -amount, ttl);
  }

  async stats(): Promise<CacheStats> {
    return {
      hits: this.statHits,
      misses: this.statMisses,
      sets: this.statSets,
      deletes: this.statDeletes,
      evictions: this.statEvictions,
      size: this.lru.size,
      memoryUsage: estimateMemoryUsage(this.lru),
    };
  }

  async close(): Promise<void> {
    if (this.cleanupTimer !== null) {
      clearInterval(this.cleanupTimer);
    }
  }

  // ---------------------------------------------------------------------------
  // Internal helpers
  // ---------------------------------------------------------------------------

  /**
   * Remove all expired entries from the LRU.
   * Called periodically and before size().
   */
  private sweep(): void {
    const expired: string[] = [];
    for (const [key, entry] of this.lru.entries()) {
      if (!isEntryAlive(entry)) expired.push(key);
    }
    for (const k of expired) this.lru.delete(k);
  }
}

// ---------------------------------------------------------------------------
// Deep clone helper (handles Date, Buffer, Map, Set, primitives, plain objects)
// ---------------------------------------------------------------------------

function deepClone<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Date) return new Date(value.getTime()) as unknown as T;
  if (Buffer.isBuffer(value)) return Buffer.from(value) as unknown as T;
  if (value instanceof Map) {
    const m = new Map();
    for (const [k, v] of value) m.set(deepClone(k), deepClone(v));
    return m as unknown as T;
  }
  if (value instanceof Set) {
    const s = new Set();
    for (const v of value) s.add(deepClone(v));
    return s as unknown as T;
  }
  if (Array.isArray(value)) {
    return (value as unknown[]).map(deepClone) as unknown as T;
  }
  // Plain object
  const obj: Record<string, unknown> = {};
  for (const key of Object.keys(value as object)) {
    obj[key] = deepClone((value as Record<string, unknown>)[key]);
  }
  return obj as T;
}

// ---------------------------------------------------------------------------
// Rough memory-usage estimator
// ---------------------------------------------------------------------------

function estimateMemoryUsage(lru: LRUCache<string, CacheEntry<unknown>>): number {
  let bytes = 0;
  for (const [key, entry] of lru.entries()) {
    bytes += key.length * 2; // UTF-16
    bytes += 80; // entry metadata overhead
    bytes += estimateValueSize(entry.value);
  }
  return bytes;
}

function estimateValueSize(value: unknown): number {
  if (value === null || value === undefined) return 8;
  if (typeof value === 'boolean') return 4;
  if (typeof value === 'number') return 8;
  if (typeof value === 'string') return value.length * 2;
  if (value instanceof Date) return 8;
  if (Buffer.isBuffer(value)) return (value as Buffer).length;
  if (value instanceof Map) {
    let s = 0;
    for (const [k, v] of value as Map<unknown, unknown>) {
      s += estimateValueSize(k) + estimateValueSize(v);
    }
    return s;
  }
  if (value instanceof Set) {
    let s = 0;
    for (const v of value as Set<unknown>) s += estimateValueSize(v);
    return s;
  }
  if (Array.isArray(value)) {
    return (value as unknown[]).reduce<number>((sum, v) => sum + estimateValueSize(v), 0);
  }
  // Plain object
  let s = 0;
  for (const k of Object.keys(value as object)) {
    s += k.length * 2 + estimateValueSize((value as Record<string, unknown>)[k]);
  }
  return s;
}
