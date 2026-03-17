/**
 * @stardust/cache - MultiTierStore
 *
 * Chains multiple CacheStore instances in priority order (L1 → L2 → … → Ln).
 *
 * Read-through: check each tier in order; on a hit in tier N, optionally
 *   promote the entry into all higher tiers (L1 … LN-1).
 *
 * Write-through: write to all tiers synchronously.
 * Write-behind:  write to L1 synchronously; write to lower tiers asynchronously.
 *
 * Per-tier TTL multipliers allow short L1 TTLs and longer L2/L3 TTLs.
 */

import type { CacheEntry, CacheStats, MultiTierOptions, TTL } from '../types.js';
import type { CacheStore } from './store.js';
import { remainingTtl } from './store.js';

export class MultiTierStore implements CacheStore {
  private readonly tiers: CacheStore[];
  private readonly writeStrategy: 'write-through' | 'write-behind';
  private readonly promoteOnHit: boolean;
  private readonly tierTtlMultipliers: number[];

  constructor(tiers: CacheStore[], options: MultiTierOptions = {}) {
    if (tiers.length === 0) throw new Error('MultiTierStore requires at least one tier');
    this.tiers = tiers;
    this.writeStrategy = options.writeStrategy ?? 'write-through';
    this.promoteOnHit = options.promoteOnHit !== false; // default true
    this.tierTtlMultipliers = options.tierTtlMultipliers ?? tiers.map(() => 1);
  }

  // ---------------------------------------------------------------------------
  // CacheStore implementation
  // ---------------------------------------------------------------------------

  async get<T>(key: string): Promise<CacheEntry<T> | undefined> {
    for (let i = 0; i < this.tiers.length; i++) {
      const entry = await this.tiers[i].get<T>(key);
      if (entry !== undefined) {
        // Promote to all higher-priority tiers (0 … i-1) with remaining TTL
        if (this.promoteOnHit && i > 0) {
          const remainingSec = remainingTtl(entry);
          const ttlForPromotion = remainingSec === Infinity ? undefined : remainingSec;
          for (let j = 0; j < i; j++) {
            const ttl = this.applyMultiplier(ttlForPromotion, j);
            void this.tiers[j]
              .set(key, entry.value, ttl, entry.tags)
              .catch(() => undefined);
          }
        }
        return entry;
      }
    }
    return undefined;
  }

  async set<T>(key: string, value: T, ttl?: TTL, tags?: string[]): Promise<void> {
    if (this.writeStrategy === 'write-through') {
      await Promise.all(
        this.tiers.map((tier, i) => tier.set(key, value, this.applyMultiplier(ttl, i), tags)),
      );
    } else {
      // write-behind: L1 synchronously, rest asynchronously
      const [first, ...rest] = this.tiers;
      await first.set(key, value, this.applyMultiplier(ttl, 0), tags);
      for (let i = 0; i < rest.length; i++) {
        void rest[i]
          .set(key, value, this.applyMultiplier(ttl, i + 1), tags)
          .catch(() => undefined);
      }
    }
  }

  async has(key: string): Promise<boolean> {
    for (const tier of this.tiers) {
      if (await tier.has(key)) return true;
    }
    return false;
  }

  async delete(key: string): Promise<boolean> {
    const results = await Promise.all(this.tiers.map((t) => t.delete(key)));
    return results.some(Boolean);
  }

  async clear(): Promise<void> {
    await Promise.all(this.tiers.map((t) => t.clear()));
  }

  async keys(pattern?: string): Promise<string[]> {
    // Aggregate keys from all tiers, deduplicate
    const sets = await Promise.all(this.tiers.map((t) => t.keys(pattern)));
    const seen = new Set<string>();
    for (const ks of sets) {
      for (const k of ks) seen.add(k);
    }
    return [...seen];
  }

  async size(): Promise<number> {
    // Count unique keys across all tiers
    const allKeys = await this.keys();
    return allKeys.length;
  }

  async increment(key: string, amount = 1, ttl?: TTL): Promise<number> {
    // Delegate increment to L1 (highest priority), then propagate the new value
    const next = await this.tiers[0].increment(key, amount, this.applyMultiplier(ttl, 0));

    // Propagate new value to lower tiers
    if (this.tiers.length > 1) {
      const propagate = this.tiers.slice(1).map((tier, i) =>
        tier.set(key, next, this.applyMultiplier(ttl, i + 1)),
      );
      if (this.writeStrategy === 'write-through') {
        await Promise.all(propagate);
      } else {
        for (const p of propagate) void p.catch(() => undefined);
      }
    }

    return next;
  }

  async decrement(key: string, amount = 1, ttl?: TTL): Promise<number> {
    return this.increment(key, -amount, ttl);
  }

  async stats(): Promise<CacheStats> {
    const allStats = await Promise.all(this.tiers.map((t) => t.stats()));
    // Aggregate: sum stats from all tiers
    const combined: CacheStats = {
      hits: 0,
      misses: 0,
      sets: 0,
      deletes: 0,
      evictions: 0,
      size: 0,
      memoryUsage: 0,
    };
    for (const s of allStats) {
      combined.hits += s.hits;
      combined.misses += s.misses;
      combined.sets += s.sets;
      combined.deletes += s.deletes;
      combined.evictions += s.evictions;
      combined.size += s.size;
      if (s.memoryUsage !== undefined) {
        combined.memoryUsage = (combined.memoryUsage ?? 0) + s.memoryUsage;
      }
    }
    return combined;
  }

  async close(): Promise<void> {
    await Promise.all(this.tiers.map((t) => t.close()));
  }

  // ---------------------------------------------------------------------------
  // Accessors
  // ---------------------------------------------------------------------------

  /** Return a specific tier by index. */
  getTier(index: number): CacheStore | undefined {
    return this.tiers[index];
  }

  /** Number of tiers. */
  get tierCount(): number {
    return this.tiers.length;
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private applyMultiplier(ttl: TTL, tierIndex: number): TTL {
    if (ttl === undefined || ttl === 0) return ttl;
    const multiplier = this.tierTtlMultipliers[tierIndex] ?? 1;
    return Math.round(ttl * multiplier);
  }
}
