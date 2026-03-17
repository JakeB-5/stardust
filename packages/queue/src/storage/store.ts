/**
 * @stardust/queue - Queue Storage Interface
 *
 * Abstract contract that all storage backends must implement.
 */

import type { Job } from '../job.js';
import type { JobStatus } from '../types.js';

// ---------------------------------------------------------------------------
// Store Interface
// ---------------------------------------------------------------------------

export interface QueueStore<T = unknown> {
  /** Persist a new job */
  enqueue(job: Job<T>): Promise<void>;

  /** Retrieve the next ready job and atomically transition it to active */
  dequeue(lockToken: string): Promise<Job<T> | undefined>;

  /** Retrieve a job by id */
  getJob(id: string): Promise<Job<T> | undefined>;

  /** List jobs matching the given status(es) */
  getJobs(statuses: JobStatus[]): Promise<Job<T>[]>;

  /** Persist state changes for an existing job */
  updateJob(job: Job<T>): Promise<void>;

  /** Remove a job from the store */
  removeJob(id: string): Promise<void>;

  /** Count jobs by status */
  count(status?: JobStatus): Promise<number>;

  /** Remove jobs older than `age` ms that match the given status */
  clean(age: number, status: JobStatus): Promise<number>;

  /** Promote delayed jobs whose processAfter time has arrived */
  promoteDelayed(): Promise<Job<T>[]>;

  /** Return jobs locked longer than `timeout` ms (stalled) */
  getStalledJobs(timeout: number): Promise<Job<T>[]>;

  /** Release the lock on a job (make it waiting again) */
  releaseLock(id: string): Promise<void>;

  /** Drain: resolve when all active/waiting jobs finish */
  waitUntilEmpty(): Promise<void>;

  /** Flush everything */
  clear(): Promise<void>;

  /** Close / teardown */
  close(): Promise<void>;
}
