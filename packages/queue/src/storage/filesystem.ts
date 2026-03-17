/**
 * @stardust/queue - Filesystem Queue Store
 *
 * Persists jobs to a single JSON file per queue. Uses atomic writes
 * (write to a temp file, then rename) for crash-safety.
 */

import { readFile, writeFile, rename, unlink, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { randomBytes } from 'node:crypto';

import { Job } from '../job.js';
import type { JobStatus } from '../types.js';
import type { QueueStore } from './store.js';

// ---------------------------------------------------------------------------
// FilesystemQueueStore
// ---------------------------------------------------------------------------

export interface FilesystemQueueStoreOptions {
  /** Directory where queue files are stored */
  dir: string;
  /** Queue name (used as filename prefix) */
  name: string;
}

export class FilesystemQueueStore<T = unknown> implements QueueStore<T> {
  private readonly filePath: string;
  private readonly dir: string;
  private _writeQueue: Promise<void> = Promise.resolve();

  constructor(options: FilesystemQueueStoreOptions) {
    this.dir = options.dir;
    this.filePath = join(options.dir, `${options.name}.json`);
  }

  // -------------------------------------------------------------------------
  // Initialisation
  // -------------------------------------------------------------------------

  async init(): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    if (!existsSync(this.filePath)) {
      await this._write([]);
    }
  }

  // -------------------------------------------------------------------------
  // Core operations
  // -------------------------------------------------------------------------

  async enqueue(job: Job<T>): Promise<void> {
    await this._mutate((jobs) => {
      jobs.push(job.toJSON() as Record<string, unknown>);
    });
  }

  async dequeue(lockToken: string): Promise<Job<T> | undefined> {
    await this._promoteDelayed();

    let found: Job<T> | undefined;

    await this._mutate((rawJobs) => {
      const waiting = rawJobs
        .filter((r) => r['status'] === 'waiting')
        .sort((a, b) => {
          const pDiff = (b['priority'] as number) - (a['priority'] as number);
          if (pDiff !== 0) return pDiff;
          return new Date(a['createdAt'] as string).getTime() -
                 new Date(b['createdAt'] as string).getTime();
        });

      if (waiting.length === 0) return;

      const raw = waiting[0];
      const job = Job.fromJSON<T>(raw);
      job.moveToActive(lockToken);

      // Replace in array
      const idx = rawJobs.indexOf(raw);
      rawJobs[idx] = job.toJSON() as Record<string, unknown>;
      found = job;
    });

    return found;
  }

  async getJob(id: string): Promise<Job<T> | undefined> {
    const rawJobs = await this._read();
    const raw = rawJobs.find((r) => r['id'] === id);
    if (!raw) return undefined;
    return Job.fromJSON<T>(raw);
  }

  async getJobs(statuses: JobStatus[]): Promise<Job<T>[]> {
    const set = new Set(statuses);
    const rawJobs = await this._read();
    return rawJobs
      .filter((r) => set.has(r['status'] as JobStatus))
      .map((r) => Job.fromJSON<T>(r));
  }

  async updateJob(job: Job<T>): Promise<void> {
    await this._mutate((rawJobs) => {
      const idx = rawJobs.findIndex((r) => r['id'] === job.id);
      if (idx === -1) throw new Error(`Job ${job.id} not found`);
      rawJobs[idx] = job.toJSON() as Record<string, unknown>;
    });
  }

  async removeJob(id: string): Promise<void> {
    await this._mutate((rawJobs) => {
      const idx = rawJobs.findIndex((r) => r['id'] === id);
      if (idx !== -1) rawJobs.splice(idx, 1);
    });
  }

  async count(status?: JobStatus): Promise<number> {
    const rawJobs = await this._read();
    if (status === undefined) return rawJobs.length;
    return rawJobs.filter((r) => r['status'] === status).length;
  }

  async clean(age: number, status: JobStatus): Promise<number> {
    const cutoff = Date.now() - age;
    let removed = 0;

    await this._mutate((rawJobs) => {
      for (let i = rawJobs.length - 1; i >= 0; i--) {
        const r = rawJobs[i];
        if (
          r['status'] === status &&
          new Date(r['createdAt'] as string).getTime() < cutoff
        ) {
          rawJobs.splice(i, 1);
          removed++;
        }
      }
    });

    return removed;
  }

  async promoteDelayed(): Promise<Job<T>[]> {
    return this._promoteDelayed();
  }

  async getStalledJobs(timeout: number): Promise<Job<T>[]> {
    const cutoff = Date.now() - timeout;
    const rawJobs = await this._read();
    return rawJobs
      .filter((r) => {
        if (r['status'] !== 'active') return false;
        const lastBeat =
          r['lastHeartbeat']
            ? new Date(r['lastHeartbeat'] as string).getTime()
            : r['startedAt']
            ? new Date(r['startedAt'] as string).getTime()
            : 0;
        return lastBeat < cutoff;
      })
      .map((r) => Job.fromJSON<T>(r));
  }

  async releaseLock(id: string): Promise<void> {
    await this._mutate((rawJobs) => {
      const r = rawJobs.find((r) => r['id'] === id);
      if (r && r['status'] === 'active') {
        r['status'] = 'waiting';
        r['lockToken'] = undefined;
      }
    });
  }

  async waitUntilEmpty(): Promise<void> {
    const poll = (): Promise<void> =>
      new Promise((resolve) => {
        const check = async () => {
          const rawJobs = await this._read();
          const pending = rawJobs.filter(
            (r) =>
              r['status'] === 'active' ||
              r['status'] === 'waiting' ||
              r['status'] === 'delayed',
          );
          if (pending.length === 0) {
            resolve();
          } else {
            setTimeout(check, 100);
          }
        };
        void check();
      });

    return poll();
  }

  async clear(): Promise<void> {
    await this._write([]);
  }

  async close(): Promise<void> {
    // Flush pending writes
    await this._writeQueue;
  }

  // -------------------------------------------------------------------------
  // Internal helpers
  // -------------------------------------------------------------------------

  private async _promoteDelayed(): Promise<Job<T>[]> {
    const now = Date.now();
    const promoted: Job<T>[] = [];

    await this._mutate((rawJobs) => {
      for (const r of rawJobs) {
        if (
          r['status'] === 'delayed' &&
          r['processAfter'] &&
          new Date(r['processAfter'] as string).getTime() <= now
        ) {
          r['status'] = 'waiting';
          const job = Job.fromJSON<T>(r);
          promoted.push(job);
        }
      }
    });

    return promoted;
  }

  private async _read(): Promise<Array<Record<string, unknown>>> {
    try {
      const text = await readFile(this.filePath, 'utf8');
      return JSON.parse(text) as Array<Record<string, unknown>>;
    } catch {
      return [];
    }
  }

  private async _write(data: Array<Record<string, unknown>>): Promise<void> {
    const tmp = this.filePath + `.tmp_${randomBytes(4).toString('hex')}`;
    try {
      await writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
      await rename(tmp, this.filePath);
    } catch (err) {
      try { await unlink(tmp); } catch { /* ignore */ }
      throw err;
    }
  }

  /** Serialize writes to prevent races */
  private async _mutate(
    fn: (jobs: Array<Record<string, unknown>>) => void | Promise<void>,
  ): Promise<void> {
    this._writeQueue = this._writeQueue.then(async () => {
      const jobs = await this._read();
      await fn(jobs);
      await this._write(jobs);
    });
    await this._writeQueue;
  }
}
