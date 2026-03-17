/**
 * @stardust/cache - lru.test.ts
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { LRUCache } from '../stores/lru.js';

describe('LRUCache', () => {
  describe('constructor', () => {
    it('creates a cache with the given maxSize', () => {
      const cache = new LRUCache<string, number>({ maxSize: 10 });
      expect(cache.capacity).toBe(10);
      expect(cache.size).toBe(0);
    });

    it('throws RangeError when maxSize < 1', () => {
      expect(() => new LRUCache({ maxSize: 0 })).toThrow(RangeError);
      expect(() => new LRUCache({ maxSize: -1 })).toThrow(RangeError);
    });

    it('accepts maxSize of 1', () => {
      const cache = new LRUCache<string, number>({ maxSize: 1 });
      expect(cache.capacity).toBe(1);
    });
  });

  describe('set and get', () => {
    let cache: LRUCache<string, number>;

    beforeEach(() => {
      cache = new LRUCache<string, number>({ maxSize: 5 });
    });

    it('stores and retrieves a value', () => {
      cache.set('a', 1);
      expect(cache.get('a')).toBe(1);
    });

    it('returns undefined for missing keys', () => {
      expect(cache.get('missing')).toBeUndefined();
    });

    it('updates an existing key value', () => {
      cache.set('a', 1);
      cache.set('a', 99);
      expect(cache.get('a')).toBe(99);
      expect(cache.size).toBe(1);
    });

    it('increments size on new entries', () => {
      cache.set('a', 1);
      cache.set('b', 2);
      expect(cache.size).toBe(2);
    });

    it('does not exceed maxSize', () => {
      for (let i = 0; i < 10; i++) {
        cache.set(`k${i}`, i);
      }
      expect(cache.size).toBe(5);
    });
  });

  describe('LRU eviction', () => {
    it('evicts the least-recently-used entry when full', () => {
      const cache = new LRUCache<string, number>({ maxSize: 3 });
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);
      // Access 'a' to make it recently used
      cache.get('a');
      // Now 'b' is LRU
      cache.set('d', 4);
      expect(cache.get('b')).toBeUndefined();
      expect(cache.get('a')).toBe(1);
      expect(cache.get('c')).toBe(3);
      expect(cache.get('d')).toBe(4);
    });

    it('calls onEvict callback when entry is evicted by capacity', () => {
      const evicted: Array<{ key: string; value: number }> = [];
      const cache = new LRUCache<string, number>({
        maxSize: 2,
        onEvict: (key, value) => evicted.push({ key, value }),
      });
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3); // evicts 'a'
      expect(evicted).toHaveLength(1);
      expect(evicted[0]).toEqual({ key: 'a', value: 1 });
    });

    it('updating an existing key moves it to MRU position', () => {
      const cache = new LRUCache<string, number>({ maxSize: 3 });
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);
      // Update 'a' — moves it to MRU, so 'b' becomes LRU
      cache.set('a', 10);
      cache.set('d', 4); // evicts 'b'
      expect(cache.get('b')).toBeUndefined();
      expect(cache.get('a')).toBe(10);
    });
  });

  describe('peek', () => {
    it('retrieves value without updating recency', () => {
      const cache = new LRUCache<string, number>({ maxSize: 2 });
      cache.set('a', 1);
      cache.set('b', 2);
      // Peek 'a' without promoting it
      cache.peek('a');
      // Set 'c' — 'a' should be evicted (LRU)
      cache.set('c', 3);
      expect(cache.get('a')).toBeUndefined();
      expect(cache.get('b')).toBe(2);
    });

    it('returns undefined for missing key', () => {
      const cache = new LRUCache<string, string>({ maxSize: 3 });
      expect(cache.peek('missing')).toBeUndefined();
    });

    it('returns value without changing size', () => {
      const cache = new LRUCache<string, number>({ maxSize: 5 });
      cache.set('x', 42);
      cache.peek('x');
      expect(cache.size).toBe(1);
    });
  });

  describe('has', () => {
    it('returns true for existing key', () => {
      const cache = new LRUCache<string, number>({ maxSize: 5 });
      cache.set('a', 1);
      expect(cache.has('a')).toBe(true);
    });

    it('returns false for missing key', () => {
      const cache = new LRUCache<string, number>({ maxSize: 5 });
      expect(cache.has('missing')).toBe(false);
    });
  });

  describe('delete', () => {
    it('removes an existing key and returns true', () => {
      const cache = new LRUCache<string, number>({ maxSize: 5 });
      cache.set('a', 1);
      expect(cache.delete('a')).toBe(true);
      expect(cache.get('a')).toBeUndefined();
      expect(cache.size).toBe(0);
    });

    it('returns false for non-existent key', () => {
      const cache = new LRUCache<string, number>({ maxSize: 5 });
      expect(cache.delete('missing')).toBe(false);
    });

    it('calls onEvict when deleting explicitly', () => {
      const evicted: string[] = [];
      const cache = new LRUCache<string, number>({
        maxSize: 5,
        onEvict: (key) => evicted.push(key),
      });
      cache.set('a', 1);
      cache.delete('a');
      expect(evicted).toContain('a');
    });
  });

  describe('clear', () => {
    it('removes all entries', () => {
      const cache = new LRUCache<string, number>({ maxSize: 5 });
      cache.set('a', 1);
      cache.set('b', 2);
      cache.clear();
      expect(cache.size).toBe(0);
      expect(cache.get('a')).toBeUndefined();
      expect(cache.get('b')).toBeUndefined();
    });

    it('calls onEvict for every entry when clearing', () => {
      const evicted: string[] = [];
      const cache = new LRUCache<string, number>({
        maxSize: 5,
        onEvict: (key) => evicted.push(key),
      });
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);
      cache.clear();
      expect(evicted.sort()).toEqual(['a', 'b', 'c']);
    });
  });

  describe('forEach', () => {
    it('iterates over all entries from MRU to LRU', () => {
      const cache = new LRUCache<string, number>({ maxSize: 3 });
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);
      const visited: Array<{ key: string; value: number }> = [];
      cache.forEach((value, key) => visited.push({ key, value }));
      expect(visited).toHaveLength(3);
      // MRU order: c, b, a
      expect(visited[0]).toEqual({ key: 'c', value: 3 });
      expect(visited[2]).toEqual({ key: 'a', value: 1 });
    });

    it('passes cache instance as third argument', () => {
      const cache = new LRUCache<string, number>({ maxSize: 3 });
      cache.set('a', 1);
      let receivedCache: LRUCache<string, number> | undefined;
      cache.forEach((_v, _k, c) => { receivedCache = c; });
      expect(receivedCache).toBe(cache);
    });
  });

  describe('keys, values, entries', () => {
    it('returns keys in MRU order', () => {
      const cache = new LRUCache<string, number>({ maxSize: 3 });
      cache.set('x', 1);
      cache.set('y', 2);
      cache.set('z', 3);
      expect(cache.keys()).toEqual(['z', 'y', 'x']);
    });

    it('returns values in MRU order', () => {
      const cache = new LRUCache<string, number>({ maxSize: 3 });
      cache.set('a', 10);
      cache.set('b', 20);
      expect(cache.values()).toEqual([20, 10]);
    });

    it('returns entries as [key, value] pairs', () => {
      const cache = new LRUCache<string, number>({ maxSize: 2 });
      cache.set('a', 1);
      cache.set('b', 2);
      expect(cache.entries()).toEqual([['b', 2], ['a', 1]]);
    });
  });

  describe('resize', () => {
    it('increases capacity without eviction', () => {
      const cache = new LRUCache<string, number>({ maxSize: 3 });
      cache.set('a', 1);
      cache.set('b', 2);
      cache.resize(10);
      expect(cache.capacity).toBe(10);
      expect(cache.size).toBe(2);
    });

    it('decreases capacity and evicts LRU entries', () => {
      const cache = new LRUCache<string, number>({ maxSize: 5 });
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);
      cache.set('d', 4);
      cache.set('e', 5);
      cache.resize(3);
      expect(cache.size).toBe(3);
      // LRU entries 'a' and 'b' should be evicted
      expect(cache.get('a')).toBeUndefined();
      expect(cache.get('b')).toBeUndefined();
      expect(cache.get('e')).toBe(5);
    });

    it('throws RangeError for maxSize < 1', () => {
      const cache = new LRUCache<string, number>({ maxSize: 5 });
      expect(() => cache.resize(0)).toThrow(RangeError);
    });
  });
});
