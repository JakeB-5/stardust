/**
 * @stardust/queue - Job Scheduler
 *
 * Runs cron-based recurring jobs. Each named schedule is evaluated on every
 * tick; when a schedule fires it enqueues a job via the provided Queue.
 */

import { parseCron } from './cron.js';
import type { Queue } from './queue.js';
import type { JobOptions, ScheduledJob } from './types.js';

// ---------------------------------------------------------------------------
// Scheduler
// ---------------------------------------------------------------------------

export interface SchedulerOptions {
  /** How often (ms) to check for due schedules. Default: 1000 */
  tickInterval?: number;
}

export class Scheduler<T = unknown> {
  private readonly queue: Queue<T>;
  private readonly tickInterval: number;
  private readonly schedules: Map<string, ScheduledJob<T>> = new Map();
  private readonly runningJobs: Set<string> = new Set();

  private _timer: ReturnType<typeof setInterval> | null = null;
  private _started: boolean = false;
  private _closed: boolean = false;

  constructor(queue: Queue<T>, options: SchedulerOptions = {}) {
    this.queue = queue;
    this.tickInterval = options.tickInterval ?? 1_000;
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  /** Start the scheduler tick loop */
  start(): void {
    if (this._started || this._closed) return;
    this._started = true;
    this._timer = setInterval(() => void this._tick(), this.tickInterval);
  }

  /** Stop the tick loop */
  stop(): void {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
    this._started = false;
  }

  /** Close the scheduler (cannot be restarted) */
  async close(): Promise<void> {
    this.stop();
    this._closed = true;
  }

  // -------------------------------------------------------------------------
  // Schedule management
  // -------------------------------------------------------------------------

  /**
   * Register or update a named recurring job.
   *
   * @param name        Unique schedule identifier
   * @param cronExpr    Standard cron expression or @special string
   * @param data        Data payload for each enqueued job
   * @param options     Job options (attempts, backoff, etc.)
   * @param timezone    IANA timezone string (informational – affects nextRun display)
   * @param immediate   If true, fire once immediately upon registration
   * @param preventOverlap  Skip firing if the previous run is still active
   */
  schedule(
    name: string,
    cronExpr: string,
    data: T,
    options?: JobOptions & {
      timezone?: string;
      immediate?: boolean;
      preventOverlap?: boolean;
    },
  ): void {
    if (this._closed) throw new Error('Scheduler is closed');

    // Validate the expression up-front
    const cron = parseCron(cronExpr);

    const entry: ScheduledJob<T> = {
      name,
      cronExpression: cronExpr,
      data,
      options,
      timezone: options?.timezone,
      immediate: options?.immediate ?? false,
      preventOverlap: options?.preventOverlap ?? false,
      active: true,
      nextRun: cron.next(),
    };

    this.schedules.set(name, entry);

    if (entry.immediate) {
      void this._fire(entry);
    }
  }

  /** Remove a scheduled job by name */
  unschedule(name: string): boolean {
    return this.schedules.delete(name);
  }

  /** Pause a specific schedule without removing it */
  pauseSchedule(name: string): void {
    const entry = this.schedules.get(name);
    if (entry) entry.active = false;
  }

  /** Resume a paused schedule */
  resumeSchedule(name: string): void {
    const entry = this.schedules.get(name);
    if (entry) {
      entry.active = true;
      const cron = parseCron(entry.cronExpression);
      entry.nextRun = cron.next();
    }
  }

  /** List all registered schedules */
  getScheduled(): ScheduledJob<T>[] {
    return [...this.schedules.values()];
  }

  /** Get a specific schedule by name */
  getSchedule(name: string): ScheduledJob<T> | undefined {
    return this.schedules.get(name);
  }

  /** How many schedules are registered */
  get size(): number {
    return this.schedules.size;
  }

  // -------------------------------------------------------------------------
  // Internal tick
  // -------------------------------------------------------------------------

  private async _tick(): Promise<void> {
    const now = new Date();

    for (const entry of this.schedules.values()) {
      if (!entry.active) continue;
      if (!entry.nextRun) continue;
      if (entry.nextRun > now) continue;

      // Overlap prevention
      if (entry.preventOverlap && this.runningJobs.has(entry.name)) {
        // Advance nextRun anyway so we don't re-trigger on the same second
        try {
          entry.nextRun = parseCron(entry.cronExpression).next(entry.nextRun);
        } catch {
          entry.active = false;
        }
        continue;
      }

      await this._fire(entry);
    }
  }

  private async _fire(entry: ScheduledJob<T>): Promise<void> {
    try {
      this.runningJobs.add(entry.name);
      entry.lastRun = new Date();

      await this.queue.add(entry.data as T, entry.options);

      // Advance to next scheduled time
      try {
        const cron = parseCron(entry.cronExpression);
        entry.nextRun = cron.next(entry.lastRun);
      } catch {
        entry.active = false;
      }
    } catch {
      // Re-schedule even on add failure
      try {
        const cron = parseCron(entry.cronExpression);
        entry.nextRun = cron.next();
      } catch {
        entry.active = false;
      }
    } finally {
      this.runningJobs.delete(entry.name);
    }
  }
}
