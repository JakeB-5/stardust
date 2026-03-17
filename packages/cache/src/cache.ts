/**
 * @stardust/cache - CacheManager
 *
 * The primary public API for the cache package. Wraps any CacheStore
 * with namespace support, serialization, event emission, and convenience
 * methods (getOrSet, wrap, bulk operations, increment/decrement, etc.).
 */

import { EventEmitter } from 'node:events';
import type { CacheStore } from './stores/store.js';
import type {
  BulkGetResult,
  CacheEvent,
  CacheEventListener,
  CacheEventType,
  CacheManagerOptions,
  CacheStats,
  TTL,
} from './types.js';

// ---------------------------------------------------------------------------
// CacheManager
// ---------------------------------------------------------------------------

export class CacheManager extends EventEmitter {
  private readonly store: CacheStore;
  private readonly namespace: string;
  private readonly separator: string;
  private readonly defaultTtl: TTL;
  private readonly emitEvents: boolean;

  constructor(store: CacheStore, options: CacheManagerOptions = {}) {
    super();
    this.store = store;
    this.namespace = options.namespace ?? '';
    this.separator = options.separator ?? ':';
    this.defaultTtl = options.defaultTtl;
    this.emitEvents = options.emitEvents !== false; // default true
  }

  // ---------------------------------------------------------------------------
  // Key helpers
  // ---------------------------------------------------------------------------

  /**
   * Apply namespace prefix to a key.
   */
  private ns(key: string): string {
    return this.namespace ? `${this.namespace}${this.separator}${key}` : key;
  }

  /**
   * Strip namespace prefix from a key (for returning to callers).
   */
  private stripNs(key: string): string {
    if (!this.namespace) return key;
    const prefix = `${this.namespace}${this.separator}`;
    return key.startsWith(prefix) ? key.slice(prefix.length) : key;
  }

  // ---------------------------------------------------------------------------
  // Core operations
  // ---------------------------------------------------------------------------

  /**
   * Get a cached value.
   * Returns the deserialized value, or undefined on miss/expiry.
   */
  async get<T>(key: string): Promise<T | undefined> {
    const nsKey = this.ns(key);
    const entry = await this.store.get<T>(nsKey);

    if (entry === undefined) {
      this.emit<T>('miss', key);
      return undefined;
    }

    this.emit<T>('hit', key, entry.value);
    return entry.value;
  }

  /**
   * Store a value. TTL is in seconds; omit/0 for no expiry.
   */
  async set<T>(key: string, value: T, ttl?: TTL, tags?: string[]): Promise<void> {
    const effectiveTtl = ttl !== undefined ? ttl : this.defaultTtl;
    await this.store.set(this.ns(key), value, effectiveTtl, tags);
    this.emit<T>('set', key, value, effectiveTtl);
  }

  /**
   * Check whether a key exists and has not expired.
   */
  async has(key: string): Promise<boolean> {
    return this.store.has(this.ns(key));
  }

  /**
   * Delete a single entry.
   * Returns true if the key existed.
   */
  async delete(key: string): Promise<boolean> {
    const result = await this.store.delete(this.ns(key));
    if (result) this.emit('delete', key);
    return result;
  }

  /**
   * Flush all entries (respects namespace: only clears keys in this namespace).
   */
  async clear(): Promise<void> {
    if (this.namespace) {
      // Only delete keys that belong to this namespace
      const ks = await this.store.keys(`${this.namespace}${this.separator}*`);
      await Promise.all(ks.map((k) => this.store.delete(k)));
    } else {
      await this.store.clear();
    }
    this.emit('clear', '');
  }

  // ---------------------------------------------------------------------------
  // getOrSet / wrap
  // ---------------------------------------------------------------------------

  /**
   * Return the cached value for `key`, or call `factory()` to compute it,
   * cache the result, and return it.
   */
  async getOrSet<T>(key: string, factory: () => Promise<T> | T, ttl?: TTL): Promise<T> {
    const existing = await this.get<T>(key);
    if (existing !== undefined) return existing;

    const value = await factory();
    await this.set(key, value, ttl);
    return value;
  }

  /**
   * Memoize a function so that repeated calls with the same `key` return
   * the cached result rather than re-executing `fn`.
   */
  async wrap<T>(key: string, fn: () => Promise<T> | T, ttl?: TTL): Promise<T> {
    return this.getOrSet(key, fn, ttl);
  }

  // ---------------------------------------------------------------------------
  // Bulk operations
  // ---------------------------------------------------------------------------

  /**
   * Retrieve multiple keys in one call.
   * Returns a Map of key → value (undefined for misses).
   */
  async getMany<T>(keys: string[]): Promise<BulkGetResult<T>> {
    const result = new Map<string, T | undefined>();
    await Promise.all(
      keys.map(async (key) => {
        result.set(key, await this.get<T>(key));
      }),
    );
    return result;
  }

  /**
   * Set multiple entries at once.
   * Each entry can carry its own TTL; falls back to the global default.
   */
  async setMany(
    entries: { key: string; value: unknown; ttl?: TTL; tags?: string[] }[],
    ttl?: TTL,
  ): Promise<void> {
    await Promise.all(
      entries.map((e) => this.set(e.key, e.value, e.ttl ?? ttl, e.tags)),
    );
  }

  /**
   * Delete multiple keys in one call.
   * Returns the number of keys that actually existed.
   */
  async deleteMany(keys: string[]): Promise<number> {
    const results = await Promise.all(keys.map((k) => this.delete(k)));
    return results.filter(Boolean).length;
  }

  // ---------------------------------------------------------------------------
  // Increment / Decrement
  // ---------------------------------------------------------------------------

  /**
   * Atomically increment a numeric value.
   * Creates the entry with value `amount` if it does not exist.
   * Returns the new value.
   */
  async increment(key: string, amount = 1, ttl?: TTL): Promise<number> {
    return this.store.increment(this.ns(key), amount, ttl ?? this.defaultTtl);
  }

  /**
   * Atomically decrement a numeric value.
   * Creates the entry with value `-amount` if it does not exist.
   * Returns the new value.
   */
  async decrement(key: string, amount = 1, ttl?: TTL): Promise<number> {
    return this.store.decrement(this.ns(key), amount, ttl ?? this.defaultTtl);
  }

  // ---------------------------------------------------------------------------
  // Key enumeration
  // ---------------------------------------------------------------------------

  /**
   * List keys (stripped of namespace prefix).
   * Optional glob pattern is matched against the un-namespaced key.
   */
  async keys(pattern?: string): Promise<string[]> {
    // Build a namespaced pattern for the store
    const nsPattern = this.namespace
      ? `${this.namespace}${this.separator}${pattern ?? '*'}`
      : pattern;

    const raw = await this.store.keys(nsPattern);
    return raw.map((k) => this.stripNs(k));
  }

  /**
   * Return the number of live entries in this namespace.
   */
  async size(): Promise<number> {
    if (this.namespace) {
      const ks = await this.keys();
      return ks.length;
    }
    return this.store.size();
  }

  // ---------------------------------------------------------------------------
  // Stats
  // ---------------------------------------------------------------------------

  async stats(): Promise<CacheStats> {
    return this.store.stats();
  }

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  async close(): Promise<void> {
    await this.store.close();
  }

  // ---------------------------------------------------------------------------
  // Namespaced child managers
  // ---------------------------------------------------------------------------

  /**
   * Create a child CacheManager that shares the same store but operates
   * under a sub-namespace: `<parentNs>:<childNs>`.
   */
  child(childNamespace: string, options: Omit<CacheManagerOptions, 'namespace'> = {}): CacheManager {
    const combinedNs = this.namespace
      ? `${this.namespace}${this.separator}${childNamespace}`
      : childNamespace;

    return new CacheManager(this.store, {
      namespace: combinedNs,
      separator: this.separator,
      defaultTtl: options.defaultTtl ?? this.defaultTtl,
      emitEvents: options.emitEvents ?? this.emitEvents,
    });
  }

  // ---------------------------------------------------------------------------
  // Event helpers (typed overloads)
  // ---------------------------------------------------------------------------

  on<T>(event: CacheEventType, listener: CacheEventListener<T>): this {
    return super.on(event, listener);
  }

  off<T>(event: CacheEventType, listener: CacheEventListener<T>): this {
    return super.off(event, listener);
  }

  once<T>(event: CacheEventType, listener: CacheEventListener<T>): this {
    return super.once(event, listener);
  }

  private emit<T>(type: CacheEventType, key: string, value?: T, ttl?: TTL): boolean {
    if (!this.emitEvents) return false;
    const event: CacheEvent<T> = {
      type,
      key,
      value,
      ttl,
      namespace: this.namespace || undefined,
      timestamp: Date.now(),
    };
    return super.emit(type, event);
  }
}

// ---------------------------------------------------------------------------
// Factory helpers
// ---------------------------------------------------------------------------

/**
 * Create a CacheManager backed by a MemoryStore with sensible defaults.
 */
export function createMemoryCache(options?: CacheManagerOptions): CacheManager {
  // Imported lazily to avoid circular dep at module level
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { MemoryStore } = require('./stores/memory.js') as typeof import('./stores/memory.js');
  return new CacheManager(new MemoryStore(), options);
}
