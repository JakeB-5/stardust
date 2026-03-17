/**
 * @stardust/cache - multi-tier.test.ts
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { MultiTierStore } from '../stores/multi-tier.js';
import { MemoryStore } from '../stores/memory.js';

function makeStores() {
  const l1 = new MemoryStore({ cleanupInterval: 0 });
  const l2 = new MemoryStore({ cleanupInterval: 0 });
  return { l1, l2 };
}

describe('MultiTierStore', () => {
  describe('constructor', () => {
    it('throws when no tiers provided', () => {
      expect(() => new MultiTierStore([])).toThrow('at least one tier');
    });

    it('creates with a single tier', () => {
      const { l1 } = makeStores();
      const store = new MultiTierStore([l1]);
      expect(store.tierCount).toBe(1);
    });
  });

  describe('write-through (default)', () => {
    let l1: MemoryStore;
    let l2: MemoryStore;
    let store: MultiTierStore;

    beforeEach(() => {
      ({ l1, l2 } = makeStores());
      store = new MultiTierStore([l1, l2], { writeStrategy: 'write-through' });
    });

    afterEach(async () => {
      await store.close();
    });

    it('writes to all tiers on set', async () => {
      await store.set('k', 'v');
      const e1 = await l1.get('k');
      const e2 = await l2.get('k');
      expect(e1!.value).toBe('v');
      expect(e2!.value).toBe('v');
    });

    it('reads from L1 first', async () => {
      await l1.set('k', 'from-l1');
      await l2.set('k', 'from-l2');
      const entry = await store.get('k');
      expect(entry!.value).toBe('from-l1');
    });

    it('falls through to L2 on L1 miss', async () => {
      await l2.set('k', 'from-l2');
      const entry = await store.get('k');
      expect(entry!.value).toBe('from-l2');
    });

    it('returns undefined when all tiers miss', async () => {
      const entry = await store.get('missing');
      expect(entry).toBeUndefined();
    });
  });

  describe('read-through (tier promotion)', () => {
    it('promotes L2 hit to L1 when promoteOnHit=true (default)', async () => {
      const { l1, l2 } = makeStores();
      const store = new MultiTierStore([l1, l2], { promoteOnHit: true });

      await l2.set('promoted', 'value');
      // L1 does not have it yet
      expect(await l1.get('promoted')).toBeUndefined();

      await store.get('promoted');

      // Give async promotion time to run
      await new Promise((r) => setTimeout(r, 10));

      const l1Entry = await l1.get('promoted');
      expect(l1Entry).toBeDefined();
      expect(l1Entry!.value).toBe('value');

      await store.close();
    });

    it('does not promote when promoteOnHit=false', async () => {
      const { l1, l2 } = makeStores();
      const store = new MultiTierStore([l1, l2], { promoteOnHit: false });

      await l2.set('no-promote', 'value');
      await store.get('no-promote');
      await new Promise((r) => setTimeout(r, 10));

      expect(await l1.get('no-promote')).toBeUndefined();
      await store.close();
    });
  });

  describe('has, delete, clear, keys', () => {
    let l1: MemoryStore;
    let l2: MemoryStore;
    let store: MultiTierStore;

    beforeEach(() => {
      ({ l1, l2 } = makeStores());
      store = new MultiTierStore([l1, l2]);
    });

    afterEach(async () => {
      await store.close();
    });

    it('has() returns true if any tier has the key', async () => {
      await l2.set('k', 'v');
      expect(await store.has('k')).toBe(true);
    });

    it('has() returns false if no tier has the key', async () => {
      expect(await store.has('missing')).toBe(false);
    });

    it('delete removes key from all tiers', async () => {
      await store.set('del', 'v');
      await store.delete('del');
      expect(await l1.get('del')).toBeUndefined();
      expect(await l2.get('del')).toBeUndefined();
    });

    it('clear removes all entries from all tiers', async () => {
      await store.set('a', 1);
      await store.set('b', 2);
      await store.clear();
      expect(await store.get('a')).toBeUndefined();
      expect(await store.get('b')).toBeUndefined();
    });

    it('keys aggregates from all tiers without duplicates', async () => {
      await l1.set('x', 1);
      await l2.set('y', 2);
      await l2.set('x', 1); // duplicate
      const keys = await store.keys();
      expect(new Set(keys).size).toBe(keys.length); // no duplicates
      expect(keys).toContain('x');
      expect(keys).toContain('y');
    });
  });

  describe('increment and decrement', () => {
    it('increments via L1 and propagates to L2', async () => {
      const { l1, l2 } = makeStores();
      const store = new MultiTierStore([l1, l2], { writeStrategy: 'write-through' });

      const result = await store.increment('ctr', 5);
      expect(result).toBe(5);

      const l2Entry = await l2.get<number>('ctr');
      expect(l2Entry!.value).toBe(5);

      await store.close();
    });
  });

  describe('tierTtlMultipliers', () => {
    it('applies TTL multipliers per tier', async () => {
      const { l1, l2 } = makeStores();
      // L1 gets 0.5x TTL, L2 gets 2x TTL
      const store = new MultiTierStore([l1, l2], {
        writeStrategy: 'write-through',
        tierTtlMultipliers: [0.5, 2],
      });

      await store.set('k', 'v', 100);

      const e1 = await l1.get<string>('k');
      const e2 = await l2.get<string>('k');

      // L1 expiry should be around now + 50s, L2 around now + 200s
      expect(e1!.expiresAt).toBeGreaterThan(0);
      expect(e2!.expiresAt).toBeGreaterThan(e1!.expiresAt);

      await store.close();
    });
  });

  describe('getTier', () => {
    it('returns the tier at the given index', () => {
      const { l1, l2 } = makeStores();
      const store = new MultiTierStore([l1, l2]);
      expect(store.getTier(0)).toBe(l1);
      expect(store.getTier(1)).toBe(l2);
      expect(store.getTier(99)).toBeUndefined();
    });
  });
});
