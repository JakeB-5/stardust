/**
 * @stardust/cache - memory-store.test.ts
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { MemoryStore } from '../stores/memory.js';

describe('MemoryStore', () => {
  let store: MemoryStore;

  beforeEach(() => {
    store = new MemoryStore({ cleanupInterval: 0 });
  });

  afterEach(async () => {
    await store.close();
  });

  describe('set and get', () => {
    it('stores and retrieves a string value', async () => {
      await store.set('key1', 'hello');
      const entry = await store.get<string>('key1');
      expect(entry).toBeDefined();
      expect(entry!.value).toBe('hello');
    });

    it('returns undefined for missing keys', async () => {
      const result = await store.get('nonexistent');
      expect(result).toBeUndefined();
    });

    it('stores objects', async () => {
      await store.set('obj', { name: 'Alice', age: 30 });
      const entry = await store.get<{ name: string; age: number }>('obj');
      expect(entry!.value).toEqual({ name: 'Alice', age: 30 });
    });

    it('clones values on set when cloneValues=true (default)', async () => {
      const original = { count: 1 };
      await store.set('ref', original);
      original.count = 99;
      const entry = await store.get<{ count: number }>('ref');
      expect(entry!.value.count).toBe(1); // cloned, not mutated
    });

    it('stores entry metadata (createdAt, accessedAt, hitCount)', async () => {
      await store.set('meta', 'value');
      const entry = await store.get<string>('meta');
      expect(entry!.createdAt).toBeGreaterThan(0);
      expect(entry!.accessedAt).toBeGreaterThan(0);
      expect(entry!.hitCount).toBeGreaterThanOrEqual(0);
    });
  });

  describe('TTL expiration', () => {
    it('returns entry before TTL expires', async () => {
      await store.set('ttl-key', 'alive', 10); // 10 seconds
      const entry = await store.get<string>('ttl-key');
      expect(entry).toBeDefined();
      expect(entry!.value).toBe('alive');
    });

    it('returns undefined after TTL expires', async () => {
      await store.set('expired', 'gone', 0.001); // 1ms TTL
      await new Promise((resolve) => setTimeout(resolve, 20));
      const entry = await store.get('expired');
      expect(entry).toBeUndefined();
    });

    it('no expiry when TTL is 0', async () => {
      await store.set('no-ttl', 'persistent', 0);
      const entry = await store.get<string>('no-ttl');
      expect(entry).toBeDefined();
      expect(entry!.expiresAt).toBe(0);
    });

    it('has() returns false for expired entry', async () => {
      await store.set('check-ttl', 'val', 0.001);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(await store.has('check-ttl')).toBe(false);
    });
  });

  describe('has', () => {
    it('returns true for existing key', async () => {
      await store.set('exists', 42);
      expect(await store.has('exists')).toBe(true);
    });

    it('returns false for missing key', async () => {
      expect(await store.has('missing')).toBe(false);
    });
  });

  describe('delete', () => {
    it('deletes an existing key and returns true', async () => {
      await store.set('del', 'value');
      expect(await store.delete('del')).toBe(true);
      expect(await store.get('del')).toBeUndefined();
    });

    it('returns false when deleting non-existent key', async () => {
      expect(await store.delete('ghost')).toBe(false);
    });
  });

  describe('clear', () => {
    it('removes all entries', async () => {
      await store.set('a', 1);
      await store.set('b', 2);
      await store.set('c', 3);
      await store.clear();
      expect(await store.get('a')).toBeUndefined();
      expect(await store.get('b')).toBeUndefined();
      expect(await store.size()).toBe(0);
    });
  });

  describe('keys', () => {
    it('returns all keys', async () => {
      await store.set('x', 1);
      await store.set('y', 2);
      await store.set('z', 3);
      const keys = await store.keys();
      expect(keys.sort()).toEqual(['x', 'y', 'z']);
    });

    it('filters keys by glob pattern with *', async () => {
      await store.set('user:1', 'a');
      await store.set('user:2', 'b');
      await store.set('post:1', 'c');
      const userKeys = await store.keys('user:*');
      expect(userKeys.sort()).toEqual(['user:1', 'user:2']);
    });

    it('filters keys by glob pattern with ?', async () => {
      await store.set('a1', 1);
      await store.set('a2', 2);
      await store.set('b1', 3);
      const keys = await store.keys('a?');
      expect(keys.sort()).toEqual(['a1', 'a2']);
    });

    it('excludes expired keys from results', async () => {
      await store.set('live', 'ok', 10);
      await store.set('dead', 'gone', 0.001);
      await new Promise((resolve) => setTimeout(resolve, 20));
      const keys = await store.keys();
      expect(keys).toContain('live');
      expect(keys).not.toContain('dead');
    });
  });

  describe('size', () => {
    it('returns 0 for empty store', async () => {
      expect(await store.size()).toBe(0);
    });

    it('returns count of live entries', async () => {
      await store.set('a', 1);
      await store.set('b', 2);
      expect(await store.size()).toBe(2);
    });
  });

  describe('increment and decrement', () => {
    it('increments from 0 when key does not exist', async () => {
      const result = await store.increment('counter');
      expect(result).toBe(1);
    });

    it('increments existing numeric value', async () => {
      await store.set('counter', 5);
      const result = await store.increment('counter', 3);
      expect(result).toBe(8);
    });

    it('decrements from 0 when key does not exist', async () => {
      const result = await store.decrement('neg');
      expect(result).toBe(-1);
    });

    it('decrements existing numeric value', async () => {
      await store.set('score', 10);
      const result = await store.decrement('score', 4);
      expect(result).toBe(6);
    });

    it('supports custom amount', async () => {
      const result = await store.increment('big', 100);
      expect(result).toBe(100);
    });
  });

  describe('stats', () => {
    it('returns stats with hits and misses', async () => {
      await store.set('k', 'v');
      await store.get('k');   // hit
      await store.get('x');   // miss

      const stats = await store.stats();
      expect(stats.hits).toBeGreaterThanOrEqual(1);
      expect(stats.misses).toBeGreaterThanOrEqual(1);
      expect(stats.sets).toBeGreaterThanOrEqual(1);
      expect(typeof stats.size).toBe('number');
    });

    it('tracks delete count', async () => {
      await store.set('a', 1);
      await store.delete('a');
      const stats = await store.stats();
      expect(stats.deletes).toBeGreaterThanOrEqual(1);
    });
  });

  describe('maxEntries eviction', () => {
    it('evicts LRU entry when maxEntries is reached', async () => {
      const bounded = new MemoryStore({ maxEntries: 3, cleanupInterval: 0 });
      await bounded.set('a', 1);
      await bounded.set('b', 2);
      await bounded.set('c', 3);
      // Access 'a' to promote it
      await bounded.get('a');
      await bounded.set('d', 4); // should evict 'b' (LRU)
      expect(await bounded.get('b')).toBeUndefined();
      await bounded.close();
    });
  });
});
