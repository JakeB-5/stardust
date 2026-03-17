/**
 * @stardust/cache - cache-manager.test.ts
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CacheManager } from '../cache.js';
import { MemoryStore } from '../stores/memory.js';
import type { CacheEvent } from '../types.js';

function makeManager(options: Parameters<typeof CacheManager>[1] = {}) {
  const store = new MemoryStore({ cleanupInterval: 0 });
  const manager = new CacheManager(store, options);
  return { store, manager };
}

describe('CacheManager', () => {
  let store: MemoryStore;
  let manager: CacheManager;

  beforeEach(() => {
    ({ store, manager } = makeManager());
  });

  afterEach(async () => {
    await manager.close();
  });

  describe('get and set', () => {
    it('sets and gets a value', async () => {
      await manager.set('key', 'value');
      expect(await manager.get('key')).toBe('value');
    });

    it('returns undefined for missing key', async () => {
      expect(await manager.get('missing')).toBeUndefined();
    });

    it('sets a value with TTL', async () => {
      await manager.set('ttl-key', 'data', 10);
      expect(await manager.get('ttl-key')).toBe('data');
    });

    it('stores objects', async () => {
      const obj = { a: 1, b: [1, 2, 3] };
      await manager.set('obj', obj);
      expect(await manager.get('obj')).toEqual(obj);
    });
  });

  describe('has', () => {
    it('returns true for existing key', async () => {
      await manager.set('x', 1);
      expect(await manager.has('x')).toBe(true);
    });

    it('returns false for missing key', async () => {
      expect(await manager.has('missing')).toBe(false);
    });
  });

  describe('delete', () => {
    it('deletes existing key and returns true', async () => {
      await manager.set('del', 'v');
      expect(await manager.delete('del')).toBe(true);
      expect(await manager.get('del')).toBeUndefined();
    });

    it('returns false for non-existent key', async () => {
      expect(await manager.delete('ghost')).toBe(false);
    });
  });

  describe('getOrSet', () => {
    it('returns cached value without calling factory', async () => {
      await manager.set('cached', 'existing');
      const factory = vi.fn(async () => 'new-value');
      const result = await manager.getOrSet('cached', factory);
      expect(result).toBe('existing');
      expect(factory).not.toHaveBeenCalled();
    });

    it('calls factory on cache miss and stores result', async () => {
      const factory = vi.fn(async () => 'computed');
      const result = await manager.getOrSet('fresh', factory);
      expect(result).toBe('computed');
      expect(factory).toHaveBeenCalledOnce();
      // Should be cached now
      expect(await manager.get('fresh')).toBe('computed');
    });

    it('supports synchronous factory', async () => {
      const result = await manager.getOrSet('sync', () => 42);
      expect(result).toBe(42);
    });

    it('uses defaultTtl when no TTL provided', async () => {
      const { manager: mgr } = makeManager({ defaultTtl: 60 });
      await mgr.getOrSet('def', () => 'val');
      expect(await mgr.get('def')).toBe('val');
      await mgr.close();
    });
  });

  describe('wrap', () => {
    it('is an alias for getOrSet', async () => {
      const result = await manager.wrap('wrap-key', async () => 'wrapped');
      expect(result).toBe('wrapped');
      expect(await manager.get('wrap-key')).toBe('wrapped');
    });
  });

  describe('namespace', () => {
    it('prefixes keys with namespace', async () => {
      const { manager: nsMgr, store: nsStore } = makeManager({ namespace: 'ns' });
      await nsMgr.set('key', 'value');

      // The underlying store should have 'ns:key'
      const entry = await nsStore.get('ns:key');
      expect(entry).toBeDefined();
      expect(entry!.value).toBe('value');
      await nsMgr.close();
    });

    it('strips namespace prefix from returned keys', async () => {
      const { manager: nsMgr } = makeManager({ namespace: 'app' });
      await nsMgr.set('user:1', 'Alice');
      await nsMgr.set('user:2', 'Bob');
      const keys = await nsMgr.keys();
      expect(keys.sort()).toEqual(['user:1', 'user:2']);
      await nsMgr.close();
    });

    it('clear only removes keys in this namespace', async () => {
      const sharedStore = new MemoryStore({ cleanupInterval: 0 });
      const mgr1 = new CacheManager(sharedStore, { namespace: 'ns1' });
      const mgr2 = new CacheManager(sharedStore, { namespace: 'ns2' });

      await mgr1.set('a', 1);
      await mgr2.set('b', 2);
      await mgr1.clear();

      expect(await mgr1.get('a')).toBeUndefined();
      expect(await mgr2.get('b')).toBe(2);

      await mgr1.close();
      await mgr2.close();
    });

    it('child manager creates sub-namespace', async () => {
      const { manager: parent, store: parentStore } = makeManager({ namespace: 'parent' });
      const child = parent.child('child');

      await child.set('item', 'data');
      const entry = await parentStore.get('parent:child:item');
      expect(entry).toBeDefined();
      expect(entry!.value).toBe('data');
      await parent.close();
    });
  });

  describe('events', () => {
    it('emits hit event on cache hit', async () => {
      await manager.set('ev', 'val');
      const events: CacheEvent[] = [];
      manager.on('hit', (e) => events.push(e));
      await manager.get('ev');
      expect(events).toHaveLength(1);
      expect(events[0]!.type).toBe('hit');
      expect(events[0]!.key).toBe('ev');
    });

    it('emits miss event on cache miss', async () => {
      const events: CacheEvent[] = [];
      manager.on('miss', (e) => events.push(e));
      await manager.get('missing');
      expect(events).toHaveLength(1);
      expect(events[0]!.type).toBe('miss');
    });

    it('emits set event on cache set', async () => {
      const events: CacheEvent[] = [];
      manager.on('set', (e) => events.push(e));
      await manager.set('s', 'v');
      expect(events).toHaveLength(1);
      expect(events[0]!.type).toBe('set');
      expect(events[0]!.key).toBe('s');
    });

    it('emits delete event on cache delete', async () => {
      await manager.set('d', 'v');
      const events: CacheEvent[] = [];
      manager.on('delete', (e) => events.push(e));
      await manager.delete('d');
      expect(events).toHaveLength(1);
      expect(events[0]!.type).toBe('delete');
    });

    it('does not emit events when emitEvents=false', async () => {
      const { manager: quietMgr } = makeManager({ emitEvents: false });
      const hitFn = vi.fn();
      quietMgr.on('hit', hitFn);
      await quietMgr.set('k', 'v');
      await quietMgr.get('k');
      expect(hitFn).not.toHaveBeenCalled();
      await quietMgr.close();
    });
  });

  describe('bulk operations', () => {
    it('getMany returns a Map with all requested keys', async () => {
      await manager.set('a', 1);
      await manager.set('b', 2);
      const result = await manager.getMany<number>(['a', 'b', 'c']);
      expect(result.get('a')).toBe(1);
      expect(result.get('b')).toBe(2);
      expect(result.get('c')).toBeUndefined();
    });

    it('setMany stores multiple entries', async () => {
      await manager.setMany([
        { key: 'x', value: 10 },
        { key: 'y', value: 20 },
      ]);
      expect(await manager.get('x')).toBe(10);
      expect(await manager.get('y')).toBe(20);
    });

    it('deleteMany removes multiple keys', async () => {
      await manager.set('p', 1);
      await manager.set('q', 2);
      await manager.set('r', 3);
      const count = await manager.deleteMany(['p', 'q', 'missing']);
      expect(count).toBe(2);
      expect(await manager.get('p')).toBeUndefined();
      expect(await manager.get('r')).toBe(3);
    });
  });

  describe('increment and decrement', () => {
    it('increments from zero', async () => {
      expect(await manager.increment('ctr')).toBe(1);
      expect(await manager.increment('ctr')).toBe(2);
    });

    it('decrements from existing value', async () => {
      await manager.set('n', 10);
      expect(await manager.decrement('n', 3)).toBe(7);
    });
  });

  describe('size and stats', () => {
    it('size returns number of live entries', async () => {
      await manager.set('a', 1);
      await manager.set('b', 2);
      expect(await manager.size()).toBe(2);
    });

    it('stats returns cache stats', async () => {
      await manager.set('k', 'v');
      await manager.get('k');
      const stats = await manager.stats();
      expect(typeof stats.hits).toBe('number');
      expect(typeof stats.misses).toBe('number');
    });
  });
});
