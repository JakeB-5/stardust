/**
 * @stardust/queue - Type Definitions
 */

// ---------------------------------------------------------------------------
// Job Status
// ---------------------------------------------------------------------------

export type JobStatus =
  | 'waiting'
  | 'active'
  | 'completed'
  | 'failed'
  | 'delayed'
  | 'paused';

// ---------------------------------------------------------------------------
// Backoff
// ---------------------------------------------------------------------------

export type BackoffType = 'fixed' | 'exponential' | 'linear' | 'custom';

export interface BackoffOptions {
  type: BackoffType;
  delay?: number;
  initialDelay?: number;
  maxDelay?: number;
  factor?: number;
  jitter?: boolean;
  customFn?: (attempts: number) => number;
}

// ---------------------------------------------------------------------------
// Job Options
// ---------------------------------------------------------------------------

export interface JobOptions {
  /** Job name / type identifier */
  name?: string;
  /** Higher number = higher priority (processed first) */
  priority?: number;
  /** Milliseconds to delay before the job becomes active */
  delay?: number;
  /** Maximum number of attempts including the first */
  attempts?: number;
  /** Backoff strategy for retries */
  backoff?: BackoffOptions;
  /** Milliseconds before the job times out */
  timeout?: number;
  /** Remove from store on successful completion */
  removeOnComplete?: boolean;
  /** Remove from store on failure */
  removeOnFail?: boolean;
  /** Arbitrary tags for filtering */
  tags?: string[];
}

// ---------------------------------------------------------------------------
// Bulk Job Input
// ---------------------------------------------------------------------------

export interface BulkJobInput<T> {
  data: T;
  options?: JobOptions;
}

// ---------------------------------------------------------------------------
// Job Handler
// ---------------------------------------------------------------------------

export type JobHandler<T, R = unknown> = (job: JobLike<T>) => Promise<R>;

/** Minimal job surface exposed to handlers */
export interface JobLike<T> {
  id: string;
  name: string;
  data: T;
  attemptsMade: number;
  maxAttempts: number;
  progress(value: number): void;
  log(message: string): void;
}

// ---------------------------------------------------------------------------
// Queue Events
// ---------------------------------------------------------------------------

export interface QueueEvents<T> {
  'job:added': (job: { id: string; name: string; data: T }) => void;
  'job:active': (job: { id: string; name: string }) => void;
  'job:completed': (job: { id: string; name: string; result: unknown }) => void;
  'job:failed': (job: { id: string; name: string; error: Error }) => void;
  'job:delayed': (job: { id: string; name: string; delay: number }) => void;
  'job:stalled': (job: { id: string; name: string }) => void;
  'queue:paused': () => void;
  'queue:resumed': () => void;
  'queue:drained': () => void;
}

// ---------------------------------------------------------------------------
// Worker Events
// ---------------------------------------------------------------------------

export interface WorkerEvents {
  active: (jobId: string) => void;
  completed: (jobId: string, result: unknown) => void;
  failed: (jobId: string, error: Error) => void;
  error: (error: Error) => void;
  stalled: (jobId: string) => void;
  drained: () => void;
  paused: () => void;
  resumed: () => void;
}

// ---------------------------------------------------------------------------
// Worker Options
// ---------------------------------------------------------------------------

export interface WorkerOptions {
  /** Number of jobs to process in parallel */
  concurrency?: number;
  /** Milliseconds between polling for new jobs */
  pollInterval?: number;
  /** Milliseconds between heartbeat updates for active jobs */
  heartbeatInterval?: number;
  /** Milliseconds before an active job with no heartbeat is considered stalled */
  stalledTimeout?: number;
  /** Lock duration in milliseconds */
  lockDuration?: number;
}

// ---------------------------------------------------------------------------
// Scheduler
// ---------------------------------------------------------------------------

export interface ScheduledJob<T = unknown> {
  name: string;
  cronExpression: string;
  data: T;
  options?: JobOptions;
  timezone?: string;
  immediate?: boolean;
  preventOverlap?: boolean;
  lastRun?: Date;
  nextRun?: Date;
  active?: boolean;
}

// ---------------------------------------------------------------------------
// Rate Limiter
// ---------------------------------------------------------------------------

export interface RateLimiterOptions {
  /** Max jobs per window */
  max: number;
  /** Window duration in milliseconds */
  duration: number;
  /** Group key extractor */
  keyFn?: (jobName: string) => string;
}

// ---------------------------------------------------------------------------
// Queue Store
// ---------------------------------------------------------------------------

export interface QueueStoreOptions {
  name: string;
}

// ---------------------------------------------------------------------------
// Dead Letter Queue Item
// ---------------------------------------------------------------------------

export interface DeadLetterItem<T = unknown> {
  jobId: string;
  name: string;
  data: T;
  error: string;
  errorStack?: string;
  attempts: number;
  failedAt: Date;
  originalQueuedAt: Date;
}
