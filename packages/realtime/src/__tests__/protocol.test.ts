/**
 * Tests for @stardust/realtime protocol encode/decode/validate
 */

import { describe, it, expect } from 'vitest';
import {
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
  MESSAGE_TYPES,
} from '../protocol.js';
import type { ProtocolMessage } from '../types.js';

// ---------------------------------------------------------------------------
// encodeMessage / decodeMessage round-trips
// ---------------------------------------------------------------------------

describe('encodeMessage / decodeMessage', () => {
  it('round-trips a subscribe message', () => {
    const msg: ProtocolMessage = { type: 'subscribe', channel: 'chat.room1', id: 'abc' };
    const encoded = encodeMessage(msg);
    expect(typeof encoded).toBe('string');
    const decoded = decodeMessage(encoded);
    expect(decoded).toEqual(msg);
  });

  it('round-trips a publish message with nested data', () => {
    const msg: ProtocolMessage = {
      type: 'publish',
      channel: 'events',
      data: { user: 'alice', text: 'hello' },
      id: 'xyz',
    };
    const decoded = decodeMessage(encodeMessage(msg));
    expect(decoded.data).toEqual({ user: 'alice', text: 'hello' });
  });

  it('round-trips a Buffer payload (as string)', () => {
    const raw = Buffer.from(JSON.stringify({ type: 'ping' }));
    const decoded = decodeMessage(raw);
    expect(decoded.type).toBe('ping');
  });

  it('throws ProtocolError on invalid JSON', () => {
    expect(() => decodeMessage('not-json')).toThrow(ProtocolError);
    expect(() => decodeMessage('not-json')).toThrow('INVALID_JSON');
  });

  it('throws ProtocolError on non-object JSON', () => {
    expect(() => decodeMessage('"hello"')).toThrow(ProtocolError);
  });
});

// ---------------------------------------------------------------------------
// validateMessage
// ---------------------------------------------------------------------------

describe('validateMessage', () => {
  it('accepts all known message types', () => {
    for (const type of MESSAGE_TYPES) {
      // Types that require additional fields
      if (type === 'subscribe' || type === 'unsubscribe') {
        expect(() => validateMessage({ type, channel: 'ch' })).not.toThrow();
      } else if (type === 'publish') {
        expect(() => validateMessage({ type, channel: 'ch' })).not.toThrow();
      } else if (type === 'presence') {
        expect(() => validateMessage({ type, room: 'r' })).not.toThrow();
      } else {
        expect(() => validateMessage({ type })).not.toThrow();
      }
    }
  });

  it('throws MISSING_TYPE when type field is absent', () => {
    expect(() => validateMessage({ channel: 'ch' })).toThrow('MISSING_TYPE');
  });

  it('throws UNKNOWN_TYPE for unrecognised type', () => {
    expect(() => validateMessage({ type: 'bogus' })).toThrow('UNKNOWN_TYPE');
  });

  it('throws MISSING_CHANNEL for subscribe without channel', () => {
    expect(() => validateMessage({ type: 'subscribe' })).toThrow('MISSING_CHANNEL');
  });

  it('throws MISSING_CHANNEL for publish without channel', () => {
    expect(() => validateMessage({ type: 'publish' })).toThrow('MISSING_CHANNEL');
  });

  it('throws MISSING_ROOM for presence without room', () => {
    expect(() => validateMessage({ type: 'presence' })).toThrow('MISSING_ROOM');
  });

  it('throws INVALID_ID for non-string id', () => {
    expect(() => validateMessage({ type: 'ping', id: 123 })).toThrow('INVALID_ID');
  });

  it('throws INVALID_ERROR for malformed error field', () => {
    expect(() =>
      validateMessage({ type: 'error', error: 'oops' }),
    ).toThrow('INVALID_ERROR');
  });

  it('accepts optional id, channel, room, data fields', () => {
    const msg = validateMessage({
      type: 'publish',
      channel: 'updates',
      id: 'id-1',
      data: [1, 2, 3],
    });
    expect(msg.id).toBe('id-1');
    expect(msg.data).toEqual([1, 2, 3]);
  });
});

// ---------------------------------------------------------------------------
// Builder helpers
// ---------------------------------------------------------------------------

describe('message builders', () => {
  it('buildAck creates ack with given id and data', () => {
    const msg = buildAck('req-1', { status: 'ok' });
    expect(msg.type).toBe('ack');
    expect(msg.id).toBe('req-1');
    expect(msg.data).toEqual({ status: 'ok' });
  });

  it('buildError creates error with code and message', () => {
    const msg = buildError('NOT_FOUND', 'Channel not found', 'req-2', 'ch');
    expect(msg.type).toBe('error');
    expect(msg.error?.code).toBe('NOT_FOUND');
    expect(msg.error?.message).toBe('Channel not found');
    expect(msg.id).toBe('req-2');
    expect(msg.channel).toBe('ch');
  });

  it('buildPublish assigns auto-id when none provided', () => {
    const msg = buildPublish('ch', { x: 1 });
    expect(msg.type).toBe('publish');
    expect(msg.channel).toBe('ch');
    expect(typeof msg.id).toBe('string');
  });

  it('buildSubscribe / buildUnsubscribe have correct types', () => {
    expect(buildSubscribe('ch').type).toBe('subscribe');
    expect(buildUnsubscribe('ch').type).toBe('unsubscribe');
  });

  it('buildPresence sets room', () => {
    const msg = buildPresence('lobby', { status: 'online' });
    expect(msg.room).toBe('lobby');
    expect(msg.type).toBe('presence');
  });

  it('buildPing / buildPong', () => {
    expect(buildPing().type).toBe('ping');
    expect(buildPong('id-3').type).toBe('pong');
    expect(buildPong('id-3').id).toBe('id-3');
  });

  it('generateId returns unique strings', () => {
    const ids = new Set(Array.from({ length: 100 }, () => generateId()));
    expect(ids.size).toBe(100);
  });
});
