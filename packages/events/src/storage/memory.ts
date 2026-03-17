/**
 * @stardust/events - In-Memory Event Store Backend
 *
 * A non-persistent backend suitable for testing and development.
 * All events are held in memory and lost on process restart.
 */

import type {
  DomainEvent,
  EventEnvelope,
  AppendOptions,
  ReadStreamOptions,
  ReadStreamResult,
  ReadAllOptions,
  Snapshot,
} from '../types.js';
import { OptimisticConcurrencyError } from '../types.js';
import { createEnvelope, generateId } from '../event.js';
import type { EventStoreBackend } from './store.js';

// ---------------------------------------------------------------------------
// Stream record stored in memory
// ---------------------------------------------------------------------------

interface StreamRecord {
  streamId: string;
  events: EventEnvelope[];
}

// ---------------------------------------------------------------------------
// MemoryEventStoreBackend
// ---------------------------------------------------------------------------

/**
 * An in-memory implementation of EventStoreBackend.
 *
 * Thread-safety note: JavaScript is single-threaded, so no explicit locking
 * is required. Async methods are kept async for interface compatibility.
 */
export class MemoryEventStoreBackend implements EventStoreBackend {
  /** Map from streamId → StreamRecord */
  private readonly streams = new Map<string, StreamRecord>();

  /** Global ordered list of all envelopes (all streams). */
  private readonly globalLog: EventEnvelope[] = [];

  /** Global position counter. */
  private globalPosition = 0;

  /** Per-stream subscriptions: streamId → set of handlers. */
  private readonly streamSubscriptions = new Map<
    string,
    Set<(envelope: EventEnvelope) => void | Promise<void>>
  >();

  /** Global subscriptions. */
  private readonly globalSubscriptions = new Set<
    (envelope: EventEnvelope) => void | Promise<void>
  >();

  /** Snapshots: streamId → latest snapshot. */
  private readonly snapshots = new Map<string, Snapshot>();

  // -------------------------------------------------------------------------
  // append
  // -------------------------------------------------------------------------

  async append<T = unknown>(
    streamId: string,
    events: DomainEvent<T>[],
    options: AppendOptions = {},
  ): Promise<EventEnvelope<T>[]> {
    if (events.length === 0) return [];

    let stream = this.streams.get(streamId);
    const currentVersion = stream ? stream.events.length - 1 : -1;

    // Optimistic concurrency check
    if (options.expectedVersion !== undefined) {
      if (currentVersion !== options.expectedVersion) {
        throw new OptimisticConcurrencyError(
          streamId,
          options.expectedVersion,
          currentVersion,
        );
      }
    }

    if (!stream) {
      stream = { streamId, events: [] };
      this.streams.set(streamId, stream);
    }

    const appended: EventEnvelope<T>[] = [];

    for (const event of events) {
      const streamVersion = stream.events.length;
      const pos = this.globalPosition++;

      const envelope = createEnvelope<T>(
        generateId(),
        streamId,
        streamVersion,
        pos,
        event,
      );

      // Type cast: we know T matches at runtime
      (stream.events as EventEnvelope<T>[]).push(envelope);
      this.globalLog.push(envelope as EventEnvelope);
      appended.push(envelope);
    }

    // Notify stream subscribers
    this._notifyStream(streamId, appended);
    // Notify global subscribers
    this._notifyGlobal(appended);

    return appended;
  }

  // -------------------------------------------------------------------------
  // readStream
  // -------------------------------------------------------------------------

  async readStream<T = unknown>(
    streamId: string,
    options: ReadStreamOptions = {},
  ): Promise<ReadStreamResult<T>> {
    const stream = this.streams.get(streamId);

    if (!stream) {
      return {
        streamId,
        events: [],
        lastVersion: -1,
      };
    }

    const fromVersion = options.fromVersion ?? 0;
    const direction = options.direction ?? 'forward';

    let events = (stream.events as EventEnvelope<T>[]).filter(
      (e) => e.streamVersion >= fromVersion,
    );

    if (direction === 'backward') {
      events = [...events].reverse();
    }

    if (options.maxCount !== undefined) {
      events = events.slice(0, options.maxCount);
    }

    const lastVersion = stream.events.length > 0
      ? stream.events[stream.events.length - 1].streamVersion
      : -1;

    return { streamId, events, lastVersion };
  }

  // -------------------------------------------------------------------------
  // readAll
  // -------------------------------------------------------------------------

  async readAll<T = unknown>(options: ReadAllOptions = {}): Promise<EventEnvelope<T>[]> {
    const fromPosition = options.fromPosition ?? 0;

    let events = (this.globalLog as EventEnvelope<T>[]).filter(
      (e) => e.globalPosition >= fromPosition,
    );

    if (options.maxCount !== undefined) {
      events = events.slice(0, options.maxCount);
    }

    return events;
  }

  // -------------------------------------------------------------------------
  // Subscriptions
  // -------------------------------------------------------------------------

  subscribeToStream<T = unknown>(
    streamId: string,
    handler: (envelope: EventEnvelope<T>) => void | Promise<void>,
  ): () => void {
    let handlers = this.streamSubscriptions.get(streamId);
    if (!handlers) {
      handlers = new Set();
      this.streamSubscriptions.set(streamId, handlers);
    }
    const typedHandler = handler as (envelope: EventEnvelope) => void | Promise<void>;
    handlers.add(typedHandler);

    return () => {
      handlers!.delete(typedHandler);
      if (handlers!.size === 0) {
        this.streamSubscriptions.delete(streamId);
      }
    };
  }

  subscribeToAll<T = unknown>(
    handler: (envelope: EventEnvelope<T>) => void | Promise<void>,
  ): () => void {
    const typedHandler = handler as (envelope: EventEnvelope) => void | Promise<void>;
    this.globalSubscriptions.add(typedHandler);
    return () => {
      this.globalSubscriptions.delete(typedHandler);
    };
  }

  // -------------------------------------------------------------------------
  // Metadata queries
  // -------------------------------------------------------------------------

  async streamExists(streamId: string): Promise<boolean> {
    return this.streams.has(streamId);
  }

  async getStreamVersion(streamId: string): Promise<number> {
    const stream = this.streams.get(streamId);
    if (!stream || stream.events.length === 0) return -1;
    return stream.events[stream.events.length - 1].streamVersion;
  }

  // -------------------------------------------------------------------------
  // Snapshots
  // -------------------------------------------------------------------------

  async saveSnapshot<TState = unknown>(snapshot: Snapshot<TState>): Promise<void> {
    this.snapshots.set(snapshot.streamId, snapshot as Snapshot);
  }

  async loadSnapshot<TState = unknown>(
    streamId: string,
  ): Promise<Snapshot<TState> | undefined> {
    return this.snapshots.get(streamId) as Snapshot<TState> | undefined;
  }

  // -------------------------------------------------------------------------
  // Maintenance
  // -------------------------------------------------------------------------

  async clear(): Promise<void> {
    this.streams.clear();
    this.globalLog.splice(0);
    this.globalPosition = 0;
    this.snapshots.clear();
    // Keep subscriptions – callers manage their own lifecycle
  }

  // -------------------------------------------------------------------------
  // Private notification helpers
  // -------------------------------------------------------------------------

  private _notifyStream(streamId: string, envelopes: EventEnvelope[]): void {
    const handlers = this.streamSubscriptions.get(streamId);
    if (!handlers) return;
    for (const envelope of envelopes) {
      for (const handler of handlers) {
        // Fire-and-forget; errors are the handler's responsibility
        Promise.resolve(handler(envelope)).catch(() => {
          // Swallow to avoid crashing the append operation
        });
      }
    }
  }

  private _notifyGlobal(envelopes: EventEnvelope[]): void {
    for (const envelope of envelopes) {
      for (const handler of this.globalSubscriptions) {
        Promise.resolve(handler(envelope)).catch(() => {
          // Swallow to avoid crashing the append operation
        });
      }
    }
  }
}
