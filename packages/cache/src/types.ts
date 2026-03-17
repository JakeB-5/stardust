/**
 * @stardust/cache - Core Types
 *
 * Foundational type definitions for the cache package.
 */

// ---------------------------------------------------------------------------
// Cache Events
// ---------------------------------------------------------------------------

export type CacheEventType = 'hit' | 'miss' | 'set' | 'delete' | 'expire' | 'evict' | 'clear';

export interface CacheEvent<T = unknown> {
  type: CacheEventType;
  key: string;
  value?: T;
  ttl?: number;
  namespace?: string;
  timestamp: number;
}

export type CacheEventListener<T = unknown> = (event: CacheEvent<T>) => void;

// ---------------------------------------------------------------------------
// TTL / Expiry
// ---------------------------------------------------------------------------

/** TTL in seconds. 0 or undefined means no expiry. */
export type TTL = number | undefined;

// ---------------------------------------------------------------------------
// Cache Entry
// ---------------------------------------------------------------------------

export interface CacheEntry<T = unknown> {
  /** The stored value */
  value: T;
  /** Absolute expiry timestamp in milliseconds (Date.now()). 0 = no expiry. */
  expiresAt: number;
  /** Time the entry was created (ms) */
  createdAt: number;
  /** Time the entry was last accessed (ms) */
  accessedAt: number;
  /** Number of times this entry was accessed */
  hitCount: number;
  /** Optional tags for group invalidation */
  tags?: string[];
  /** Size hint in bytes (if available) */
  size?: number;
}

// ---------------------------------------------------------------------------
// Store Options
// ---------------------------------------------------------------------------

export interface CacheStoreOptions {
  /** Default TTL for entries in seconds. 0 = no expiry. */
  defaultTtl?: number;
  /** Maximum number of entries before eviction */
  maxEntries?: number;
  /** Namespace prefix applied to all keys */
  namespace?: string;
}

export interface MemoryStoreOptions extends CacheStoreOptions {
  /** Interval in ms for running the periodic TTL cleanup sweep. Default: 60_000 */
  cleanupInterval?: number;
  /** Whether to clone values on get/set. Default: true */
  cloneValues?: boolean;
}

export interface FilesystemStoreOptions extends CacheStoreOptions {
  /** Directory where cache files are stored */
  directory: string;
  /** File extension for cache files. Default: '.cache' */
  extension?: string;
  /** Interval in ms for running expired-file cleanup. Default: 300_000 */
  cleanupInterval?: number;
  /** Number of subdirectory shards (hex prefix length). Default: 2 */
  shardDepth?: number;
}

export interface RedisStoreOptions extends CacheStoreOptions {
  /** Key separator for namespace. Default: ':' */
  separator?: string;
  /** Whether to use Redis pub/sub for invalidation events */
  pubsub?: boolean;
}

export interface MultiTierOptions {
  /** Write strategy: 'write-through' (sync all tiers) or 'write-behind' (async lower tiers) */
  writeStrategy?: 'write-through' | 'write-behind';
  /** Whether to promote a cache hit to higher tiers automatically */
  promoteOnHit?: boolean;
  /** Per-tier TTL multipliers (index corresponds to store tier) */
  tierTtlMultipliers?: number[];
}

// ---------------------------------------------------------------------------
// Manager Options
// ---------------------------------------------------------------------------

export interface CacheManagerOptions {
  /** Default TTL in seconds for all operations */
  defaultTtl?: number;
  /** Namespace prefix for all keys */
  namespace?: string;
  /** Key separator when building namespaced keys. Default: ':' */
  separator?: string;
  /** Whether to emit events. Default: true */
  emitEvents?: boolean;
}

// ---------------------------------------------------------------------------
// Statistics
// ---------------------------------------------------------------------------

export interface CacheStats {
  hits: number;
  misses: number;
  sets: number;
  deletes: number;
  evictions: number;
  size: number;
  /** Estimated memory usage in bytes */
  memoryUsage?: number;
}

// ---------------------------------------------------------------------------
// Bulk Types
// ---------------------------------------------------------------------------

export type CacheEntryInput<T = unknown> = {
  key: string;
  value: T;
  ttl?: number;
  tags?: string[];
};

export type BulkGetResult<T = unknown> = Map<string, T | undefined>;
export type BulkSetResult = Map<string, boolean>;

// ---------------------------------------------------------------------------
// Decorator / Helper Types
// ---------------------------------------------------------------------------

export interface CacheableOptions {
  /** Cache key (or key builder function) */
  key?: string | ((...args: unknown[]) => string);
  /** TTL in seconds */
  ttl?: number;
  /** Tags for group invalidation */
  tags?: string[];
  /** Condition to cache (return false to skip caching) */
  condition?: (...args: unknown[]) => boolean;
}

export interface TaggedCacheEntry<T = unknown> extends CacheEntry<T> {
  tags: string[];
}
