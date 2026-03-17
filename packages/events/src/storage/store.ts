/**
 * @stardust/events - EventStoreBackend Interface
 *
 * Defines the contract that all storage backends must implement.
 */

import type {
  EventEnvelope,
  DomainEvent,
  AppendOptions,
  ReadStreamOptions,
  ReadStreamResult,
  ReadAllOptions,
  Snapshot,
} from '../types.js';

// ---------------------------------------------------------------------------
// EventStoreBackend Interface
// ---------------------------------------------------------------------------

/**
 * A pluggable storage backend for the EventStore.
 *
 * Implementations must be safe for concurrent use within a single process.
 */
export interface EventStoreBackend {
  /**
   * Append one or more events to the named stream.
   *
   * @throws OptimisticConcurrencyError if expectedVersion is set and does
   *   not match the stream's current version.
   */
  append<T = unknown>(
    streamId: string,
    events: DomainEvent<T>[],
    options?: AppendOptions,
  ): Promise<EventEnvelope<T>[]>;

  /**
   * Read events from a specific stream.
   */
  readStream<T = unknown>(
    streamId: string,
    options?: ReadStreamOptions,
  ): Promise<ReadStreamResult<T>>;

  /**
   * Read all events across every stream, ordered by global position.
   */
  readAll<T = unknown>(
    options?: ReadAllOptions,
  ): Promise<EventEnvelope<T>[]>;

  /**
   * Subscribe to new events appended to a specific stream.
   * Returns an unsubscribe function.
   */
  subscribeToStream<T = unknown>(
    streamId: string,
    handler: (envelope: EventEnvelope<T>) => void | Promise<void>,
  ): () => void;

  /**
   * Subscribe to all new events appended to any stream.
   * Returns an unsubscribe function.
   */
  subscribeToAll<T = unknown>(
    handler: (envelope: EventEnvelope<T>) => void | Promise<void>,
  ): () => void;

  /**
   * Check whether a stream exists.
   */
  streamExists(streamId: string): Promise<boolean>;

  /**
   * Get the current version (last event's streamVersion) for a stream.
   * Returns -1 if the stream does not exist.
   */
  getStreamVersion(streamId: string): Promise<number>;

  /**
   * Save a snapshot of aggregate state.
   */
  saveSnapshot<TState = unknown>(snapshot: Snapshot<TState>): Promise<void>;

  /**
   * Load the latest snapshot for a stream.
   * Returns undefined if no snapshot exists.
   */
  loadSnapshot<TState = unknown>(streamId: string): Promise<Snapshot<TState> | undefined>;

  /**
   * Delete all events and snapshots (useful for testing).
   */
  clear(): Promise<void>;
}
