/**
 * @stardust/cache - filesystem-store.test.ts
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { FilesystemStore } from '../stores/filesystem.js';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

async function makeTempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'stardust-cache-test-'));
}

describe('FilesystemStore', () => {
  let dir: string;
  let store: FilesystemStore;

  beforeEach(async () => {
    dir = await makeTempDir();
    store = new FilesystemStore({ directory: dir, cleanupInterval: 0 });
  });

  afterEach(async () => {
    await store.close();
    await rm(dir, { recursive: true, force: true });
  });

  describe('set and get', () => {
    it('stores and retrieves a string value', async () => {
      await store.set('key1', 'hello world');
      const entry = await store.get<string>('key1');
      expect(entry).toBeDefined();
      expect(entry!.value).toBe('hello world');
    });

    it('stores and retrieves a number', async () => {
      await store.set('num', 42);
      const entry = await store.get<number>('num');
      expect(entry!.value).toBe(42);
    });

    it('stores and retrieves an object', async () => {
      const obj = { id: 1, name: 'Alice', tags: ['admin', 'user'] };
      await store.set('obj', obj);
      const entry = await store.get<typeof obj>('obj');
      expect(entry!.value).toEqual(obj);
    });

    it('returns undefined for missing keys', async () => {
      const result = await store.get('nonexistent');
      expect(result).toBeUndefined();
    });

    it('persists entry metadata', async () => {
      await store.set('meta', 'value');
      const entry = await store.get<string>('meta');
      expect(entry!.createdAt).toBeGreaterThan(0);
      expect(entry!.hitCount).toBeGreaterThanOrEqual(0);
    });

    it('serializes and deserializes Date values', async () => {
      const date = new Date('2024-01-15T10:00:00.000Z');
      await store.set('date', date);
      const entry = await store.get<Date>('date');
      expect(entry!.value).toBeInstanceOf(Date);
      expect(entry!.value.toISOString()).toBe(date.toISOString());
    });
  });

  describe('TTL expiration', () => {
    it('returns entry before TTL expires', async () => {
      await store.set('live', 'alive', 60);
      const entry = await store.get<string>('live');
      expect(entry).toBeDefined();
    });

    it('returns undefined after TTL expires', async () => {
      await store.set('expired', 'gone', 0.001); // 1ms TTL
      await new Promise((r) => setTimeout(r, 30));
      const entry = await store.get('expired');
      expect(entry).toBeUndefined();
    });

    it('no expiry when TTL is 0', async () => {
      await store.set('no-ttl', 'persists', 0);
      const entry = await store.get<string>('no-ttl');
      expect(entry!.expiresAt).toBe(0);
    });
  });

  describe('has', () => {
    it('returns true for existing key', async () => {
      await store.set('exists', 1);
      expect(await store.has('exists')).toBe(true);
    });

    it('returns false for missing key', async () => {
      expect(await store.has('missing')).toBe(false);
    });

    it('returns false for expired key', async () => {
      await store.set('exp', 'v', 0.001);
      await new Promise((r) => setTimeout(r, 30));
      expect(await store.has('exp')).toBe(false);
    });
  });

  describe('delete', () => {
    it('removes existing key and returns true', async () => {
      await store.set('del', 'value');
      expect(await store.delete('del')).toBe(true);
      expect(await store.get('del')).toBeUndefined();
    });

    it('returns false for non-existent key', async () => {
      expect(await store.delete('ghost')).toBe(false);
    });
  });

  describe('clear', () => {
    it('removes all cache files', async () => {
      await store.set('a', 1);
      await store.set('b', 2);
      await store.set('c', 3);
      await store.clear();
      expect(await store.get('a')).toBeUndefined();
      expect(await store.get('b')).toBeUndefined();
      expect(await store.get('c')).toBeUndefined();
    });
  });

  describe('keys', () => {
    it('returns all live keys', async () => {
      await store.set('x', 1);
      await store.set('y', 2);
      const keys = await store.keys();
      expect(keys.sort()).toEqual(['x', 'y']);
    });

    it('filters keys by glob pattern', async () => {
      await store.set('user:1', 'a');
      await store.set('user:2', 'b');
      await store.set('post:1', 'c');
      const userKeys = await store.keys('user:*');
      expect(userKeys.sort()).toEqual(['user:1', 'user:2']);
    });

    it('excludes expired keys', async () => {
      await store.set('live', 'ok', 60);
      await store.set('dead', 'gone', 0.001);
      await new Promise((r) => setTimeout(r, 30));
      const keys = await store.keys();
      expect(keys).toContain('live');
      expect(keys).not.toContain('dead');
    });
  });

  describe('stats', () => {
    it('returns stats after operations', async () => {
      await store.set('k', 'v');
      await store.get('k'); // hit
      await store.get('missing'); // miss

      const stats = await store.stats();
      expect(stats.hits).toBeGreaterThanOrEqual(1);
      expect(stats.misses).toBeGreaterThanOrEqual(1);
      expect(stats.sets).toBeGreaterThanOrEqual(1);
      expect(typeof stats.memoryUsage).toBe('number');
    });
  });

  describe('increment and decrement', () => {
    it('increments from zero', async () => {
      const result = await store.increment('ctr');
      expect(result).toBe(1);
    });

    it('increments existing value', async () => {
      await store.set('n', 5);
      expect(await store.increment('n', 3)).toBe(8);
    });

    it('decrements existing value', async () => {
      await store.set('n', 10);
      expect(await store.decrement('n', 4)).toBe(6);
    });
  });
});
