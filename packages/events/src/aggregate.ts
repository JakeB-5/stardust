/**
 * @stardust/events - Event-Sourced Aggregate Base Class
 *
 * Provides the building blocks for event-sourced aggregates:
 * applying events, tracking uncommitted changes, and reconstructing
 * state from a history of events.
 */

import type { DomainEvent, AggregateEvent, EventEnvelope, Snapshot } from './types.js';
import { createEventMetadata } from './event.js';

// ---------------------------------------------------------------------------
// Aggregate base class
// ---------------------------------------------------------------------------

/**
 * Base class for event-sourced aggregates.
 *
 * Subclasses must implement `when(event)` to mutate state in response to
 * each domain event type.
 *
 * @example
 * ```ts
 * class UserAggregate extends Aggregate<{ name: string; email: string }> {
 *   protected when(event: DomainEvent): void {
 *     if (event.type === 'UserCreated') {
 *       this.state = { name: event.data.name, email: event.data.email };
 *     }
 *   }
 * }
 *
 * const user = new UserAggregate('user-1');
 * user.apply(createDomainEvent('UserCreated', { name: 'Alice', email: 'alice@example.com' }));
 * await user.commit(store);
 * ```
 */
export abstract class Aggregate<TState = unknown> {
  /** Stable identifier for this aggregate instance. */
  readonly id: string;

  /** The current version of the aggregate (last applied event version). */
  private _version = -1;

  /** Events applied since the last commit. */
  private readonly _uncommittedEvents: AggregateEvent[] = [];

  /** Mutable state derived by applying events. */
  protected state: TState = undefined as unknown as TState;

  constructor(id: string) {
    if (!id || id.trim() === '') {
      throw new Error('Aggregate id must be a non-empty string');
    }
    this.id = id;
  }

  // ---------------------------------------------------------------------------
  // Version
  // ---------------------------------------------------------------------------

  /** Current aggregate version (equals version of last applied event, or -1 if new). */
  get version(): number {
    return this._version;
  }

  // ---------------------------------------------------------------------------
  // Apply events
  // ---------------------------------------------------------------------------

  /**
   * Apply a domain event to this aggregate.
   *
   * This records the event as uncommitted and mutates state by calling `when`.
   * The event is stamped with the aggregate id and next version number.
   */
  apply<T = unknown>(event: DomainEvent<T>): this {
    const aggregateVersion = this._version + 1 + this._uncommittedEvents.length;

    const aggregateEvent: AggregateEvent<T> = {
      ...event,
      aggregateId: this.id,
      aggregateVersion,
    };

    this._uncommittedEvents.push(aggregateEvent as AggregateEvent);
    this.when(aggregateEvent as DomainEvent);
    return this;
  }

  /**
   * Reconstruct aggregate state by replaying a history of persisted events.
   * Clears uncommitted events; these are already persisted.
   */
  loadFromHistory(events: Array<DomainEvent | EventEnvelope | AggregateEvent>): this {
    for (const item of events) {
      // Accept both raw DomainEvents and EventEnvelopes
      const event = 'event' in item ? item.event : item;
      const version =
        'aggregateVersion' in event
          ? (event as AggregateEvent).aggregateVersion
          : 'streamVersion' in item
          ? (item as EventEnvelope).streamVersion
          : this._version + 1;

      this.when(event as DomainEvent);
      this._version = version;
    }

    // History is already persisted — clear uncommitted
    this._uncommittedEvents.length = 0;
    return this;
  }

  // ---------------------------------------------------------------------------
  // Uncommitted events
  // ---------------------------------------------------------------------------

  /**
   * Return events applied since the last commit.
   */
  getUncommittedEvents(): ReadonlyArray<AggregateEvent> {
    return [...this._uncommittedEvents];
  }

  /**
   * Mark all currently uncommitted events as committed, advancing the version.
   * Call this after successfully persisting events to the store.
   */
  markCommitted(): this {
    for (const event of this._uncommittedEvents) {
      this._version = event.aggregateVersion;
    }
    this._uncommittedEvents.length = 0;
    return this;
  }

  /**
   * Persist uncommitted events to the provided store-like interface and mark
   * them as committed.
   *
   * The store must expose an `append(streamId, events, options?)` method —
   * compatible with `EventStore`.
   */
  async commit(store: {
    append(
      streamId: string,
      events: DomainEvent[],
      options?: { expectedVersion?: number },
    ): Promise<unknown>;
  }): Promise<this> {
    if (this._uncommittedEvents.length === 0) return this;

    await store.append(
      this.id,
      [...this._uncommittedEvents],
      { expectedVersion: this._version },
    );

    this.markCommitted();
    return this;
  }

  // ---------------------------------------------------------------------------
  // Snapshot support
  // ---------------------------------------------------------------------------

  /**
   * Create a snapshot of the current aggregate state.
   */
  takeSnapshot(): Snapshot<TState> {
    return {
      streamId: this.id,
      version: this._version,
      state: this.state,
      takenAt: new Date().toISOString(),
    };
  }

  /**
   * Restore state from a snapshot. After this, you should load only events
   * with version > snapshot.version.
   */
  restoreFromSnapshot(snapshot: Snapshot<TState>): this {
    this.state = snapshot.state;
    this._version = snapshot.version;
    this._uncommittedEvents.length = 0;
    return this;
  }

  // ---------------------------------------------------------------------------
  // Abstract: subclass state mutation
  // ---------------------------------------------------------------------------

  /**
   * Apply a single domain event to mutate aggregate state.
   * Called both when applying new events and replaying history.
   *
   * Subclasses must implement this as a pure mutation (no side effects).
   */
  protected abstract when(event: DomainEvent): void;

  // ---------------------------------------------------------------------------
  // Helpers for subclasses
  // ---------------------------------------------------------------------------

  /**
   * Convenience: create a DomainEvent with current aggregate metadata.
   */
  protected createEvent<T>(
    type: string,
    data: T,
    metadataOverrides: Record<string, unknown> = {},
  ): DomainEvent<T> {
    return {
      type,
      data,
      metadata: createEventMetadata({
        causationId: undefined,
        correlationId: undefined,
        ...metadataOverrides,
      }),
    };
  }
}
