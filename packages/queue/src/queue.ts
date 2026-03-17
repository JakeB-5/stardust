/**
 * @stardust/queue - Queue Class
 *
 * High-level facade that ties together storage, workers, and the dead-letter queue.
 */

import { Job } from './job.js';
import { Worker } from './worker.js';
import { DeadLetterQueue } from './dead-letter.js';
import { MemoryQueueStore } from './storage/memory.js';
import type { QueueStore } from './storage/store.js';
import type {
  JobOptions,
  JobStatus,
  BulkJobInput,
  JobHandler,
  WorkerOptions,
  QueueEvents,
  DeadLetterItem,
} from './types.js';

// ---------------------------------------------------------------------------
// QueueOptions
// ---------------------------------------------------------------------------

export interface QueueOptions<T = unknown> {
  /** Custom storage backend. Defaults to MemoryQueueStore. */
  store?: QueueStore<T>;
  /** Worker concurrency when process() is called */
  concurrency?: number;
  /** Default options applied to every job unless overridden */
  defaultJobOptions?: JobOptions;
}

// ---------------------------------------------------------------------------
// Queue
// ---------------------------------------------------------------------------

type Listener = (...args: unknown[]) => void;

export class Queue<T, R = unknown> {
  readonly name: string;
  private readonly store: QueueStore<T>;
  private readonly defaultJobOptions: JobOptions;
  private readonly _defaultConcurrency: number;

  private _worker: Worker<T, R> | null = null;
  private _paused: boolean = false;
  private _closed: boolean = false;
  private _dlq: DeadLetterQueue<T> = new DeadLetterQueue<T>();

  // Event listeners
  private _eventListeners: Map<string, Listener[]> = new Map();

  constructor(name: string, options: QueueOptions<T> = {}) {
    this.name = name;
    this.store = options.store ?? (new MemoryQueueStore<T>() as QueueStore<T>);
    this.defaultJobOptions = options.defaultJobOptions ?? {};
    this._defaultConcurrency = options.concurrency ?? 1;
  }

  // -------------------------------------------------------------------------
  // Enqueue
  // -------------------------------------------------------------------------

  /** Add a single job to the queue */
  async add(data: T, options?: JobOptions): Promise<Job<T>> {
    this._assertOpen();
    const merged: JobOptions = { ...this.defaultJobOptions, ...options };
    const job = new Job<T, R>(merged.name ?? this.name, data, merged);
    await this.store.enqueue(job);
    this._emit('job:added', { id: job.id, name: job.name, data: job.data });
    return job;
  }

  /** Add multiple jobs in a batch */
  async addBulk(jobs: BulkJobInput<T>[]): Promise<Job<T>[]> {
    this._assertOpen();
    const result: Job<T>[] = [];
    for (const { data, options } of jobs) {
      const job = await this.add(data, options);
      result.push(job);
    }
    return result;
  }

  // -------------------------------------------------------------------------
  // Processing
  // -------------------------------------------------------------------------

  /** Register a handler and start processing jobs */
  process(handler: JobHandler<T, R>, workerOptions?: WorkerOptions): Worker<T, R> {
    this._assertOpen();
    if (this._worker) {
      throw new Error(`Queue "${this.name}" already has a handler registered`);
    }

    const opts: WorkerOptions = {
      concurrency: this._defaultConcurrency,
      ...workerOptions,
    };

    const worker = new Worker<T, R>(this.store, handler, opts);

    // Bridge worker events to queue events and handle DLQ
    worker.on('active', (jobId: string) => {
      this._emit('job:active', { id: jobId, name: this.name });
    });

    worker.on('completed', (jobId: string, result: unknown) => {
      this._emit('job:completed', { id: jobId, name: this.name, result });
    });

    worker.on('failed', async (jobId: string, error: Error) => {
      // Check if the job has exceeded all attempts → move to DLQ
      const job = await this.store.getJob(jobId);
      if (job && !job.canRetry) {
        const item: DeadLetterItem<T> = {
          jobId: job.id,
          name: job.name,
          data: job.data,
          error: error.message,
          errorStack: error.stack,
          attempts: job.attempts,
          failedAt: new Date(),
          originalQueuedAt: job.createdAt,
        };
        this._dlq.add(item);
      }
      this._emit('job:failed', { id: jobId, name: this.name, error });
    });

    worker.on('stalled', (jobId: string) => {
      this._emit('job:stalled', { id: jobId, name: this.name });
    });

    if (this._paused) {
      worker.pause();
    }

    this._worker = worker;
    return worker;
  }

  // -------------------------------------------------------------------------
  // Control
  // -------------------------------------------------------------------------

  /** Pause processing (in-flight jobs continue) */
  pause(): void {
    this._paused = true;
    this._worker?.pause();
    this._emit('queue:paused');
  }

  /** Resume processing */
  resume(): void {
    this._paused = false;
    this._worker?.resume();
    this._emit('queue:resumed');
  }

  get isPaused(): boolean {
    return this._paused;
  }

  /** Wait until all current jobs are processed */
  async drain(): Promise<void> {
    if (this._worker) {
      await this._worker.drain();
    } else {
      await this.store.waitUntilEmpty();
    }
    this._emit('queue:drained');
  }

  /** Graceful shutdown */
  async close(): Promise<void> {
    if (this._closed) return;
    this._closed = true;

    if (this._worker) {
      await this._worker.close();
      this._worker = null;
    }

    await this.store.close();
  }

  // -------------------------------------------------------------------------
  // Maintenance
  // -------------------------------------------------------------------------

  /** Remove jobs older than `age` ms matching the given status */
  async clean(age: number, status: JobStatus): Promise<number> {
    return this.store.clean(age, status);
  }

  /** Get a job by id */
  async getJob(id: string): Promise<Job<T> | undefined> {
    return this.store.getJob(id);
  }

  /** List jobs by status */
  async getJobs(statuses: JobStatus[]): Promise<Job<T>[]> {
    return this.store.getJobs(statuses);
  }

  /** Count jobs (optionally by status) */
  async count(status?: JobStatus): Promise<number> {
    return this.store.count(status);
  }

  /** Flush all jobs from the store */
  async clear(): Promise<void> {
    await this.store.clear();
  }

  // -------------------------------------------------------------------------
  // Dead Letter Queue
  // -------------------------------------------------------------------------

  get deadLetterQueue(): DeadLetterQueue<T> {
    return this._dlq;
  }

  // -------------------------------------------------------------------------
  // Events
  // -------------------------------------------------------------------------

  on<K extends keyof QueueEvents<T>>(event: K, listener: QueueEvents<T>[K]): this {
    const list = this._eventListeners.get(event as string) ?? [];
    list.push(listener as Listener);
    this._eventListeners.set(event as string, list);
    return this;
  }

  off<K extends keyof QueueEvents<T>>(event: K, listener: QueueEvents<T>[K]): this {
    const list = this._eventListeners.get(event as string) ?? [];
    this._eventListeners.set(
      event as string,
      list.filter((l) => l !== (listener as Listener)),
    );
    return this;
  }

  private _emit(event: string, ...args: unknown[]): void {
    const list = this._eventListeners.get(event) ?? [];
    for (const listener of list) {
      try {
        listener(...args);
      } catch {
        // Swallow listener errors
      }
    }
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  private _assertOpen(): void {
    if (this._closed) {
      throw new Error(`Queue "${this.name}" is closed`);
    }
  }
}
