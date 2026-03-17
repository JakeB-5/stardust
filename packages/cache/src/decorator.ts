/**
 * @stardust/cache - Caching Decorators & Helpers
 *
 * Provides:
 *   - cacheable()   — wrap a function so its results are cached
 *   - cacheEvict()  — evict keys matching a pattern from a store
 *   - cacheKey()    — build a composite cache key from parts
 *   - TaggedCache   — tag-based cache invalidation on top of any store
 */

import type { CacheStore } from './stores/store.js';
import type { CacheableOptions, TTL } from './types.js';

// ---------------------------------------------------------------------------
// cacheKey — build a composite key
// ---------------------------------------------------------------------------

/**
 * Join parts into a single cache key, separating by `:`.
 * Numbers, booleans, and strings are serialised directly.
 * Objects / arrays are JSON-stringified.
 *
 * @example
 *   cacheKey('user', userId, 'profile')  // → 'user:42:profile'
 */
export function cacheKey(...parts: unknown[]): string {
  return parts
    .map((p) => {
      if (p === null || p === undefined) return 'null';
      if (typeof p === 'string' || typeof p === 'number' || typeof p === 'boolean') {
        return String(p);
      }
      return JSON.stringify(p);
    })
    .join(':');
}

// ---------------------------------------------------------------------------
// cacheable — memoize a function with a store
// ---------------------------------------------------------------------------

type AnyFn = (...args: unknown[]) => unknown;

/**
 * Wrap `fn` so that its return value is cached.
 *
 * @param store   The backing CacheStore to read/write
 * @param fn      The (possibly async) function to memoize
 * @param options Key builder, TTL, condition
 *
 * @example
 *   const getUser = cacheable(store, fetchUser, {
 *     key: (id) => `user:${id}`,
 *     ttl: 300,
 *   });
 *   const user = await getUser(42);
 */
export function cacheable<TFn extends AnyFn>(
  store: CacheStore,
  fn: TFn,
  options: CacheableOptions = {},
): (...args: Parameters<TFn>) => Promise<Awaited<ReturnType<TFn>>> {
  const { key: keyOption, ttl, condition, tags } = options;

  return async (...args: Parameters<TFn>): Promise<Awaited<ReturnType<TFn>>> => {
    // Build the cache key
    let resolvedKey: string;
    if (typeof keyOption === 'function') {
      resolvedKey = keyOption(...(args as unknown[]));
    } else if (typeof keyOption === 'string') {
      resolvedKey = keyOption;
    } else {
      // Default: hash the serialised arguments
      resolvedKey = cacheKey('fn', fn.name || 'anonymous', ...args);
    }

    // Check the condition
    if (condition && !condition(...(args as unknown[]))) {
      return fn(...args) as Awaited<ReturnType<TFn>>;
    }

    // Read from cache
    const entry = await store.get<Awaited<ReturnType<TFn>>>(resolvedKey);
    if (entry !== undefined) {
      return entry.value;
    }

    // Compute
    const result = (await fn(...args)) as Awaited<ReturnType<TFn>>;

    // Store
    await store.set(resolvedKey, result, ttl, tags);

    return result;
  };
}

// ---------------------------------------------------------------------------
// cacheEvict — delete keys matching a glob pattern
// ---------------------------------------------------------------------------

/**
 * Delete all keys from `store` that match the given glob pattern.
 * Returns the number of keys that were deleted.
 *
 * @example
 *   await cacheEvict(store, 'user:*');        // evict all user keys
 *   await cacheEvict(store, 'user:42:*');     // evict keys for user 42
 */
export async function cacheEvict(store: CacheStore, pattern: string): Promise<number> {
  const matchingKeys = await store.keys(pattern);
  if (matchingKeys.length === 0) return 0;

  await Promise.all(matchingKeys.map((k) => store.delete(k)));
  return matchingKeys.length;
}

// ---------------------------------------------------------------------------
// TaggedCache — group-based invalidation
// ---------------------------------------------------------------------------

/**
 * A thin wrapper around a CacheStore that maintains an index of tags → keys,
 * enabling bulk invalidation of all entries associated with a tag.
 *
 * The tag index itself is stored in the same backing store under the key
 * `__tags__:<tagName>` as a JSON array of strings.
 */
export class TaggedCache {
  private readonly store: CacheStore;
  private readonly tagPrefix: string;

  constructor(store: CacheStore, tagPrefix = '__tags__') {
    this.store = store;
    this.tagPrefix = tagPrefix;
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /** Store a value with associated tags. */
  async set<T>(key: string, value: T, ttl?: TTL, tags: string[] = []): Promise<void> {
    await this.store.set(key, value, ttl, tags);

    // Register the key under each tag index
    await Promise.all(tags.map((tag) => this.registerKeyForTag(tag, key)));
  }

  /** Retrieve a value. Returns undefined on miss or expiry. */
  async get<T>(key: string): Promise<T | undefined> {
    const entry = await this.store.get<T>(key);
    return entry?.value;
  }

  /** Check existence. */
  async has(key: string): Promise<boolean> {
    return this.store.has(key);
  }

  /** Delete a single key and remove it from any tag indexes. */
  async delete(key: string): Promise<boolean> {
    const result = await this.store.delete(key);
    // Remove key from all tag indexes
    const tagKeys = await this.store.keys(`${this.tagPrefix}:*`);
    await Promise.all(
      tagKeys.map(async (tagKey) => {
        const tagEntry = await this.store.get<string[]>(tagKey);
        if (!tagEntry) return;
        const filtered = tagEntry.value.filter((k) => k !== key);
        if (filtered.length !== tagEntry.value.length) {
          await this.store.set(tagKey, filtered);
        }
      }),
    );
    return result;
  }

  /**
   * Invalidate ALL keys associated with a tag.
   * Returns the number of keys evicted.
   */
  async invalidateTag(tag: string): Promise<number> {
    const tagKey = this.buildTagKey(tag);
    const tagEntry = await this.store.get<string[]>(tagKey);
    if (!tagEntry) return 0;

    const keys = tagEntry.value;
    await Promise.all(keys.map((k) => this.store.delete(k)));
    await this.store.delete(tagKey); // clear the index
    return keys.length;
  }

  /**
   * Invalidate ALL keys associated with any of the given tags.
   * Returns the total number of unique keys evicted.
   */
  async invalidateTags(tags: string[]): Promise<number> {
    const allKeys = new Set<string>();

    await Promise.all(
      tags.map(async (tag) => {
        const tagKey = this.buildTagKey(tag);
        const tagEntry = await this.store.get<string[]>(tagKey);
        if (tagEntry) {
          for (const k of tagEntry.value) allKeys.add(k);
          await this.store.delete(tagKey);
        }
      }),
    );

    await Promise.all([...allKeys].map((k) => this.store.delete(k)));
    return allKeys.size;
  }

  /** Return all keys registered under a tag. */
  async keysForTag(tag: string): Promise<string[]> {
    const tagEntry = await this.store.get<string[]>(this.buildTagKey(tag));
    return tagEntry?.value ?? [];
  }

  /** Clear everything in the backing store. */
  async clear(): Promise<void> {
    return this.store.clear();
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private buildTagKey(tag: string): string {
    return `${this.tagPrefix}:${tag}`;
  }

  private async registerKeyForTag(tag: string, key: string): Promise<void> {
    const tagKey = this.buildTagKey(tag);
    const existing = await this.store.get<string[]>(tagKey);
    const current = existing?.value ?? [];
    if (!current.includes(key)) {
      current.push(key);
      // Tag index never expires
      await this.store.set(tagKey, current);
    }
  }
}
