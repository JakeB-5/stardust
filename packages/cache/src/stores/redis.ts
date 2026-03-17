/**
 * @stardust/cache - RedisStore & MockRedisStore
 *
 * Defines the RedisClientInterface that any Redis-compatible client must satisfy,
 * then provides a full MockRedisStore that simulates Redis behaviour in-process.
 * The MockRedisStore supports GET, SET, DEL, EXISTS, EXPIRE, TTL, KEYS,
 * MGET, MSET, INCR, DECR and pub/sub invalidation events.
 */

import { EventEmitter } from 'node:events';
import type { CacheEntry, CacheStats, RedisStoreOptions, TTL } from '../types.js';
import { buildExpiry, globToRegex, isEntryAlive } from './store.js';

// ---------------------------------------------------------------------------
// Redis client interface (wire-compatible subset)
// ---------------------------------------------------------------------------

export interface RedisClientInterface {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, options?: { ex?: number; px?: number }): Promise<'OK' | null>;
  del(...keys: string[]): Promise<number>;
  exists(...keys: string[]): Promise<number>;
  expire(key: string, seconds: number): Promise<number>;
  ttl(key: string): Promise<number>;
  keys(pattern: string): Promise<string[]>;
  mget(...keys: string[]): Promise<(string | null)[]>;
  mset(entries: Record<string, string>): Promise<'OK'>;
  incr(key: string): Promise<number>;
  incrby(key: string, increment: number): Promise<number>;
  decr(key: string): Promise<number>;
  decrby(key: string, decrement: number): Promise<number>;
  publish(channel: string, message: string): Promise<number>;
  subscribe(channel: string, listener: (message: string) => void): Promise<void>;
  unsubscribe(channel: string): Promise<void>;
  quit(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Internal mock entry
// ---------------------------------------------------------------------------

interface MockEntry {
  value: string;
  /** Absolute expiry in ms; 0 = no expiry */
  expiresAt: number;
}

function mockAlive(e: MockEntry): boolean {
  return e.expiresAt === 0 || Date.now() < e.expiresAt;
}

// ---------------------------------------------------------------------------
// MockRedisClient — implements RedisClientInterface in-process
// ---------------------------------------------------------------------------

export class MockRedisClient extends EventEmitter implements RedisClientInterface {
  private readonly store = new Map<string, MockEntry>();
  private readonly subscribers = new Map<string, Set<(msg: string) => void>>();
  private closed = false;

  // --- String operations ---

  async get(key: string): Promise<string | null> {
    this.assertOpen();
    const entry = this.store.get(key);
    if (!entry || !mockAlive(entry)) {
      if (entry) this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(
    key: string,
    value: string,
    options?: { ex?: number; px?: number },
  ): Promise<'OK' | null> {
    this.assertOpen();
    let expiresAt = 0;
    if (options?.ex && options.ex > 0) {
      expiresAt = Date.now() + options.ex * 1000;
    } else if (options?.px && options.px > 0) {
      expiresAt = Date.now() + options.px;
    }
    this.store.set(key, { value, expiresAt });
    return 'OK';
  }

  async del(...keys: string[]): Promise<number> {
    this.assertOpen();
    let count = 0;
    for (const key of keys) {
      if (this.store.delete(key)) count++;
    }
    return count;
  }

  async exists(...keys: string[]): Promise<number> {
    this.assertOpen();
    let count = 0;
    for (const key of keys) {
      const entry = this.store.get(key);
      if (entry && mockAlive(entry)) count++;
      else if (entry) this.store.delete(key);
    }
    return count;
  }

  async expire(key: string, seconds: number): Promise<number> {
    this.assertOpen();
    const entry = this.store.get(key);
    if (!entry || !mockAlive(entry)) return 0;
    entry.expiresAt = Date.now() + seconds * 1000;
    return 1;
  }

  async ttl(key: string): Promise<number> {
    this.assertOpen();
    const entry = this.store.get(key);
    if (!entry) return -2; // key does not exist
    if (!mockAlive(entry)) {
      this.store.delete(key);
      return -2;
    }
    if (entry.expiresAt === 0) return -1; // no expiry
    return Math.ceil((entry.expiresAt - Date.now()) / 1000);
  }

  async keys(pattern: string): Promise<string[]> {
    this.assertOpen();
    const regex = globToRegex(pattern);
    const result: string[] = [];
    for (const [key, entry] of this.store) {
      if (mockAlive(entry) && regex.test(key)) result.push(key);
      else if (!mockAlive(entry)) this.store.delete(key);
    }
    return result;
  }

  async mget(...keys: string[]): Promise<(string | null)[]> {
    this.assertOpen();
    return Promise.all(keys.map((k) => this.get(k)));
  }

  async mset(entries: Record<string, string>): Promise<'OK'> {
    this.assertOpen();
    for (const [key, value] of Object.entries(entries)) {
      this.store.set(key, { value, expiresAt: 0 });
    }
    return 'OK';
  }

  async incr(key: string): Promise<number> {
    return this.incrby(key, 1);
  }

  async incrby(key: string, increment: number): Promise<number> {
    this.assertOpen();
    const raw = await this.get(key);
    const current = raw !== null ? parseInt(raw, 10) : 0;
    if (isNaN(current)) throw new Error('ERR value is not an integer or out of range');
    const next = current + increment;
    await this.set(key, String(next));
    // Preserve expiry if key already existed
    if (raw !== null) {
      const entry = this.store.get(key)!;
      const prev = this.store.get(key);
      if (prev) entry.expiresAt = prev.expiresAt;
    }
    return next;
  }

  async decr(key: string): Promise<number> {
    return this.incrby(key, -1);
  }

  async decrby(key: string, decrement: number): Promise<number> {
    return this.incrby(key, -decrement);
  }

  // --- Pub/sub ---

  async publish(channel: string, message: string): Promise<number> {
    this.assertOpen();
    const listeners = this.subscribers.get(channel);
    if (!listeners) return 0;
    let count = 0;
    for (const fn of listeners) {
      fn(message);
      count++;
    }
    return count;
  }

  async subscribe(channel: string, listener: (message: string) => void): Promise<void> {
    this.assertOpen();
    let set = this.subscribers.get(channel);
    if (!set) {
      set = new Set();
      this.subscribers.set(channel, set);
    }
    set.add(listener);
  }

  async unsubscribe(channel: string): Promise<void> {
    this.subscribers.delete(channel);
  }

  async quit(): Promise<void> {
    this.closed = true;
    this.store.clear();
    this.subscribers.clear();
  }

  // --- Helpers ---

  private assertOpen(): void {
    if (this.closed) throw new Error('MockRedisClient: connection is closed');
  }

  /** Return current store size (for testing) */
  get storeSize(): number {
    return this.store.size;
  }

  /** Flush all keys (for testing) */
  flush(): void {
    this.store.clear();
  }
}

// ---------------------------------------------------------------------------
// RedisStore — CacheStore-compatible wrapper around a RedisClientInterface
// ---------------------------------------------------------------------------

const DEFAULT_SEPARATOR = ':';

export class RedisStore {
  private readonly client: RedisClientInterface;
  private readonly separator: string;
  private readonly defaultTtl: number;
  private readonly pubsub: boolean;
  private readonly invalidationChannel = 'cache:invalidation';

  // Statistics (local approximation)
  private statHits = 0;
  private statMisses = 0;
  private statSets = 0;
  private statDeletes = 0;

  constructor(client: RedisClientInterface, options: RedisStoreOptions = {}) {
    this.client = client;
    this.separator = options.separator ?? DEFAULT_SEPARATOR;
    this.defaultTtl = options.defaultTtl ?? 0;
    this.pubsub = options.pubsub ?? false;
  }

  // ---------------------------------------------------------------------------
  // CacheStore implementation
  // ---------------------------------------------------------------------------

  async get<T>(key: string): Promise<CacheEntry<T> | undefined> {
    const raw = await this.client.get(key);
    if (raw === null) {
      this.statMisses++;
      return undefined;
    }

    let entry: CacheEntry<T>;
    try {
      entry = JSON.parse(raw) as CacheEntry<T>;
    } catch {
      this.statMisses++;
      return undefined;
    }

    if (!isEntryAlive(entry)) {
      await this.client.del(key);
      this.statMisses++;
      return undefined;
    }

    entry.accessedAt = Date.now();
    entry.hitCount++;
    this.statHits++;

    // Fire-and-forget update of access metadata
    void this.client.set(key, JSON.stringify(entry));

    return entry;
  }

  async set<T>(key: string, value: T, ttl?: TTL, tags?: string[]): Promise<void> {
    const effectiveTtl = ttl !== undefined ? ttl : this.defaultTtl;
    const now = Date.now();
    const entry: CacheEntry<T> = {
      value,
      expiresAt: buildExpiry(effectiveTtl),
      createdAt: now,
      accessedAt: now,
      hitCount: 0,
      tags,
    };

    const serialized = JSON.stringify(entry);
    const opts = effectiveTtl > 0 ? { ex: effectiveTtl } : undefined;
    await this.client.set(key, serialized, opts);
    this.statSets++;

    if (this.pubsub) {
      void this.client.publish(this.invalidationChannel, JSON.stringify({ op: 'set', key }));
    }
  }

  async has(key: string): Promise<boolean> {
    const count = await this.client.exists(key);
    return count > 0;
  }

  async delete(key: string): Promise<boolean> {
    const count = await this.client.del(key);
    const deleted = count > 0;
    if (deleted) {
      this.statDeletes++;
      if (this.pubsub) {
        void this.client.publish(
          this.invalidationChannel,
          JSON.stringify({ op: 'delete', key }),
        );
      }
    }
    return deleted;
  }

  async clear(): Promise<void> {
    const allKeys = await this.client.keys('*');
    if (allKeys.length > 0) {
      await this.client.del(...allKeys);
    }
  }

  async keys(pattern?: string): Promise<string[]> {
    return this.client.keys(pattern ?? '*');
  }

  async size(): Promise<number> {
    const ks = await this.client.keys('*');
    return ks.length;
  }

  async increment(key: string, amount = 1, ttl?: TTL): Promise<number> {
    const effectiveTtl = ttl !== undefined ? ttl : this.defaultTtl;
    const next = await this.client.incrby(key, amount);
    if (effectiveTtl > 0) {
      await this.client.expire(key, effectiveTtl);
    }
    return next;
  }

  async decrement(key: string, amount = 1, ttl?: TTL): Promise<number> {
    return this.increment(key, -amount, ttl);
  }

  async stats(): Promise<CacheStats> {
    const size = await this.size();
    return {
      hits: this.statHits,
      misses: this.statMisses,
      sets: this.statSets,
      deletes: this.statDeletes,
      evictions: 0,
      size,
    };
  }

  async close(): Promise<void> {
    await this.client.quit();
  }

  // ---------------------------------------------------------------------------
  // Pub/sub subscription helpers
  // ---------------------------------------------------------------------------

  /**
   * Subscribe to cache invalidation events published by other RedisStore instances.
   */
  async subscribeInvalidation(handler: (op: string, key: string) => void): Promise<void> {
    await this.client.subscribe(this.invalidationChannel, (message) => {
      try {
        const payload = JSON.parse(message) as { op: string; key: string };
        handler(payload.op, payload.key);
      } catch {
        /* ignore malformed messages */
      }
    });
  }

  async unsubscribeInvalidation(): Promise<void> {
    await this.client.unsubscribe(this.invalidationChannel);
  }
}
