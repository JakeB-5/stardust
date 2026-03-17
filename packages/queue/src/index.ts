/**
 * @stardust/queue
 *
 * Job queue system with scheduling, retries, and dead letter queues.
 */

// Core classes
export { Queue } from './queue.js';
export type { QueueOptions } from './queue.js';

export { Job } from './job.js';

export { Worker } from './worker.js';

export { Scheduler } from './scheduler.js';
export type { SchedulerOptions } from './scheduler.js';

// Cron
export { CronExpression, parseCron } from './cron.js';

// Backoff
export {
  FixedBackoff,
  ExponentialBackoff,
  LinearBackoff,
  CustomBackoff,
  createBackoff,
} from './backoff.js';
export type {
  BackoffStrategy,
  FixedBackoffOptions,
  ExponentialBackoffOptions,
  LinearBackoffOptions,
  CustomBackoffOptions,
} from './backoff.js';

// Dead Letter Queue
export { DeadLetterQueue } from './dead-letter.js';

// Rate Limiter
export { QueueRateLimiter } from './rate-limiter.js';

// Storage
export type { QueueStore } from './storage/store.js';
export { MemoryQueueStore } from './storage/memory.js';
export { FilesystemQueueStore } from './storage/filesystem.js';
export type { FilesystemQueueStoreOptions } from './storage/filesystem.js';

// Types
export type {
  JobStatus,
  BackoffType,
  BackoffOptions,
  JobOptions,
  BulkJobInput,
  JobHandler,
  JobLike,
  QueueEvents,
  WorkerEvents,
  WorkerOptions,
  ScheduledJob,
  RateLimiterOptions,
  QueueStoreOptions,
  DeadLetterItem,
} from './types.js';
