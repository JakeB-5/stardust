/**
 * @stardust/realtime - Types
 *
 * Shared type definitions for the realtime WebSocket package.
 */

import type { IncomingMessage } from 'node:http';

// ---------------------------------------------------------------------------
// Connection types
// ---------------------------------------------------------------------------

export type ConnectionId = string;

export interface ConnectionMetadata {
  userId?: string;
  [key: string]: unknown;
}

export type ConnectionState = 'connecting' | 'open' | 'closing' | 'closed';

export interface ConnectionInfo {
  id: ConnectionId;
  state: ConnectionState;
  metadata: ConnectionMetadata;
  remoteAddress?: string;
  connectedAt: Date;
  lastPingAt?: Date;
  lastPongAt?: Date;
}

// ---------------------------------------------------------------------------
// WebSocket frame types (RFC 6455)
// ---------------------------------------------------------------------------

export const enum Opcode {
  Continuation = 0x0,
  Text = 0x1,
  Binary = 0x2,
  Close = 0x8,
  Ping = 0x9,
  Pong = 0xa,
}

export interface ParsedFrame {
  fin: boolean;
  opcode: Opcode;
  masked: boolean;
  payload: Buffer;
}

// ---------------------------------------------------------------------------
// Server options
// ---------------------------------------------------------------------------

export interface WebSocketServerOptions {
  /** Port to listen on. */
  port?: number;
  /** Host to bind. Default: '0.0.0.0' */
  host?: string;
  /** Path to accept upgrades on. Default: '/' */
  path?: string;
  /** Ping interval in ms. Default: 30000 */
  pingInterval?: number;
  /** Ping timeout in ms. Default: 10000 */
  pingTimeout?: number;
  /** Max message size in bytes. Default: 1MB */
  maxMessageSize?: number;
  /** Backlog for tcp server. Default: 511 */
  backlog?: number;
}

// ---------------------------------------------------------------------------
// Room types
// ---------------------------------------------------------------------------

export type RoomName = string;

export interface RoomInfo {
  name: RoomName;
  memberCount: number;
  createdAt: Date;
}

// ---------------------------------------------------------------------------
// Presence types
// ---------------------------------------------------------------------------

export interface PresenceState {
  [key: string]: unknown;
}

export interface PresenceInfo {
  connectionId: ConnectionId;
  state: PresenceState;
  room: RoomName;
  joinedAt: Date;
  updatedAt: Date;
}

export type PresenceJoinHandler = (info: PresenceInfo) => void;
export type PresenceLeaveHandler = (info: PresenceInfo) => void;
export type PresenceUpdateHandler = (info: PresenceInfo, prevState: PresenceState) => void;

// ---------------------------------------------------------------------------
// Channel types
// ---------------------------------------------------------------------------

export type ChannelName = string;

export interface ChannelAuthContext {
  connectionId: ConnectionId;
  channel: ChannelName;
  metadata: ConnectionMetadata;
}

export type ChannelAuthHandler = (ctx: ChannelAuthContext) => boolean | Promise<boolean>;

// ---------------------------------------------------------------------------
// Protocol message types
// ---------------------------------------------------------------------------

export type MessageType =
  | 'subscribe'
  | 'unsubscribe'
  | 'publish'
  | 'presence'
  | 'presence_join'
  | 'presence_leave'
  | 'presence_update'
  | 'ack'
  | 'error'
  | 'ping'
  | 'pong';

export interface ProtocolMessage {
  type: MessageType;
  id?: string;
  channel?: ChannelName;
  room?: RoomName;
  data?: unknown;
  error?: {
    code: string;
    message: string;
  };
}

// ---------------------------------------------------------------------------
// Middleware types
// ---------------------------------------------------------------------------

export interface WsMiddlewareContext {
  connection: ConnectionInfo;
  message: ProtocolMessage;
  raw: string | Buffer;
}

export type WsMiddlewareNext = () => Promise<void> | void;

export type WsMiddlewareHandler = (
  ctx: WsMiddlewareContext,
  next: WsMiddlewareNext,
) => Promise<void> | void;

// ---------------------------------------------------------------------------
// Adapter types
// ---------------------------------------------------------------------------

export interface AdapterPublishOptions {
  exclude?: ConnectionId[];
}

export interface RemoteMessage {
  channel: ChannelName;
  data: unknown;
  sourceServerId: string;
}

// ---------------------------------------------------------------------------
// Events emitted by WebSocketServer
// ---------------------------------------------------------------------------

export interface ServerEvents {
  listening: (address: { host: string; port: number }) => void;
  close: () => void;
  error: (err: Error) => void;
  connection: (id: ConnectionId, req: IncomingMessage) => void;
  disconnect: (id: ConnectionId, code: number, reason: string) => void;
  message: (id: ConnectionId, data: string | Buffer) => void;
}
