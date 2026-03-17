/**
 * @stardust/events - Event Types and Utilities
 *
 * DomainEvent, EventEnvelope, EventMetadata definitions and helpers.
 */

import type { DomainEvent, EventEnvelope, EventMetadata } from './types.js';

// ---------------------------------------------------------------------------
// Metadata factory
// ---------------------------------------------------------------------------

/**
 * Create a new EventMetadata object with the current timestamp.
 * Additional fields can be merged in.
 */
export function createEventMetadata(
  overrides: Partial<EventMetadata> = {},
): EventMetadata {
  return {
    timestamp: new Date().toISOString(),
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// DomainEvent factory
// ---------------------------------------------------------------------------

/**
 * Create a typed DomainEvent.
 *
 * @example
 * ```ts
 * const evt = createDomainEvent('UserCreated', { id: '1', name: 'Alice' });
 * ```
 */
export function createDomainEvent<T>(
  type: string,
  data: T,
  metadata: Partial<EventMetadata> = {},
): DomainEvent<T> {
  return {
    type,
    data,
    metadata: createEventMetadata(metadata),
  };
}

// ---------------------------------------------------------------------------
// EventEnvelope factory
// ---------------------------------------------------------------------------

/**
 * Wrap a DomainEvent in an EventEnvelope.
 */
export function createEnvelope<T>(
  id: string,
  streamId: string,
  streamVersion: number,
  globalPosition: number,
  event: DomainEvent<T>,
): EventEnvelope<T> {
  return {
    id,
    streamId,
    streamVersion,
    globalPosition,
    event,
    appendedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

/**
 * Serialize a DomainEvent to a plain JSON-compatible object.
 */
export function serializeDomainEvent<T>(event: DomainEvent<T>): Record<string, unknown> {
  return {
    type: event.type,
    data: event.data,
    metadata: event.metadata,
  };
}

/**
 * Deserialize a plain object into a DomainEvent.
 * Performs basic shape validation.
 */
export function deserializeDomainEvent<T = unknown>(raw: Record<string, unknown>): DomainEvent<T> {
  if (typeof raw.type !== 'string') {
    throw new Error('Invalid event: missing or non-string "type" field');
  }
  if (!raw.metadata || typeof raw.metadata !== 'object') {
    throw new Error('Invalid event: missing or non-object "metadata" field');
  }
  return {
    type: raw.type,
    data: raw.data as T,
    metadata: raw.metadata as EventMetadata,
  };
}

/**
 * Serialize an EventEnvelope to a plain JSON-compatible object.
 */
export function serializeEnvelope<T>(envelope: EventEnvelope<T>): Record<string, unknown> {
  return {
    id: envelope.id,
    streamId: envelope.streamId,
    streamVersion: envelope.streamVersion,
    globalPosition: envelope.globalPosition,
    event: serializeDomainEvent(envelope.event),
    appendedAt: envelope.appendedAt,
  };
}

/**
 * Deserialize a plain object into an EventEnvelope.
 */
export function deserializeEnvelope<T = unknown>(raw: Record<string, unknown>): EventEnvelope<T> {
  if (typeof raw.id !== 'string') throw new Error('Invalid envelope: missing "id"');
  if (typeof raw.streamId !== 'string') throw new Error('Invalid envelope: missing "streamId"');
  if (typeof raw.streamVersion !== 'number') throw new Error('Invalid envelope: missing "streamVersion"');
  if (typeof raw.globalPosition !== 'number') throw new Error('Invalid envelope: missing "globalPosition"');
  if (typeof raw.appendedAt !== 'string') throw new Error('Invalid envelope: missing "appendedAt"');
  if (!raw.event || typeof raw.event !== 'object') throw new Error('Invalid envelope: missing "event"');

  return {
    id: raw.id,
    streamId: raw.streamId,
    streamVersion: raw.streamVersion,
    globalPosition: raw.globalPosition,
    event: deserializeDomainEvent<T>(raw.event as Record<string, unknown>),
    appendedAt: raw.appendedAt,
  };
}

// ---------------------------------------------------------------------------
// Utility helpers
// ---------------------------------------------------------------------------

/** Generate a simple UUID-like string (without external dependency). */
export function generateId(): string {
  const hex = () => Math.floor(Math.random() * 0xffff).toString(16).padStart(4, '0');
  return `${hex()}${hex()}-${hex()}-4${hex().slice(1)}-${((Math.random() * 4) | 8).toString(16)}${hex().slice(1)}-${hex()}${hex()}${hex()}`;
}

/** Returns true if the given event name matches the wildcard pattern. */
export function matchesPattern(pattern: string, eventName: string): boolean {
  return buildPatternRegex(pattern).test(eventName);
}

/** Build a RegExp from a glob-style event-name pattern. */
export function buildPatternRegex(pattern: string): RegExp {
  // Escape all regex metacharacters except '*'
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&') // escape regex specials (not *)
    .replace(/\*\*/g, '\x00GLOBSTAR\x00')   // temporarily mark ** (greedy)
    .replace(/\*/g, '[^.]*')               // single * → match one segment (no dots)
    .replace(/\x00GLOBSTAR\x00/g, '.*');   // ** → match anything including dots
  return new RegExp(`^${escaped}$`);
}
