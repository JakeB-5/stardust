/**
 * @stardust/cache - FilesystemStore
 *
 * Disk-backed cache store. Each entry is a JSON file written atomically
 * (write temp → rename). Expired files are cleaned up periodically.
 * Key names are SHA-256 hashed so arbitrary strings map to safe filenames.
 */

import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, unlink, readdir, stat } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import type { CacheEntry, CacheStats, FilesystemStoreOptions, TTL } from '../types.js';
import { buildExpiry, globToRegex, isEntryAlive } from './store.js';

// ---------------------------------------------------------------------------
// File format
// ---------------------------------------------------------------------------

interface CacheFile<T> {
  key: string; // original (pre-hash) key stored for pattern matching
  entry: CacheEntry<T>;
}

// ---------------------------------------------------------------------------
// FilesystemStore
// ---------------------------------------------------------------------------

export class FilesystemStore {
  private readonly directory: string;
  private readonly extension: string;
  private readonly shardDepth: number;
  private readonly defaultTtl: number;
  private readonly cleanupTimer: ReturnType<typeof setInterval> | null;

  // Simple per-key in-memory lock flags to serialise concurrent writes
  private readonly locks = new Map<string, Promise<void>>();

  // Statistics
  private statHits = 0;
  private statMisses = 0;
  private statSets = 0;
  private statDeletes = 0;
  private statEvictions = 0;

  constructor(options: FilesystemStoreOptions) {
    this.directory = options.directory;
    this.extension = options.extension ?? '.cache';
    this.shardDepth = options.shardDepth ?? 2;
    this.defaultTtl = options.defaultTtl ?? 0;

    const cleanupInterval = options.cleanupInterval ?? 300_000; // 5 min

    if (cleanupInterval > 0) {
      this.cleanupTimer = setInterval(() => {
        void this.sweepExpired();
      }, cleanupInterval);
      if (typeof this.cleanupTimer === 'object' && this.cleanupTimer !== null) {
        (this.cleanupTimer as NodeJS.Timeout).unref?.();
      }
    } else {
      this.cleanupTimer = null;
    }
  }

  // ---------------------------------------------------------------------------
  // CacheStore implementation
  // ---------------------------------------------------------------------------

  async get<T>(key: string): Promise<CacheEntry<T> | undefined> {
    const filePath = this.keyToPath(key);
    let raw: string;
    try {
      raw = await readFile(filePath, 'utf8');
    } catch {
      this.statMisses++;
      return undefined;
    }

    let parsed: CacheFile<T>;
    try {
      parsed = JSON.parse(raw) as CacheFile<T>;
    } catch {
      this.statMisses++;
      return undefined;
    }

    const entry = this.deserializeEntry<T>(parsed.entry);

    if (!isEntryAlive(entry)) {
      // Lazy expiration: delete file in background
      void unlink(filePath).catch(() => undefined);
      this.statMisses++;
      this.statEvictions++;
      return undefined;
    }

    // Update access metadata and re-persist
    entry.accessedAt = Date.now();
    entry.hitCount++;
    this.statHits++;

    void this.writeFile(filePath, { key, entry }).catch(() => undefined);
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

    const filePath = this.keyToPath(key);
    await this.writeFileLocked(key, filePath, { key, entry });
    this.statSets++;
  }

  async has(key: string): Promise<boolean> {
    const entry = await this.get(key);
    return entry !== undefined;
  }

  async delete(key: string): Promise<boolean> {
    const filePath = this.keyToPath(key);
    try {
      await unlink(filePath);
      this.statDeletes++;
      return true;
    } catch {
      return false;
    }
  }

  async clear(): Promise<void> {
    const files = await this.allFiles();
    await Promise.all(files.map((f) => unlink(f).catch(() => undefined)));
  }

  async keys(pattern?: string): Promise<string[]> {
    const regex = pattern ? globToRegex(pattern) : null;
    const files = await this.allFiles();
    const result: string[] = [];

    await Promise.all(
      files.map(async (filePath) => {
        let raw: string;
        try {
          raw = await readFile(filePath, 'utf8');
        } catch {
          return;
        }

        let parsed: CacheFile<unknown>;
        try {
          parsed = JSON.parse(raw) as CacheFile<unknown>;
        } catch {
          return;
        }

        const entry = this.deserializeEntry(parsed.entry);
        if (!isEntryAlive(entry)) {
          void unlink(filePath).catch(() => undefined);
          return;
        }

        if (!regex || regex.test(parsed.key)) {
          result.push(parsed.key);
        }
      }),
    );

    return result;
  }

  async size(): Promise<number> {
    const files = await this.allFiles();
    let count = 0;
    await Promise.all(
      files.map(async (filePath) => {
        let raw: string;
        try {
          raw = await readFile(filePath, 'utf8');
        } catch {
          return;
        }
        let parsed: CacheFile<unknown>;
        try {
          parsed = JSON.parse(raw) as CacheFile<unknown>;
        } catch {
          return;
        }
        if (isEntryAlive(this.deserializeEntry(parsed.entry))) count++;
      }),
    );
    return count;
  }

  async increment(key: string, amount = 1, ttl?: TTL): Promise<number> {
    const entry = await this.get<number>(key);
    const current = typeof entry?.value === 'number' ? entry.value : 0;
    const next = current + amount;
    await this.set(key, next, ttl);
    return next;
  }

  async decrement(key: string, amount = 1, ttl?: TTL): Promise<number> {
    return this.increment(key, -amount, ttl);
  }

  async stats(): Promise<CacheStats> {
    const files = await this.allFiles();
    let liveCount = 0;
    let totalBytes = 0;

    await Promise.all(
      files.map(async (filePath) => {
        try {
          const s = await stat(filePath);
          totalBytes += s.size;
          const raw = await readFile(filePath, 'utf8');
          const parsed = JSON.parse(raw) as CacheFile<unknown>;
          if (isEntryAlive(this.deserializeEntry(parsed.entry))) liveCount++;
        } catch {
          /* ignore */
        }
      }),
    );

    return {
      hits: this.statHits,
      misses: this.statMisses,
      sets: this.statSets,
      deletes: this.statDeletes,
      evictions: this.statEvictions,
      size: liveCount,
      memoryUsage: totalBytes,
    };
  }

  async close(): Promise<void> {
    if (this.cleanupTimer !== null) {
      clearInterval(this.cleanupTimer);
    }
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  /**
   * Map a cache key to an absolute file path using sha256 + sharding.
   */
  private keyToPath(key: string): string {
    const hash = createHash('sha256').update(key).digest('hex');
    const shard = hash.slice(0, this.shardDepth);
    return join(this.directory, shard, hash + this.extension);
  }

  /**
   * Serialize a CacheEntry to a plain object suitable for JSON serialization.
   * Converts special types to tagged representations.
   */
  private serializeEntry<T>(entry: CacheEntry<T>): CacheEntry<unknown> {
    return {
      ...entry,
      value: serializeValue(entry.value),
    };
  }

  /**
   * Deserialize a plain object back to a typed CacheEntry.
   */
  private deserializeEntry<T>(raw: CacheEntry<unknown>): CacheEntry<T> {
    return {
      ...raw,
      value: deserializeValue(raw.value) as T,
    };
  }

  /**
   * Write a CacheFile atomically: write to tmp then rename.
   */
  private async writeFile<T>(filePath: string, data: CacheFile<T>): Promise<void> {
    const serialized: CacheFile<unknown> = {
      key: data.key,
      entry: this.serializeEntry(data.entry),
    };
    const json = JSON.stringify(serialized);
    const tmpPath = filePath + '.' + randomBytes(4).toString('hex') + '.tmp';

    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(tmpPath, json, 'utf8');
    await rename(tmpPath, filePath);
  }

  /**
   * Serialize + write with a per-key lock to prevent torn writes.
   */
  private async writeFileLocked<T>(
    key: string,
    filePath: string,
    data: CacheFile<T>,
  ): Promise<void> {
    const prev = this.locks.get(key) ?? Promise.resolve();
    let resolve!: () => void;
    const current = new Promise<void>((r) => {
      resolve = r;
    });
    this.locks.set(key, current);

    try {
      await prev;
      await this.writeFile(filePath, data);
    } finally {
      resolve();
      if (this.locks.get(key) === current) {
        this.locks.delete(key);
      }
    }
  }

  /**
   * Recursively collect all cache files under the store directory.
   */
  private async allFiles(): Promise<string[]> {
    const result: string[] = [];
    try {
      await this.collectFiles(this.directory, result);
    } catch {
      /* directory may not exist yet */
    }
    return result;
  }

  private async collectFiles(dir: string, out: string[]): Promise<void> {
    let entries: string[];
    try {
      entries = await readdir(dir);
    } catch {
      return;
    }
    await Promise.all(
      entries.map(async (name) => {
        const full = join(dir, name);
        let s: Awaited<ReturnType<typeof stat>>;
        try {
          s = await stat(full);
        } catch {
          return;
        }
        if (s.isDirectory()) {
          await this.collectFiles(full, out);
        } else if (name.endsWith(this.extension)) {
          out.push(full);
        }
      }),
    );
  }

  /**
   * Delete all expired cache files.
   */
  private async sweepExpired(): Promise<void> {
    const files = await this.allFiles();
    await Promise.all(
      files.map(async (filePath) => {
        try {
          const raw = await readFile(filePath, 'utf8');
          const parsed = JSON.parse(raw) as CacheFile<unknown>;
          if (!isEntryAlive(this.deserializeEntry(parsed.entry))) {
            await unlink(filePath);
            this.statEvictions++;
          }
        } catch {
          /* ignore */
        }
      }),
    );
  }
}

// ---------------------------------------------------------------------------
// Value serialization helpers (Date, Buffer, Map, Set support)
// ---------------------------------------------------------------------------

interface TaggedValue {
  __type: string;
  data: unknown;
}

function serializeValue(value: unknown): unknown {
  if (value instanceof Date) {
    return { __type: 'Date', data: value.toISOString() };
  }
  if (Buffer.isBuffer(value)) {
    return { __type: 'Buffer', data: (value as Buffer).toString('base64') };
  }
  if (value instanceof Map) {
    return {
      __type: 'Map',
      data: [...(value as Map<unknown, unknown>).entries()].map(([k, v]) => [
        serializeValue(k),
        serializeValue(v),
      ]),
    };
  }
  if (value instanceof Set) {
    return {
      __type: 'Set',
      data: [...(value as Set<unknown>)].map(serializeValue),
    };
  }
  if (Array.isArray(value)) {
    return (value as unknown[]).map(serializeValue);
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value)) {
      out[k] = serializeValue((value as Record<string, unknown>)[k]);
    }
    return out;
  }
  return value;
}

function deserializeValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value;

  const tagged = value as TaggedValue;
  if (tagged.__type === 'Date') return new Date(tagged.data as string);
  if (tagged.__type === 'Buffer') return Buffer.from(tagged.data as string, 'base64');
  if (tagged.__type === 'Map') {
    const m = new Map<unknown, unknown>();
    for (const [k, v] of tagged.data as [unknown, unknown][]) {
      m.set(deserializeValue(k), deserializeValue(v));
    }
    return m;
  }
  if (tagged.__type === 'Set') {
    return new Set((tagged.data as unknown[]).map(deserializeValue));
  }

  if (Array.isArray(value)) {
    return (value as unknown[]).map(deserializeValue);
  }

  const out: Record<string, unknown> = {};
  for (const k of Object.keys(value)) {
    out[k] = deserializeValue((value as Record<string, unknown>)[k]);
  }
  return out;
}
