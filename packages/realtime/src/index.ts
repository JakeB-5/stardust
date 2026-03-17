/**
 * @stardust/realtime - Public API
 *
 * WebSocket server with rooms, presence, and pub/sub channels.
 */

// Types
export type {
  ConnectionId,
  ConnectionMetadata,
  ConnectionState,
  ConnectionInfo,
  ParsedFrame,
  WebSocketServerOptions,
  RoomName,
  RoomInfo,
  PresenceState,
  PresenceInfo,
  PresenceJoinHandler,
  PresenceLeaveHandler,
  PresenceUpdateHandler,
  ChannelName,
  ChannelAuthContext,
  ChannelAuthHandler,
  MessageType,
  ProtocolMessage,
  WsMiddlewareContext,
  WsMiddlewareNext,
  WsMiddlewareHandler,
  AdapterPublishOptions,
  RemoteMessage,
  ServerEvents,
} from './types.js';

// Server
export {
  WebSocketServer,
  buildFrame,
  parseFrames,
  computeAcceptKey,
  WEBSOCKET_VERSION,
} from './server.js';
export type {
  ConnectionHandler,
  MessageHandler,
  CloseHandler,
  ErrorHandler,
} from './server.js';

// Connection
export { Connection } from './connection.js';

// Room
export { RoomManager } from './room.js';

// Presence
export { PresenceTracker } from './presence.js';

// Channel
export { ChannelManager, patternToRegex, isPattern } from './channel.js';

// Protocol
export {
  encodeMessage,
  decodeMessage,
  validateMessage,
  buildAck,
  buildError,
  buildPublish,
  buildSubscribe,
  buildUnsubscribe,
  buildPresence,
  buildPing,
  buildPong,
  generateId,
  ProtocolError,
  PROTOCOL_VERSION,
  MESSAGE_TYPES,
} from './protocol.js';

// Adapter
export {
  MemoryAdapter,
  createMemoryAdapter,
} from './adapter.js';
export type {
  Adapter,
  RemoteMessageHandler,
  RedisAdapterOptions,
} from './adapter.js';

// Middleware
export {
  WsMiddlewarePipeline,
  createAuthMiddleware,
  createRateLimitMiddleware,
  createLoggingMiddleware,
  composeMiddleware,
} from './middleware.js';
export type {
  AuthMiddlewareOptions,
  RateLimitMiddlewareOptions,
  LoggingMiddlewareOptions,
} from './middleware.js';
