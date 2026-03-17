/**
 * @stardust/queue - Job Class
 *
 * Represents a single unit of work with full lifecycle management.
 */

import type { JobOptions, JobStatus } from './types.js';
import { createBackoff } from './backoff.js';

let _idCounter = 0;

function generateId(): string {
  _idCounter = (_idCounter + 1) % Number.MAX_SAFE_INTEGER;
  return `job_${Date.now()}_${_idCounter}_${Math.random().toString(36).slice(2, 8)}`;
}

// ---------------------------------------------------------------------------
// Job Class
// ---------------------------------------------------------------------------

export class Job<T, R = unknown> {
  // Identity
  readonly id: string;
  readonly name: string;
  readonly data: T;

  // Configuration
  readonly priority: number;
  readonly maxAttempts: number;
  readonly timeout: number | undefined;
  readonly removeOnComplete: boolean;
  readonly removeOnFail: boolean;
  readonly delay: number;
  readonly tags: string[];
  readonly options: JobOptions;

  // Mutable state
  private _status: JobStatus;
  private _progress: number;
  private _logs: string[];
  private _result: R | undefined;
  private _error: Error | undefined;
  private _errorMessage: string | undefined;
  private _errorStack: string | undefined;

  // Retry tracking
  private _attemptsMade: number;

  // Timestamps
  readonly createdAt: Date;
  private _startedAt: Date | undefined;
  private _completedAt: Date | undefined;
  private _failedAt: Date | undefined;
  private _processAfter: Date | undefined;

  // Lock token (set by Worker)
  lockToken: string | undefined;
  lastHeartbeat: Date | undefined;

  constructor(name: string, data: T, options: JobOptions = {}) {
    this.id = generateId();
    this.name = name;
    this.data = data;
    this.options = options;

    this.priority = options.priority ?? 0;
    this.maxAttempts = options.attempts ?? 1;
    this.timeout = options.timeout;
    this.removeOnComplete = options.removeOnComplete ?? false;
    this.removeOnFail = options.removeOnFail ?? false;
    this.delay = options.delay ?? 0;
    this.tags = options.tags ?? [];

    this._status = this.delay > 0 ? 'delayed' : 'waiting';
    this._progress = 0;
    this._logs = [];
    this._attemptsMade = 0;

    this.createdAt = new Date();

    if (this.delay > 0) {
      this._processAfter = new Date(this.createdAt.getTime() + this.delay);
    }
  }

  // -------------------------------------------------------------------------
  // Getters
  // -------------------------------------------------------------------------

  get status(): JobStatus {
    return this._status;
  }

  get attempts(): number {
    return this._attemptsMade;
  }

  get attemptsMade(): number {
    return this._attemptsMade;
  }

  get currentProgress(): number {
    return this._progress;
  }

  get logs(): readonly string[] {
    return this._logs;
  }

  get result(): R | undefined {
    return this._result;
  }

  get error(): Error | undefined {
    return this._error;
  }

  get errorMessage(): string | undefined {
    return this._errorMessage;
  }

  get errorStack(): string | undefined {
    return this._errorStack;
  }

  get startedAt(): Date | undefined {
    return this._startedAt;
  }

  get completedAt(): Date | undefined {
    return this._completedAt;
  }

  get failedAt(): Date | undefined {
    return this._failedAt;
  }

  get processAfter(): Date | undefined {
    return this._processAfter;
  }

  get isReady(): boolean {
    if (this._status === 'delayed' && this._processAfter) {
      return Date.now() >= this._processAfter.getTime();
    }
    return this._status === 'waiting';
  }

  get canRetry(): boolean {
    return this._attemptsMade < this.maxAttempts;
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  /** Update progress (0–100) */
  progress(value: number): void {
    if (value < 0 || value > 100) {
      throw new RangeError(`Progress must be between 0 and 100, got ${value}`);
    }
    this._progress = value;
  }

  /** Append a log message */
  log(message: string): void {
    this._logs.push(`[${new Date().toISOString()}] ${message}`);
  }

  /** Transition to active state */
  moveToActive(lockToken: string): void {
    this._status = 'active';
    this._startedAt = new Date();
    this.lockToken = lockToken;
    this.lastHeartbeat = new Date();
    this._attemptsMade += 1;
  }

  /** Mark as successfully completed */
  moveToCompleted(result: R): void {
    this._status = 'completed';
    this._result = result;
    this._completedAt = new Date();
    this._progress = 100;
    this.lockToken = undefined;
  }

  /** Mark as failed */
  moveToFailed(error: Error | string): void {
    this._status = 'failed';
    this._failedAt = new Date();
    this.lockToken = undefined;

    if (typeof error === 'string') {
      this._errorMessage = error;
      this._error = new Error(error);
    } else {
      this._error = error;
      this._errorMessage = error.message;
      this._errorStack = error.stack;
    }
  }

  /** Re-queue the job for retry */
  retry(): void {
    if (!this.canRetry) {
      throw new Error(`Job ${this.id} has exhausted all ${this.maxAttempts} attempts`);
    }

    // Calculate backoff delay if configured
    let backoffDelay = 0;
    if (this.options.backoff) {
      const strategy = createBackoff(this.options.backoff);
      backoffDelay = strategy.delay(this._attemptsMade);
    }

    if (backoffDelay > 0) {
      this._status = 'delayed';
      this._processAfter = new Date(Date.now() + backoffDelay);
    } else {
      this._status = 'waiting';
      this._processAfter = undefined;
    }

    this._error = undefined;
    this._errorMessage = undefined;
    this.lockToken = undefined;
  }

  /** Move to delayed state */
  moveToDelayed(processAfter: Date): void {
    this._status = 'delayed';
    this._processAfter = processAfter;
    this.lockToken = undefined;
  }

  /** Move to paused state */
  moveToPaused(): void {
    if (this._status === 'waiting' || this._status === 'delayed') {
      this._status = 'paused';
    }
  }

  /** Resume from paused */
  resume(): void {
    if (this._status === 'paused') {
      this._status = 'waiting';
    }
  }

  /** Update heartbeat timestamp */
  heartbeat(): void {
    this.lastHeartbeat = new Date();
  }

  // -------------------------------------------------------------------------
  // Serialisation
  // -------------------------------------------------------------------------

  toJSON(): Record<string, unknown> {
    return {
      id: this.id,
      name: this.name,
      data: this.data,
      status: this._status,
      priority: this.priority,
      progress: this._progress,
      attempts: this._attemptsMade,
      maxAttempts: this.maxAttempts,
      logs: this._logs,
      result: this._result,
      errorMessage: this._errorMessage,
      createdAt: this.createdAt.toISOString(),
      startedAt: this._startedAt?.toISOString(),
      completedAt: this._completedAt?.toISOString(),
      failedAt: this._failedAt?.toISOString(),
      processAfter: this._processAfter?.toISOString(),
      tags: this.tags,
      options: this.options,
    };
  }

  static fromJSON<T, R = unknown>(raw: Record<string, unknown>): Job<T, R> {
    const job = new Job<T, R>(
      raw.name as string,
      raw.data as T,
      raw.options as JobOptions ?? {},
    );

    // Restore mutable state via direct property assignment
    (job as unknown as Record<string, unknown>)['id'] = raw.id;
    (job as unknown as Record<string, unknown>)['_status'] = raw.status;
    (job as unknown as Record<string, unknown>)['_progress'] = raw.progress ?? 0;
    (job as unknown as Record<string, unknown>)['_attemptsMade'] = raw.attempts ?? 0;
    (job as unknown as Record<string, unknown>)['_logs'] = raw.logs ?? [];
    (job as unknown as Record<string, unknown>)['_result'] = raw.result;
    (job as unknown as Record<string, unknown>)['_errorMessage'] = raw.errorMessage;
    (job as unknown as Record<string, unknown>)['createdAt'] = new Date(raw.createdAt as string);

    if (raw.startedAt) {
      (job as unknown as Record<string, unknown>)['_startedAt'] = new Date(raw.startedAt as string);
    }
    if (raw.completedAt) {
      (job as unknown as Record<string, unknown>)['_completedAt'] = new Date(raw.completedAt as string);
    }
    if (raw.failedAt) {
      (job as unknown as Record<string, unknown>)['_failedAt'] = new Date(raw.failedAt as string);
    }
    if (raw.processAfter) {
      (job as unknown as Record<string, unknown>)['_processAfter'] = new Date(raw.processAfter as string);
    }

    return job;
  }
}
