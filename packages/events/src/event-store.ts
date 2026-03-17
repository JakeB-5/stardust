/**
 * @stardust/events - EventStore
 *
 * High-level event sourcing store built on top of an EventStoreBackend.
 * Provides append, read, subscribe, and snapshot operations.
 */

import type {
  DomainEvent,
  EventEnvelope,
  AppendOptions,
  ReadStreamOptions,
  ReadStreamResult,
  ReadAllOptions,
  Snapshot,
} from './types.js';
import { OptimisticConcurrencyError, StreamNotFoundError } from './types.js';
import type { EventStoreBackend } from './storage/store.js';
import { MemoryEventStoreBackend } from './storage/memory.js';

export { OptimisticConcurrencyError, StreamNotFoundError };

// ---------------------------------------------------------------------------
// EventStore
// ---------------------------------------------------------------------------

/**
 * A high-level event sourcing store.
 *
 * Delegates persistence to a pluggable `EventStoreBackend`. Defaults to the
 * in-memory backend if none is provided.
 *
 * @example
 * ```ts
 * const store = new EventStore();
 * await store.append('user-1', [createDomainEvent('UserCreated', { id: '1' })]);
 * const { events } = await store.read('user-1');
 * ```
 */
export class EventStore {
  private readonly backend: EventStoreBackend;

  constructor(backend?: EventStoreBackend) {
    this.backend = backend ?? new MemoryEventStoreBackend();
  }

  // ---------------------------------------------------------------------------
  // Write
  // ---------------------------------------------------------------------------

  /**
   * Append one or more events to the named stream.
   *
   * @param streamId      - The stream to write to.
   * @param events        - Domain events to append.
   * @param options       - Optional append options (expectedVersion for OCC).
   * @returns             Appended event envelopes with assigned positions.
   *
   * @throws OptimisticConcurrencyError if expectedVersion is set and mismatches.
   */
  async append<T = unknown>(
    streamId: string,
    events: DomainEvent<T>[],
    options: AppendOptions = {},
  ): Promise<EventEnvelope<T>[]> {
    if (!streamId || streamId.trim() === '') {
      throw new Error('streamId must be a non-empty string');
    }
    if (events.length === 0) return [];
    return this.backend.append(streamId, events, options);
  }

  // ---------------------------------------------------------------------------
  // Read
  // ---------------------------------------------------------------------------

  /**
   * Read events from a specific stream.
   *
   * @param streamId     - The stream to read from.
   * @param fromVersion  - Start reading from this version (inclusive). Defaults to 0.
   */
  async read<T = unknown>(
    streamId: string,
    fromVersion?: number,
  ): Promise<ReadStreamResult<T>> {
    return this.backend.readStream<T>(streamId, { fromVersion });
  }

  /**
   * Read events from a stream with full options.
   */
  async readStream<T = unknown>(
    streamId: string,
    options?: ReadStreamOptions,
  ): Promise<ReadStreamResult<T>> {
    return this.backend.readStream<T>(streamId, options);
  }

  /**
   * Read all events across every stream, ordered by global position.
   */
  async readAll<T = unknown>(options?: ReadAllOptions): Promise<EventEnvelope<T>[]> {
    return this.backend.readAll<T>(options);
  }

  /**
   * Read all events from a stream and throw if the stream does not exist.
   */
  async readRequired<T = unknown>(
    streamId: string,
    fromVersion?: number,
  ): Promise<ReadStreamResult<T>> {
    const exists = await this.backend.streamExists(streamId);
    if (!exists) throw new StreamNotFoundError(streamId);
    return this.backend.readStream<T>(streamId, { fromVersion });
  }

  // ---------------------------------------------------------------------------
  // Subscribe
  // ---------------------------------------------------------------------------

  /**
   * Subscribe to new events appended to a specific stream.
   * The handler is called for every new event after subscription.
   *
   * @returns An unsubscribe function.
   */
  subscribe<T = unknown>(
    streamId: string,
    handler: (envelope: EventEnvelope<T>) => void | Promise<void>,
  ): () => void {
    return this.backend.subscribeToStream<T>(streamId, handler);
  }

  /**
   * Subscribe to all new events from any stream.
   *
   * @returns An unsubscribe function.
   */
  subscribeAll<T = unknown>(
    handler: (envelope: EventEnvelope<T>) => void | Promise<void>,
  ): () => void {
    return this.backend.subscribeToAll<T>(handler);
  }

  // ---------------------------------------------------------------------------
  // Snapshots
  // ---------------------------------------------------------------------------

  /**
   * Save an aggregate snapshot for efficient reconstruction.
   */
  async saveSnapshot<TState = unknown>(snapshot: Snapshot<TState>): Promise<void> {
    return this.backend.saveSnapshot(snapshot);
  }

  /**
   * Load the latest snapshot for a stream, if one exists.
   */
  async loadSnapshot<TState = unknown>(
    streamId: string,
  ): Promise<Snapshot<TState> | undefined> {
    return this.backend.loadSnapshot<TState>(streamId);
  }

  // ---------------------------------------------------------------------------
  // Metadata
  // ---------------------------------------------------------------------------

  /**
   * Check whether a stream exists.
   */
  async streamExists(streamId: string): Promise<boolean> {
    return this.backend.streamExists(streamId);
  }

  /**
   * Get the current version of a stream.
   * Returns -1 if the stream does not exist.
   */
  async getStreamVersion(streamId: string): Promise<number> {
    return this.backend.getStreamVersion(streamId);
  }

  // ---------------------------------------------------------------------------
  // Maintenance
  // ---------------------------------------------------------------------------

  /**
   * Clear all stored events and snapshots.
   * Useful in tests.
   */
  async clear(): Promise<void> {
    return this.backend.clear();
  }
}
