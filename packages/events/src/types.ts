/**
 * @stardust/events - Core Types
 *
 * Shared type definitions used across the events package.
 */

// ---------------------------------------------------------------------------
// Event Handler Types
// ---------------------------------------------------------------------------

/** A synchronous event handler function. */
export type EventHandler<T = unknown> = (data: T) => void;

/** An asynchronous event handler function. */
export type AsyncEventHandler<T = unknown> = (data: T) => Promise<void> | void;

/** A generic event map mapping event names to their data types. */
export type EventMap = Record<string, unknown>;

// ---------------------------------------------------------------------------
// Handler Registration
// ---------------------------------------------------------------------------

/** Priority levels for handler execution order (higher = earlier). */
export enum HandlerPriority {
  LOW = 0,
  NORMAL = 5,
  HIGH = 10,
  CRITICAL = 20,
}

/** Options for registering an event handler. */
export interface HandlerOptions {
  /** Execution priority (higher runs first). Default: NORMAL. */
  priority?: number;
  /** Whether this handler should only fire once. */
  once?: boolean;
  /** Timeout in milliseconds for async handlers. */
  timeout?: number;
}

/** An internal registration record for a handler. */
export interface HandlerRecord<T = unknown> {
  handler: AsyncEventHandler<T>;
  priority: number;
  once: boolean;
  timeout?: number;
  id: symbol;
}

// ---------------------------------------------------------------------------
// Wildcard / Pattern
// ---------------------------------------------------------------------------

/** Describes a compiled event-name pattern for wildcard matching. */
export interface CompiledPattern {
  /** The original glob pattern string (e.g. `user.*`). */
  pattern: string;
  /** Pre-compiled RegExp for matching. */
  regex: RegExp;
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

/** Context passed to each middleware function. */
export interface MiddlewareContext<T = unknown> {
  /** Name of the event being published. */
  eventName: string;
  /** Event data payload. */
  data: T;
  /** Mutable metadata bag that can be enriched by middleware. */
  metadata: Record<string, unknown>;
  /** Whether this event has been cancelled (filtered out). */
  cancelled: boolean;
}

/**
 * An event middleware function.
 * Calls `next()` to continue the chain; may skip calling it to filter.
 */
export type EventMiddleware<T = unknown> = (
  ctx: MiddlewareContext<T>,
  next: () => Promise<void>,
) => Promise<void> | void;

// ---------------------------------------------------------------------------
// Event Sourcing
// ---------------------------------------------------------------------------

/** Metadata attached to every domain event. */
export interface EventMetadata {
  /** ISO-8601 timestamp of when the event occurred. */
  timestamp: string;
  /** Unique ID for tracing a request chain. */
  correlationId?: string;
  /** ID of the event that caused this one. */
  causationId?: string;
  /** ID of the user who triggered this event. */
  userId?: string;
  /** Arbitrary additional metadata. */
  [key: string]: unknown;
}

/** A domain event with type, data, and metadata. */
export interface DomainEvent<T = unknown> {
  /** The event type name (e.g. `UserCreated`). */
  type: string;
  /** The event payload. */
  data: T;
  /** Contextual metadata. */
  metadata: EventMetadata;
}

/** Wraps a DomainEvent with stream and position information. */
export interface EventEnvelope<T = unknown> {
  /** Unique event ID (UUID). */
  id: string;
  /** The stream this event belongs to. */
  streamId: string;
  /** Position within the stream (0-based). */
  streamVersion: number;
  /** Global position across all streams. */
  globalPosition: number;
  /** The wrapped domain event. */
  event: DomainEvent<T>;
  /** When this envelope was appended to the store. */
  appendedAt: string;
}

/** Options for appending events to a stream. */
export interface AppendOptions {
  /**
   * Expected current version of the stream for optimistic concurrency.
   * Use -1 to expect the stream does not exist yet.
   * Omit to skip the check.
   */
  expectedVersion?: number;
}

/** Options for reading from a stream. */
export interface ReadStreamOptions {
  /** Starting version (inclusive). Defaults to 0. */
  fromVersion?: number;
  /** Maximum number of events to read. */
  maxCount?: number;
  /** Read direction. */
  direction?: 'forward' | 'backward';
}

/** Options for reading all events globally. */
export interface ReadAllOptions {
  /** Starting global position (inclusive). Defaults to 0. */
  fromPosition?: number;
  /** Maximum number of events to read. */
  maxCount?: number;
}

/** Result of reading a stream. */
export interface ReadStreamResult<T = unknown> {
  streamId: string;
  events: EventEnvelope<T>[];
  /** Version of the last event in the stream. */
  lastVersion: number;
}

// ---------------------------------------------------------------------------
// Snapshot
// ---------------------------------------------------------------------------

/** A snapshot of aggregate state at a specific version. */
export interface Snapshot<TState = unknown> {
  streamId: string;
  version: number;
  state: TState;
  takenAt: string;
}

// ---------------------------------------------------------------------------
// Aggregate
// ---------------------------------------------------------------------------

/** An aggregate event that includes the name of the event type. */
export interface AggregateEvent<T = unknown> extends DomainEvent<T> {
  /** Aggregate ID that this event belongs to. */
  aggregateId: string;
  /** Version of the aggregate after this event. */
  aggregateVersion: number;
}

// ---------------------------------------------------------------------------
// Channel
// ---------------------------------------------------------------------------

/** Result of a channel select operation. */
export interface SelectResult<T> {
  /** Index of the channel that produced a value. */
  index: number;
  /** The received value. */
  value: T;
}

// ---------------------------------------------------------------------------
// Saga
// ---------------------------------------------------------------------------

/** A single step in a saga. */
export interface SagaStep<TContext = unknown> {
  /** Human-readable name for logging and debugging. */
  name: string;
  /** Execute the step, returning updated context. */
  execute: (ctx: TContext) => Promise<TContext> | TContext;
  /** Roll back this step (compensation action). */
  compensate?: (ctx: TContext) => Promise<void> | void;
  /** Retry count on failure. Defaults to 0. */
  retries?: number;
  /** Timeout in milliseconds. */
  timeout?: number;
}

/** Status of a saga execution. */
export type SagaStatus = 'pending' | 'running' | 'completed' | 'compensating' | 'failed';

/** Tracks the execution state of a saga. */
export interface SagaState<TContext = unknown> {
  status: SagaStatus;
  completedSteps: string[];
  failedStep?: string;
  context: TContext;
  error?: Error;
}

// ---------------------------------------------------------------------------
// Error types
// ---------------------------------------------------------------------------

/** Thrown when optimistic concurrency check fails. */
export class OptimisticConcurrencyError extends Error {
  constructor(
    public readonly streamId: string,
    public readonly expectedVersion: number,
    public readonly actualVersion: number,
  ) {
    super(
      `Optimistic concurrency conflict on stream '${streamId}': ` +
      `expected version ${expectedVersion} but found ${actualVersion}`,
    );
    this.name = 'OptimisticConcurrencyError';
  }
}

/** Thrown when a stream is not found. */
export class StreamNotFoundError extends Error {
  constructor(public readonly streamId: string) {
    super(`Stream '${streamId}' not found`);
    this.name = 'StreamNotFoundError';
  }
}

/** Thrown when a channel is closed. */
export class ChannelClosedError extends Error {
  constructor() {
    super('Cannot send to a closed channel');
    this.name = 'ChannelClosedError';
  }
}

/** Thrown when a handler times out. */
export class HandlerTimeoutError extends Error {
  constructor(
    public readonly eventName: string,
    public readonly timeoutMs: number,
  ) {
    super(`Handler for event '${eventName}' timed out after ${timeoutMs}ms`);
    this.name = 'HandlerTimeoutError';
  }
}

/** Aggregates multiple errors from parallel async handlers. */
export class AggregateHandlerError extends Error {
  constructor(
    public readonly eventName: string,
    public readonly errors: Error[],
  ) {
    super(
      `${errors.length} handler(s) failed for event '${eventName}': ` +
      errors.map((e) => e.message).join('; '),
    );
    this.name = 'AggregateHandlerError';
  }
}

/** Thrown when a saga fails and compensation is attempted. */
export class SagaExecutionError extends Error {
  constructor(
    public readonly stepName: string,
    public readonly cause: Error,
    public readonly compensated: boolean,
  ) {
    super(
      `Saga step '${stepName}' failed: ${cause.message}` +
      (compensated ? ' (compensation completed)' : ' (compensation failed or not attempted)'),
    );
    this.name = 'SagaExecutionError';
    this.stack = cause.stack;
  }
}
