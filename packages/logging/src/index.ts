/**
 * @stardust/logging - Public API
 */

// Types
export * from './types.js';

// Entry
export {
  createLogEntry,
  formatLogEntry,
  serializeError,
  serializeEntry,
} from './entry.js';

// Logger
export { Logger } from './logger.js';

// Factory
export {
  LoggerFactory,
  getDefaultFactory,
  setDefaultFactory,
  createLogger,
  getLogger,
} from './factory.js';

// Context
export {
  withContext,
  getContext,
  getRequestId,
  getCorrelationId,
  setContextValue,
  withoutContext,
  LogContextManager,
} from './context.js';

// Redaction
export { Redactor, redact, DEFAULT_PATTERNS } from './redaction.js';

// Middleware
export { createRequestLogger } from './middleware.js';
export type { IncomingRequest, OutgoingResponse, RequestLogger } from './middleware.js';

// Formatters
export type { Formatter } from './formatters/formatter.js';
export { JsonFormatter } from './formatters/json.js';
export type { JsonFormatterOptions } from './formatters/json.js';
export { TextFormatter } from './formatters/text.js';
export type { TextFormatterOptions } from './formatters/text.js';
export { CompactFormatter } from './formatters/compact.js';
export type { CompactFormatterOptions } from './formatters/compact.js';

// Transports
export { BaseTransport } from './transports/transport.js';
export type { Transport, TransportOptions } from './transports/transport.js';
export { ConsoleTransport } from './transports/console.js';
export type { ConsoleTransportOptions } from './transports/console.js';
export { FileTransport } from './transports/file.js';
export type { FileTransportOptions, RotationStrategy } from './transports/file.js';
export { RotatingFileTransport } from './transports/rotating.js';
export type { RotatingFileTransportOptions } from './transports/rotating.js';
export { MemoryTransport } from './transports/memory.js';
export type { MemoryTransportOptions } from './transports/memory.js';
export { StreamTransport } from './transports/stream.js';
export type { StreamTransportOptions } from './transports/stream.js';
