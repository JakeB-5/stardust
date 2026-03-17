/**
 * @stardust/realtime - Protocol
 *
 * Defines the message wire format, encode/decode helpers, message validation,
 * and request-response correlation via unique message IDs.
 */

import { randomUUID } from 'node:crypto';
import type { ProtocolMessage, MessageType, ChannelName, RoomName } from './types.js';

// ---------------------------------------------------------------------------
// Re-export for consumers
// ---------------------------------------------------------------------------

export type { ProtocolMessage };

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export const PROTOCOL_VERSION = '1';

export const MESSAGE_TYPES = new Set<MessageType>([
  'subscribe',
  'unsubscribe',
  'publish',
  'presence',
  'presence_join',
  'presence_leave',
  'presence_update',
  'ack',
  'error',
  'ping',
  'pong',
]);

// ---------------------------------------------------------------------------
// Encoding
// ---------------------------------------------------------------------------

/**
 * Encode a ProtocolMessage to a JSON string ready for wire transport.
 */
export function encodeMessage(msg: ProtocolMessage): string {
  return JSON.stringify(msg);
}

/**
 * Decode a raw string or Buffer into a ProtocolMessage.
 * Throws a ProtocolError if the payload cannot be parsed or fails validation.
 */
export function decodeMessage(raw: string | Buffer): ProtocolMessage {
  const str = Buffer.isBuffer(raw) ? raw.toString('utf8') : raw;

  let parsed: unknown;
  try {
    parsed = JSON.parse(str);
  } catch {
    throw new ProtocolError('INVALID_JSON: Invalid JSON payload', 'INVALID_JSON');
  }

  return validateMessage(parsed);
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/**
 * Validate that a parsed value matches the ProtocolMessage shape.
 * Returns a typed ProtocolMessage or throws a ProtocolError.
 */
export function validateMessage(raw: unknown): ProtocolMessage {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new ProtocolError('Message must be a JSON object', 'INVALID_SHAPE');
  }

  const obj = raw as Record<string, unknown>;

  if (typeof obj['type'] !== 'string') {
    throw new ProtocolError('MISSING_TYPE: Message must have a string "type" field', 'MISSING_TYPE');
  }

  const type = obj['type'] as string;
  if (!MESSAGE_TYPES.has(type as MessageType)) {
    throw new ProtocolError(`UNKNOWN_TYPE: Unknown message type: "${type}"`, 'UNKNOWN_TYPE');
  }

  const msg: ProtocolMessage = { type: type as MessageType };

  // Optional fields with type assertions
  if (obj['id'] !== undefined) {
    if (typeof obj['id'] !== 'string') {
      throw new ProtocolError('INVALID_ID: "id" must be a string', 'INVALID_ID');
    }
    msg.id = obj['id'];
  }

  if (obj['channel'] !== undefined) {
    if (typeof obj['channel'] !== 'string') {
      throw new ProtocolError('INVALID_CHANNEL: "channel" must be a string', 'INVALID_CHANNEL');
    }
    msg.channel = obj['channel'] as ChannelName;
  }

  if (obj['room'] !== undefined) {
    if (typeof obj['room'] !== 'string') {
      throw new ProtocolError('INVALID_ROOM: "room" must be a string', 'INVALID_ROOM');
    }
    msg.room = obj['room'] as RoomName;
  }

  if (obj['data'] !== undefined) {
    msg.data = obj['data'];
  }

  if (obj['error'] !== undefined) {
    const err = obj['error'];
    if (
      typeof err !== 'object' ||
      err === null ||
      typeof (err as Record<string, unknown>)['code'] !== 'string' ||
      typeof (err as Record<string, unknown>)['message'] !== 'string'
    ) {
      throw new ProtocolError('INVALID_ERROR: "error" must have string "code" and "message"', 'INVALID_ERROR');
    }
    msg.error = {
      code: (err as Record<string, unknown>)['code'] as string,
      message: (err as Record<string, unknown>)['message'] as string,
    };
  }

  // Per-type required field checks
  switch (msg.type) {
    case 'subscribe':
    case 'unsubscribe':
      if (!msg.channel) {
        throw new ProtocolError(`MISSING_CHANNEL: "${msg.type}" requires a "channel" field`, 'MISSING_CHANNEL');
      }
      break;

    case 'publish':
      if (!msg.channel) {
        throw new ProtocolError('MISSING_CHANNEL: "publish" requires a "channel" field', 'MISSING_CHANNEL');
      }
      break;

    case 'presence':
      if (!msg.room) {
        throw new ProtocolError('MISSING_ROOM: "presence" requires a "room" field', 'MISSING_ROOM');
      }
      break;

    default:
      // Other types have no extra required fields
      break;
  }

  return msg;
}

// ---------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------

/**
 * Build an ACK message for a given request ID.
 */
export function buildAck(id: string, data?: unknown): ProtocolMessage {
  return { type: 'ack', id, data };
}

/**
 * Build an error message.
 */
export function buildError(
  code: string,
  message: string,
  id?: string,
  channel?: ChannelName,
): ProtocolMessage {
  const msg: ProtocolMessage = { type: 'error', error: { code, message } };
  if (id) msg.id = id;
  if (channel) msg.channel = channel;
  return msg;
}

/**
 * Build a publish message.
 */
export function buildPublish(channel: ChannelName, data: unknown, id?: string): ProtocolMessage {
  return { type: 'publish', channel, data, id: id ?? generateId() };
}

/**
 * Build a subscribe message.
 */
export function buildSubscribe(channel: ChannelName, id?: string): ProtocolMessage {
  return { type: 'subscribe', channel, id: id ?? generateId() };
}

/**
 * Build an unsubscribe message.
 */
export function buildUnsubscribe(channel: ChannelName, id?: string): ProtocolMessage {
  return { type: 'unsubscribe', channel, id: id ?? generateId() };
}

/**
 * Build a presence message.
 */
export function buildPresence(room: RoomName, data: unknown, id?: string): ProtocolMessage {
  return { type: 'presence', room, data, id: id ?? generateId() };
}

/**
 * Build a ping message.
 */
export function buildPing(id?: string): ProtocolMessage {
  return { type: 'ping', id: id ?? generateId() };
}

/**
 * Build a pong message.
 */
export function buildPong(id?: string): ProtocolMessage {
  return { type: 'pong', id };
}

// ---------------------------------------------------------------------------
// Request-Response correlation
// ---------------------------------------------------------------------------

/**
 * Generate a unique message correlation ID.
 */
export function generateId(): string {
  return randomUUID();
}

// ---------------------------------------------------------------------------
// ProtocolError
// ---------------------------------------------------------------------------

export class ProtocolError extends Error {
  readonly code: string;

  constructor(message: string, code = 'PROTOCOL_ERROR') {
    super(message);
    this.name = 'ProtocolError';
    this.code = code;

    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}
