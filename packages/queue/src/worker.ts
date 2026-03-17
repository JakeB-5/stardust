/**
 * @stardust/queue - Worker
 *
 * Pulls jobs from a QueueStore and processes them with configurable
 * concurrency. Supports heartbeating, stall detection, and graceful shutdown.
 */

import { randomBytes } from 'node:crypto';

import type { Job } from './job.js';
import type { QueueStore } from './storage/store.js';
import type { JobHandler, WorkerOptions, WorkerEvents } from './types.js';

// ---------------------------------------------------------------------------
// Simple EventEmitter-like mixin (no external deps)
// ---------------------------------------------------------------------------

type Listener = (...args: unknown[]) => void;

class EventEmitter {
  private _listeners: Map<string, Listener[]> = new Map();

  on(event: string, listener: Listener): this {
    const list = this._listeners.get(event) ?? [];
    list.push(listener);
    this._listeners.set(event, list);
    return this;
  }

  off(event: string, listener: Listener): this {
    const list = this._listeners.get(event) ?? [];
    this._listeners.set(event, list.filter((l) => l !== listener));
    return this;
  }

  emit(event: string, ...args: unknown[]): void {
    const list = this._listeners.get(event) ?? [];
    for (const listener of list) {
      try {
        listener(...args);
      } catch {
        // Swallow listener errors
      }
    }
  }

  removeAllListeners(event?: string): void {
    if (event) {
      this._listeners.delete(event);
    } else {
      this._listeners.clear();
    }
  }
}

// ---------------------------------------------------------------------------
// Worker
// ---------------------------------------------------------------------------

export class Worker<T, R = unknown> extends EventEmitter {
  private readonly store: QueueStore<T>;
  private readonly handler: JobHandler<T, R>;
  private readonly concurrency: number;
  private readonly pollInterval: number;
  private readonly heartbeatInterval: number;
  private readonly stalledTimeout: number;
  private readonly lockDuration: number;

  private _active: Set<string> = new Set();
  private _paused: boolean = false;
  private _closing: boolean = false;
  private _closed: boolean = false;

  private _pollTimer: ReturnType<typeof setTimeout> | null = null;
  private _heartbeatTimer: ReturnType<typeof setTimeout> | null = null;
  private _stalledTimer: ReturnType<typeof setTimeout> | null = null;

  private _activeJobs: Map<string, Job<T>> = new Map();
  private _drainResolvers: Array<() => void> = [];

  constructor(
    store: QueueStore<T>,
    handler: JobHandler<T, R>,
    options: WorkerOptions = {},
  ) {
    super();
    this.store = store;
    this.handler = handler;
    this.concurrency = options.concurrency ?? 1;
    this.pollInterval = options.pollInterval ?? 500;
    this.heartbeatInterval = options.heartbeatInterval ?? 5_000;
    this.stalledTimeout = options.stalledTimeout ?? 30_000;
    this.lockDuration = options.lockDuration ?? 60_000;

    this._startPolling();
    this._startHeartbeat();
    this._startStalledDetection();
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  on(event: 'active', listener: WorkerEvents['active']): this;
  on(event: 'completed', listener: WorkerEvents['completed']): this;
  on(event: 'failed', listener: WorkerEvents['failed']): this;
  on(event: 'error', listener: WorkerEvents['error']): this;
  on(event: 'stalled', listener: WorkerEvents['stalled']): this;
  on(event: 'drained', listener: WorkerEvents['drained']): this;
  on(event: 'paused', listener: WorkerEvents['paused']): this;
  on(event: 'resumed', listener: WorkerEvents['resumed']): this;
  on(event: string, listener: Listener): this {
    return super.on(event, listener);
  }

  /** Pause processing – in-flight jobs continue, no new ones are picked up */
  pause(): void {
    this._paused = true;
    this.emit('paused');
  }

  /** Resume processing */
  resume(): void {
    this._paused = false;
    this.emit('resumed');
    this._poll();
  }

  get isPaused(): boolean {
    return this._paused;
  }

  get activeCount(): number {
    return this._active.size;
  }

  /** Wait until there are no active jobs and no waiting jobs */
  async drain(): Promise<void> {
    if (this._active.size === 0) {
      const waiting = await this.store.count('waiting');
      if (waiting === 0) return;
    }

    return new Promise((resolve) => {
      this._drainResolvers.push(resolve);
    });
  }

  /** Graceful shutdown: stop polling, wait for active jobs, then close */
  async close(): Promise<void> {
    if (this._closed) return;
    this._closing = true;

    // Stop timers
    if (this._pollTimer) clearTimeout(this._pollTimer);
    if (this._heartbeatTimer) clearInterval(this._heartbeatTimer);
    if (this._stalledTimer) clearInterval(this._stalledTimer);

    // Wait for active jobs to complete
    if (this._active.size > 0) {
      await new Promise<void>((resolve) => {
        const check = () => {
          if (this._active.size === 0) resolve();
          else setTimeout(check, 100);
        };
        check();
      });
    }

    this._closed = true;
  }

  // -------------------------------------------------------------------------
  // Internal: polling
  // -------------------------------------------------------------------------

  private _startPolling(): void {
    const tick = () => {
      if (!this._closing) {
        this._poll();
        this._pollTimer = setTimeout(tick, this.pollInterval);
      }
    };
    this._pollTimer = setTimeout(tick, 0);
  }

  private _poll(): void {
    if (this._paused || this._closing) return;

    // Fill up to concurrency limit
    const slots = this.concurrency - this._active.size;
    for (let i = 0; i < slots; i++) {
      this._tryDequeue();
    }
  }

  private _tryDequeue(): void {
    const lockToken = randomBytes(16).toString('hex');

    this.store
      .dequeue(lockToken)
      .then((job) => {
        if (!job) {
          // Nothing available – check if we should resolve drain
          this._checkDrain();
          return;
        }
        this._processJob(job);
      })
      .catch((err: Error) => {
        this.emit('error', err);
      });
  }

  // -------------------------------------------------------------------------
  // Internal: job processing
  // -------------------------------------------------------------------------

  private _processJob(job: Job<T>): void {
    this._active.add(job.id);
    this._activeJobs.set(job.id, job);
    this.emit('active', job.id);

    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      this._active.delete(job.id);
      this._activeJobs.delete(job.id);
      if (timeoutHandle) clearTimeout(timeoutHandle);
      this._checkDrain();
    };

    const run = async () => {
      if (job.timeout !== undefined) {
        timeoutHandle = setTimeout(() => {
          const err = new Error(`Job ${job.id} timed out after ${job.timeout}ms`);
          void this._handleFailure(job, err).finally(cleanup);
        }, job.timeout);
      }

      try {
        const result = await this.handler(job);
        if (timeoutHandle) {
          clearTimeout(timeoutHandle);
          timeoutHandle = null;
        }
        await this._handleSuccess(job, result as R);
      } catch (err) {
        if (timeoutHandle) {
          clearTimeout(timeoutHandle);
          timeoutHandle = null;
        }
        await this._handleFailure(job, err instanceof Error ? err : new Error(String(err)));
      } finally {
        cleanup();
      }
    };

    void run();
  }

  private async _handleSuccess(job: Job<T>, result: R): Promise<void> {
    job.moveToCompleted(result);
    await this.store.updateJob(job);

    if (job.removeOnComplete) {
      await this.store.removeJob(job.id);
    }

    this.emit('completed', job.id, result);
  }

  private async _handleFailure(job: Job<T>, error: Error): Promise<void> {
    if (job.canRetry) {
      job.retry();
      await this.store.updateJob(job);
    } else {
      job.moveToFailed(error);
      await this.store.updateJob(job);

      if (job.removeOnFail) {
        await this.store.removeJob(job.id);
      }

      this.emit('failed', job.id, error);
    }
  }

  // -------------------------------------------------------------------------
  // Internal: heartbeat
  // -------------------------------------------------------------------------

  private _startHeartbeat(): void {
    this._heartbeatTimer = setInterval(() => {
      for (const job of this._activeJobs.values()) {
        job.heartbeat();
        void this.store.updateJob(job).catch(() => { /* ignore */ });
      }
    }, this.heartbeatInterval);
  }

  // -------------------------------------------------------------------------
  // Internal: stall detection
  // -------------------------------------------------------------------------

  private _startStalledDetection(): void {
    this._stalledTimer = setInterval(async () => {
      try {
        const stalled = await this.store.getStalledJobs(this.stalledTimeout);
        for (const job of stalled) {
          // Don't re-process jobs we're actively running
          if (this._active.has(job.id)) continue;

          this.emit('stalled', job.id);

          if (job.canRetry) {
            job.retry();
            await this.store.updateJob(job);
          } else {
            job.moveToFailed(new Error('Job stalled and exhausted retries'));
            await this.store.updateJob(job);
            this.emit('failed', job.id, new Error('Stalled'));
          }
        }
      } catch (err) {
        this.emit('error', err instanceof Error ? err : new Error(String(err)));
      }
    }, this.stalledTimeout / 2);
  }

  // -------------------------------------------------------------------------
  // Internal: drain
  // -------------------------------------------------------------------------

  private _checkDrain(): void {
    if (this._active.size > 0) return;

    void this.store.count('waiting').then((n) => {
      if (n === 0 && this._active.size === 0) {
        this.emit('drained');
        for (const resolve of this._drainResolvers) resolve();
        this._drainResolvers = [];
      }
    });
  }
}
