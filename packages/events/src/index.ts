/**
 * @stardust/events
 *
 * Event bus with pub/sub, event sourcing, and async handlers.
 * Re-exports all public APIs.
 */

// Types
export type {
  EventMap,
  EventHandler,
  AsyncEventHandler,
  HandlerOptions,
  HandlerRecord,
  CompiledPattern,
  MiddlewareContext,
  EventMiddleware,
  EventMetadata,
  DomainEvent,
  EventEnvelope,
  AppendOptions,
  ReadStreamOptions,
  ReadStreamResult,
  ReadAllOptions,
  AggregateEvent,
  SelectResult,
  SagaStep,
  SagaState,
  SagaStatus,
  Snapshot,
} from './types.js';

export {
  HandlerPriority,
  OptimisticConcurrencyError,
  StreamNotFoundError,
  ChannelClosedError,
  HandlerTimeoutError,
  AggregateHandlerError,
  SagaExecutionError,
} from './types.js';

// Event helpers
export {
  createEventMetadata,
  createDomainEvent,
  createEnvelope,
  serializeDomainEvent,
  deserializeDomainEvent,
  serializeEnvelope,
  deserializeEnvelope,
  generateId,
  matchesPattern,
  buildPatternRegex,
} from './event.js';

// TypedEventEmitter
export { TypedEventEmitter } from './emitter.js';

// EventBus
export { EventBus, createEventBus } from './bus.js';

// AsyncEventEmitter
export { AsyncEventEmitter } from './async-emitter.js';

// EventStore
export { EventStore } from './event-store.js';

// Aggregate
export { Aggregate } from './aggregate.js';

// Middleware
export {
  MiddlewarePipeline,
  runMiddlewarePipeline,
  loggingMiddleware,
  validationMiddleware,
  retryMiddleware,
  deduplicationMiddleware,
  enrichmentMiddleware,
  timeoutMiddleware,
  errorBoundaryMiddleware,
} from './middleware.js';

// Channel
export {
  Channel,
  select,
  makeChannel,
  channelFrom,
} from './channel.js';

// Saga
export { Saga, createSaga } from './saga.js';

// Storage backends
export type { EventStoreBackend } from './storage/store.js';
export { MemoryEventStoreBackend } from './storage/memory.js';
