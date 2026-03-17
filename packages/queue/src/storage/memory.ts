/**
 * @stardust/queue - In-Memory Queue Store
 *
 * All jobs are kept in a Map, sorted by priority (desc) then createdAt (asc)
 * when dequeueing. Suitable for development, testing, and short-lived queues.
 */

import { Job } from '../job.js';
import type { JobStatus } from '../types.js';
import type { QueueStore } from './store.js';

// ---------------------------------------------------------------------------
// MemoryQueueStore
// ---------------------------------------------------------------------------

export class MemoryQueueStore<T = unknown> implements QueueStore<T> {
  private jobs: Map<string, Job<T>> = new Map();

  // -------------------------------------------------------------------------
  // Core operations
  // -------------------------------------------------------------------------

  async enqueue(job: Job<T>): Promise<void> {
    this.jobs.set(job.id, job);
  }

  async dequeue(lockToken: string): Promise<Job<T> | undefined> {
    // First promote any delayed jobs that are now ready
    await this.promoteDelayed();

    // Find the highest-priority waiting job
    const candidates = this._getSorted('waiting');
    if (candidates.length === 0) return undefined;

    const job = candidates[0];
    job.moveToActive(lockToken);
    return job;
  }

  async getJob(id: string): Promise<Job<T> | undefined> {
    return this.jobs.get(id);
  }

  async getJobs(statuses: JobStatus[]): Promise<Job<T>[]> {
    const set = new Set(statuses);
    return [...this.jobs.values()].filter((j) => set.has(j.status));
  }

  async updateJob(job: Job<T>): Promise<void> {
    if (!this.jobs.has(job.id)) {
      throw new Error(`Job ${job.id} not found in store`);
    }
    this.jobs.set(job.id, job);
  }

  async removeJob(id: string): Promise<void> {
    this.jobs.delete(id);
  }

  async count(status?: JobStatus): Promise<number> {
    if (status === undefined) return this.jobs.size;
    return [...this.jobs.values()].filter((j) => j.status === status).length;
  }

  async clean(age: number, status: JobStatus): Promise<number> {
    const cutoff = Date.now() - age;
    let removed = 0;

    for (const [id, job] of this.jobs) {
      if (job.status === status && job.createdAt.getTime() < cutoff) {
        this.jobs.delete(id);
        removed++;
      }
    }

    return removed;
  }

  async promoteDelayed(): Promise<Job<T>[]> {
    const now = Date.now();
    const promoted: Job<T>[] = [];

    for (const job of this.jobs.values()) {
      if (
        job.status === 'delayed' &&
        job.processAfter !== undefined &&
        job.processAfter.getTime() <= now
      ) {
        // Directly mutate status via resume workaround
        job.resume(); // paused → waiting; for delayed we need a direct path
        // If still delayed (resume only handles paused), force via retry requeue
        if (job.status === 'delayed') {
          // Access the internal method through the job's public interface
          (job as unknown as { _status: JobStatus })['_status'] = 'waiting';
        }
        promoted.push(job);
      }
    }

    return promoted;
  }

  async getStalledJobs(timeout: number): Promise<Job<T>[]> {
    const cutoff = Date.now() - timeout;
    const stalled: Job<T>[] = [];

    for (const job of this.jobs.values()) {
      if (job.status === 'active') {
        const lastBeat = job.lastHeartbeat?.getTime() ?? job.startedAt?.getTime() ?? 0;
        if (lastBeat < cutoff) {
          stalled.push(job);
        }
      }
    }

    return stalled;
  }

  async releaseLock(id: string): Promise<void> {
    const job = this.jobs.get(id);
    if (job && job.status === 'active') {
      (job as unknown as { _status: JobStatus })['_status'] = 'waiting';
      (job as unknown as { lockToken: undefined })['lockToken'] = undefined;
    }
  }

  async waitUntilEmpty(): Promise<void> {
    const poll = (): Promise<void> =>
      new Promise((resolve) => {
        const check = () => {
          const active = [...this.jobs.values()].filter(
            (j) => j.status === 'active' || j.status === 'waiting' || j.status === 'delayed',
          );
          if (active.length === 0) {
            resolve();
          } else {
            setTimeout(check, 50);
          }
        };
        check();
      });

    return poll();
  }

  async clear(): Promise<void> {
    this.jobs.clear();
  }

  async close(): Promise<void> {
    // Nothing to close for in-memory store
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  private _getSorted(status: JobStatus): Job<T>[] {
    return [...this.jobs.values()]
      .filter((j) => j.status === status)
      .sort((a, b) => {
        // Higher priority first
        if (b.priority !== a.priority) return b.priority - a.priority;
        // Earlier creation first
        return a.createdAt.getTime() - b.createdAt.getTime();
      });
  }

  /** Snapshot of all jobs – useful for testing */
  snapshot(): Job<T>[] {
    return [...this.jobs.values()];
  }
}
