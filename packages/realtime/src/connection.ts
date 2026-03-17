/**
 * @stardust/realtime - Connection
 *
 * Wraps a raw TCP socket as a WebSocket connection with frame-level send/close,
 * metadata storage, backpressure buffering, and binary/text support.
 */

import type { Socket } from 'node:net';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { buildFrame, Opcode } from './server.js';
import type { ConnectionId, ConnectionMetadata, ConnectionState } from './types.js';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_CLOSE_CODE = 1000;
const MAX_BUFFER_SIZE = 256; // max queued frames before dropping

// ---------------------------------------------------------------------------
// Connection
// ---------------------------------------------------------------------------

/**
 * Represents a single WebSocket connection wrapping a raw TCP socket.
 * Handles frame encoding, backpressure buffering, and graceful close.
 */
export class Connection extends EventEmitter {
  /** Unique connection identifier. */
  readonly id: ConnectionId;

  /** Arbitrary metadata attached to this connection (e.g. userId). */
  metadata: ConnectionMetadata = {};

  /** When the connection was established. */
  readonly connectedAt: Date;

  /** Underlying TCP socket. */
  private readonly _socket: Socket;

  /** Current lifecycle state. */
  private _state: ConnectionState = 'open';

  /** Buffered outbound frames for backpressure handling. */
  private readonly _buffer: Buffer[] = [];

  /** Whether the socket is currently draining. */
  private _draining = false;

  /** Timestamp of last ping sent. */
  lastPingAt?: Date;

  /** Timestamp of last pong received. */
  lastPongAt?: Date;

  constructor(socket: Socket, metadata?: ConnectionMetadata) {
    super();
    this.id = randomUUID();
    this._socket = socket;
    this.connectedAt = new Date();
    if (metadata) this.metadata = { ...metadata };

    // Handle drain events for backpressure
    this._socket.on('drain', () => this._flushBuffer());

    // Propagate socket errors
    this._socket.on('error', (err) => {
      this.emit('error', err);
    });

    // Clean up on socket close
    this._socket.on('close', () => {
      this._state = 'closed';
      this.emit('close', 1006, 'Connection reset');
    });
  }

  // -------------------------------------------------------------------------
  // Accessors
  // -------------------------------------------------------------------------

  /** Current state of the connection. */
  get state(): ConnectionState {
    return this._state;
  }

  /** Whether the connection is open and writable. */
  get isOpen(): boolean {
    return this._state === 'open';
  }

  /** Remote IP address of the peer. */
  get remoteAddress(): string | undefined {
    return this._socket.remoteAddress;
  }

  /** Number of frames currently buffered (backpressure). */
  get bufferedFrames(): number {
    return this._buffer.length;
  }

  // -------------------------------------------------------------------------
  // Sending
  // -------------------------------------------------------------------------

  /**
   * Send a text or binary message to the peer.
   * Returns true if written immediately, false if buffered.
   */
  send(data: string | Buffer | Uint8Array): boolean {
    if (!this.isOpen) return false;

    const isBuffer = Buffer.isBuffer(data) || data instanceof Uint8Array;
    const opcode = isBuffer ? Opcode.Binary : Opcode.Text;
    const payload = Buffer.isBuffer(data)
      ? data
      : data instanceof Uint8Array
        ? Buffer.from(data)
        : Buffer.from(data as string, 'utf8');

    const frame = buildFrame(opcode, payload, false);
    return this._writeFrame(frame);
  }

  /**
   * Send a ping frame.
   */
  ping(data?: Buffer): boolean {
    if (!this.isOpen) return false;
    const payload = data ?? Buffer.alloc(0);
    const frame = buildFrame(Opcode.Ping, payload, false);
    this.lastPingAt = new Date();
    return this._writeFrame(frame);
  }

  /**
   * Send a pong frame in response to a ping.
   */
  pong(data?: Buffer): boolean {
    if (!this.isOpen) return false;
    const payload = data ?? Buffer.alloc(0);
    const frame = buildFrame(Opcode.Pong, payload, false);
    return this._writeFrame(frame);
  }

  /**
   * Send a raw pre-built frame.
   */
  sendRaw(frame: Buffer): boolean {
    if (!this.isOpen) return false;
    return this._writeFrame(frame);
  }

  // -------------------------------------------------------------------------
  // Close
  // -------------------------------------------------------------------------

  /**
   * Initiate a graceful close handshake.
   * @param code  WebSocket close code (default 1000).
   * @param reason  Human-readable close reason.
   */
  close(code = DEFAULT_CLOSE_CODE, reason = ''): void {
    if (this._state !== 'open') return;
    this._state = 'closing';

    // Build close frame: 2-byte code + utf-8 reason
    const reasonBuf = Buffer.from(reason, 'utf8');
    const payload = Buffer.allocUnsafe(2 + reasonBuf.length);
    payload.writeUInt16BE(code, 0);
    reasonBuf.copy(payload, 2);

    const frame = buildFrame(Opcode.Close, payload, false);

    // Attempt to flush buffer first, then send close frame
    this._socket.write(frame, () => {
      // After sending close frame, destroy socket
      setTimeout(() => {
        if (!this._socket.destroyed) {
          this._socket.destroy();
        }
      }, 1000);
    });
  }

  /**
   * Forcibly destroy the underlying socket without a close handshake.
   */
  destroy(): void {
    this._state = 'closed';
    if (!this._socket.destroyed) {
      this._socket.destroy();
    }
  }

  // -------------------------------------------------------------------------
  // Backpressure buffering
  // -------------------------------------------------------------------------

  private _writeFrame(frame: Buffer): boolean {
    // If the socket write returns false (high-water mark hit), buffer the frame
    if (this._draining || !this._socket.writable) {
      if (this._buffer.length < MAX_BUFFER_SIZE) {
        this._buffer.push(frame);
      } else {
        this.emit('bufferFull', this._buffer.length);
      }
      return false;
    }

    const flushed = this._socket.write(frame);
    if (!flushed) {
      this._draining = true;
    }
    return flushed;
  }

  private _flushBuffer(): void {
    this._draining = false;

    while (this._buffer.length > 0) {
      const frame = this._buffer.shift()!;
      if (!this._socket.writable) {
        // Socket died mid-drain — discard remaining buffer
        this._buffer.length = 0;
        return;
      }
      const flushed = this._socket.write(frame);
      if (!flushed) {
        // Back to draining
        this._draining = true;
        return;
      }
    }

    this.emit('drain');
  }

  // -------------------------------------------------------------------------
  // Utility
  // -------------------------------------------------------------------------

  /**
   * Return a JSON-serialisable summary of this connection.
   */
  toJSON(): object {
    return {
      id: this.id,
      state: this._state,
      metadata: this.metadata,
      remoteAddress: this.remoteAddress,
      connectedAt: this.connectedAt.toISOString(),
      bufferedFrames: this._buffer.length,
    };
  }
}
