/**
 * @stardust/realtime - WebSocketServer
 *
 * Pure-Node.js WebSocket server implementing RFC 6455:
 *  - HTTP upgrade + handshake (SHA-1 / base64 accept key)
 *  - Frame parsing and construction (text, binary, ping, pong, close)
 *  - Connection tracking, ping/pong heartbeat
 *  - broadcast() with optional filter
 *  - Graceful shutdown
 */

import { createServer, type Server, type IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { Connection } from './connection.js';
import type {
  ConnectionId,
  ConnectionMetadata,
  ParsedFrame,
  WebSocketServerOptions,
} from './types.js';

// ---------------------------------------------------------------------------
// RFC 6455 constants
// ---------------------------------------------------------------------------

const WS_MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
export const WEBSOCKET_VERSION = '13';

// ---------------------------------------------------------------------------
// Frame builder (exported for use by Connection)
// ---------------------------------------------------------------------------

/** Opcode values as per RFC 6455 §5.2 */
export const enum Opcode {
  Continuation = 0x0,
  Text = 0x1,
  Binary = 0x2,
  Close = 0x8,
  Ping = 0x9,
  Pong = 0xa,
}

/**
 * Build a WebSocket frame (server-to-client, unmasked).
 *
 * Frame layout (RFC 6455 §5.2):
 *  Byte 0: FIN(1) RSV1(1) RSV2(1) RSV3(1) Opcode(4)
 *  Byte 1: MASK(1) Payload-len(7)  [+ 2 or 8 extra length bytes]
 *  [Masking-key: 4 bytes if MASK=1]
 *  Payload data
 */
export function buildFrame(opcode: Opcode, payload: Buffer, fin = true): Buffer {
  const payloadLen = payload.length;
  let headerLen = 2;

  if (payloadLen > 65535) {
    headerLen += 8; // 64-bit extended length
  } else if (payloadLen > 125) {
    headerLen += 2; // 16-bit extended length
  }

  const frame = Buffer.allocUnsafe(headerLen + payloadLen);

  // Byte 0: FIN + opcode
  frame[0] = (fin ? 0x80 : 0x00) | opcode;

  // Byte 1 + optional length extension (no masking for server frames)
  if (payloadLen <= 125) {
    frame[1] = payloadLen;
  } else if (payloadLen <= 65535) {
    frame[1] = 126;
    frame.writeUInt16BE(payloadLen, 2);
  } else {
    frame[1] = 127;
    // Write as two 32-bit halves (node doesn't have writeUInt64BE)
    frame.writeUInt32BE(0, 2); // high 32 bits (length < 2^32)
    frame.writeUInt32BE(payloadLen, 6);
  }

  payload.copy(frame, headerLen);
  return frame;
}

// ---------------------------------------------------------------------------
// Frame parser
// ---------------------------------------------------------------------------

/**
 * Parse WebSocket frames from a buffer chunk.
 * Returns all fully parsed frames and the leftover unconsumed bytes.
 *
 * Handles:
 *  - Short payload (≤ 125)
 *  - 16-bit extended length (126)
 *  - 64-bit extended length (127)
 *  - Client masking (RFC 6455 §5.3)
 *  - Multi-frame returns (multiple frames in one TCP segment)
 */
export function parseFrames(
  buf: Buffer,
  maxMessageSize: number,
): { frames: ParsedFrame[]; remaining: Buffer } {
  const frames: ParsedFrame[] = [];
  let offset = 0;

  while (offset < buf.length) {
    // Need at least 2 bytes for the header
    if (buf.length - offset < 2) break;

    const byte0 = buf[offset]!;
    const byte1 = buf[offset + 1]!;

    const fin = (byte0 & 0x80) !== 0;
    const opcode = (byte0 & 0x0f) as Opcode;
    const masked = (byte1 & 0x80) !== 0;
    let payloadLen = byte1 & 0x7f;
    let headerLen = 2;

    if (payloadLen === 126) {
      if (buf.length - offset < 4) break; // wait for more data
      payloadLen = buf.readUInt16BE(offset + 2);
      headerLen = 4;
    } else if (payloadLen === 127) {
      if (buf.length - offset < 10) break;
      // Read 64-bit length — high 32 bits should be 0 for sane payloads
      const high = buf.readUInt32BE(offset + 2);
      const low = buf.readUInt32BE(offset + 6);
      payloadLen = high * 0x100000000 + low;
      headerLen = 10;
    }

    if (masked) headerLen += 4;

    if (payloadLen > maxMessageSize) {
      throw new Error(`Frame payload (${payloadLen}) exceeds maxMessageSize (${maxMessageSize})`);
    }

    const frameEnd = offset + headerLen + payloadLen;
    if (buf.length < frameEnd) break; // wait for more data

    let payload = buf.slice(offset + headerLen, frameEnd);

    if (masked) {
      const maskOffset = offset + headerLen - 4;
      const mask = buf.slice(maskOffset, maskOffset + 4);
      payload = Buffer.from(payload); // copy before mutating
      for (let i = 0; i < payload.length; i++) {
        payload[i] = payload[i]! ^ mask[i % 4]!;
      }
    }

    frames.push({ fin, opcode, masked, payload });
    offset = frameEnd;
  }

  const remaining = offset < buf.length ? buf.slice(offset) : Buffer.alloc(0);
  return { frames, remaining };
}

// ---------------------------------------------------------------------------
// Handshake helpers
// ---------------------------------------------------------------------------

/**
 * Compute the Sec-WebSocket-Accept header value (RFC 6455 §4.2.2).
 */
export function computeAcceptKey(clientKey: string): string {
  return createHash('sha1')
    .update(clientKey + WS_MAGIC)
    .digest('base64');
}

/**
 * Write the HTTP 101 Switching Protocols response on the raw socket.
 */
function writeHandshakeResponse(socket: Socket, acceptKey: string, extraHeaders?: string): void {
  const response = [
    'HTTP/1.1 101 Switching Protocols',
    'Upgrade: websocket',
    'Connection: Upgrade',
    `Sec-WebSocket-Accept: ${acceptKey}`,
    ...(extraHeaders ? [extraHeaders] : []),
    '\r\n',
  ].join('\r\n');

  socket.write(response);
}

// ---------------------------------------------------------------------------
// WebSocketServer
// ---------------------------------------------------------------------------

export type ConnectionHandler = (conn: Connection, req: IncomingMessage) => void;
export type MessageHandler = (conn: Connection, data: string | Buffer) => void;
export type CloseHandler = (conn: Connection, code: number, reason: string) => void;
export type ErrorHandler = (err: Error, conn?: Connection) => void;

export class WebSocketServer extends EventEmitter {
  private readonly _options: Required<WebSocketServerOptions>;
  private _httpServer: Server | null = null;
  private readonly _connections = new Map<ConnectionId, Connection>();
  private _listening = false;
  private _closing = false;
  private _pingTimer: ReturnType<typeof setInterval> | null = null;

  // User-registered callbacks
  private _connectionHandlers: ConnectionHandler[] = [];
  private _messageHandlers: MessageHandler[] = [];
  private _closeHandlers: CloseHandler[] = [];
  private _errorHandlers: ErrorHandler[] = [];

  constructor(options: WebSocketServerOptions = {}) {
    super();
    this._options = {
      port: options.port ?? 3001,
      host: options.host ?? '0.0.0.0',
      path: options.path ?? '/',
      pingInterval: options.pingInterval ?? 30_000,
      pingTimeout: options.pingTimeout ?? 10_000,
      maxMessageSize: options.maxMessageSize ?? 1_048_576,
      backlog: options.backlog ?? 511,
    };
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  /**
   * Start listening for WebSocket connections.
   */
  listen(): Promise<{ host: string; port: number }> {
    return new Promise((resolve, reject) => {
      if (this._listening) {
        resolve(this.address()!);
        return;
      }

      const server = createServer();

      server.on('upgrade', (req, socket, head) => {
        this._handleUpgrade(req, socket as Socket, head);
      });

      server.on('error', (err) => {
        this.emit('error', err);
        reject(err);
      });

      server.listen(
        this._options.port,
        this._options.host,
        this._options.backlog,
        () => {
          this._httpServer = server;
          this._listening = true;
          this._startHeartbeat();
          const addr = { host: this._options.host, port: this._options.port };
          this.emit('listening', addr);
          resolve(addr);
        },
      );
    });
  }

  /**
   * Graceful shutdown: reject new connections and close all existing ones.
   */
  close(): Promise<void> {
    return new Promise((resolve) => {
      if (!this._listening || !this._httpServer) {
        resolve();
        return;
      }

      this._closing = true;
      this._stopHeartbeat();

      // Send close frames to all connections
      for (const conn of this._connections.values()) {
        conn.close(1001, 'Server shutting down');
      }

      this._httpServer.close(() => {
        this._listening = false;
        this._closing = false;
        this._httpServer = null;
        this.emit('close');
        resolve();
      });
    });
  }

  // -------------------------------------------------------------------------
  // Handler registration
  // -------------------------------------------------------------------------

  /**
   * Register a handler invoked for each new WebSocket connection.
   */
  onConnection(handler: ConnectionHandler): this {
    this._connectionHandlers.push(handler);
    return this;
  }

  /**
   * Register a handler invoked for each incoming message.
   */
  onMessage(handler: MessageHandler): this {
    this._messageHandlers.push(handler);
    return this;
  }

  /**
   * Register a handler invoked when a connection closes.
   */
  onClose(handler: CloseHandler): this {
    this._closeHandlers.push(handler);
    return this;
  }

  /**
   * Register a handler invoked on errors.
   */
  onError(handler: ErrorHandler): this {
    this._errorHandlers.push(handler);
    return this;
  }

  // -------------------------------------------------------------------------
  // Broadcast
  // -------------------------------------------------------------------------

  /**
   * Send data to all open connections, optionally filtered.
   *
   * @param data    Text or binary data to broadcast.
   * @param filter  Predicate — only send to connections for which this returns true.
   */
  broadcast(data: string | Buffer, filter?: (conn: Connection) => boolean): void {
    for (const conn of this._connections.values()) {
      if (!conn.isOpen) continue;
      if (filter && !filter(conn)) continue;
      conn.send(data);
    }
  }

  // -------------------------------------------------------------------------
  // Connection access
  // -------------------------------------------------------------------------

  /**
   * Retrieve a connection by ID.
   */
  getConnection(id: ConnectionId): Connection | undefined {
    return this._connections.get(id);
  }

  /**
   * All currently tracked connections.
   */
  get connections(): Map<ConnectionId, Connection> {
    return this._connections;
  }

  /**
   * Number of active connections.
   */
  get connectionCount(): number {
    return this._connections.size;
  }

  /**
   * Whether the server is currently listening.
   */
  get listening(): boolean {
    return this._listening;
  }

  /**
   * The bound address, or null if not listening.
   */
  address(): { host: string; port: number } | null {
    if (!this._listening || !this._httpServer) return null;
    const addr = this._httpServer.address();
    if (!addr || typeof addr === 'string') return null;
    return { host: addr.address, port: addr.port };
  }

  /**
   * Underlying http.Server (for attaching to an existing HTTP server).
   */
  get httpServer(): Server | null {
    return this._httpServer;
  }

  // -------------------------------------------------------------------------
  // HTTP Upgrade → WebSocket handshake
  // -------------------------------------------------------------------------

  private _handleUpgrade(req: IncomingMessage, socket: Socket, _head: Buffer): void {
    if (this._closing) {
      socket.destroy();
      return;
    }

    // Validate upgrade headers
    const upgrade = req.headers['upgrade'];
    if (!upgrade || upgrade.toLowerCase() !== 'websocket') {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }

    const version = req.headers['sec-websocket-version'];
    if (version !== WEBSOCKET_VERSION) {
      socket.write(
        `HTTP/1.1 426 Upgrade Required\r\nSec-WebSocket-Version: ${WEBSOCKET_VERSION}\r\n\r\n`,
      );
      socket.destroy();
      return;
    }

    const clientKey = req.headers['sec-websocket-key'];
    if (!clientKey || typeof clientKey !== 'string') {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }

    // Check path match
    const urlPath = req.url?.split('?')[0] ?? '/';
    if (urlPath !== this._options.path) {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }

    // Build and write accept key
    const acceptKey = computeAcceptKey(clientKey);
    writeHandshakeResponse(socket, acceptKey);

    // Create the Connection wrapper
    const conn = new Connection(socket);
    this._connections.set(conn.id, conn);

    // Set up frame-level reading
    this._setupConnectionIO(conn, socket);

    // Notify handlers
    for (const h of this._connectionHandlers) {
      try { h(conn, req); } catch (e) { this._dispatchError(e, conn); }
    }

    this.emit('connection', conn.id, req);
  }

  // -------------------------------------------------------------------------
  // Per-connection I/O (frame parsing)
  // -------------------------------------------------------------------------

  private _setupConnectionIO(conn: Connection, socket: Socket): void {
    let readBuf = Buffer.alloc(0);
    // Accumulate continuation frames
    let fragmentOpcode: Opcode | null = null;
    const fragmentChunks: Buffer[] = [];

    socket.on('data', (chunk: Buffer) => {
      readBuf = Buffer.concat([readBuf, chunk]);

      let parsed: ReturnType<typeof parseFrames>;
      try {
        parsed = parseFrames(readBuf, this._options.maxMessageSize);
      } catch (err) {
        conn.close(1009, 'Message too big');
        this._dispatchError(err, conn);
        return;
      }

      readBuf = parsed.remaining;

      for (const frame of parsed.frames) {
        this._handleFrame(conn, frame, fragmentChunks, { fragmentOpcode, setFragmentOpcode: (v) => { fragmentOpcode = v; } });
      }
    });

    socket.on('end', () => {
      // Peer closed the TCP connection without a WS close frame
      this._removeConnection(conn, 1006, 'Connection closed abnormally');
    });
  }

  private _handleFrame(
    conn: Connection,
    frame: ParsedFrame,
    fragmentChunks: Buffer[],
    fragState: { fragmentOpcode: Opcode | null; setFragmentOpcode: (v: Opcode | null) => void },
  ): void {
    const { opcode, payload, fin } = frame;

    switch (opcode) {
      case Opcode.Ping: {
        // Immediately reply with pong
        conn.pong(payload);
        break;
      }

      case Opcode.Pong: {
        conn.lastPongAt = new Date();
        break;
      }

      case Opcode.Close: {
        let code = 1000;
        let reason = '';
        if (payload.length >= 2) {
          code = payload.readUInt16BE(0);
          reason = payload.slice(2).toString('utf8');
        }
        // Echo the close frame back
        conn.close(code, reason);
        this._removeConnection(conn, code, reason);
        break;
      }

      case Opcode.Text:
      case Opcode.Binary: {
        if (!fin) {
          // Start of a fragmented message
          fragState.setFragmentOpcode(opcode);
          fragmentChunks.push(payload);
        } else {
          // Unfragmented message
          const data = opcode === Opcode.Text
            ? payload.toString('utf8')
            : payload;
          this._dispatchMessage(conn, data);
        }
        break;
      }

      case Opcode.Continuation: {
        fragmentChunks.push(payload);
        if (fin) {
          // Last fragment — reassemble
          const full = Buffer.concat(fragmentChunks);
          fragmentChunks.length = 0;
          const data = fragState.fragmentOpcode === Opcode.Text
            ? full.toString('utf8')
            : full;
          fragState.setFragmentOpcode(null);
          this._dispatchMessage(conn, data);
        }
        break;
      }

      default:
        // Unknown opcode — close with protocol error
        conn.close(1002, 'Unknown opcode');
        this._removeConnection(conn, 1002, 'Unknown opcode');
        break;
    }
  }

  // -------------------------------------------------------------------------
  // Dispatch helpers
  // -------------------------------------------------------------------------

  private _dispatchMessage(conn: Connection, data: string | Buffer): void {
    for (const h of this._messageHandlers) {
      try { h(conn, data); } catch (e) { this._dispatchError(e, conn); }
    }
    this.emit('message', conn.id, data);
  }

  private _dispatchError(err: unknown, conn?: Connection): void {
    const error = err instanceof Error ? err : new Error(String(err));
    for (const h of this._errorHandlers) {
      try { h(error, conn); } catch { /* swallow errors in error handlers */ }
    }
    this.emit('error', error);
  }

  private _removeConnection(conn: Connection, code: number, reason: string): void {
    if (!this._connections.has(conn.id)) return;
    this._connections.delete(conn.id);

    for (const h of this._closeHandlers) {
      try { h(conn, code, reason); } catch (e) { this._dispatchError(e, conn); }
    }
    this.emit('disconnect', conn.id, code, reason);
  }

  // -------------------------------------------------------------------------
  // Heartbeat (ping/pong)
  // -------------------------------------------------------------------------

  private _startHeartbeat(): void {
    if (this._options.pingInterval <= 0) return;

    this._pingTimer = setInterval(() => {
      const now = Date.now();
      const timeout = this._options.pingTimeout;

      for (const conn of this._connections.values()) {
        if (!conn.isOpen) continue;

        // If we sent a ping and never got a pong back within timeout, terminate
        if (
          conn.lastPingAt &&
          (!conn.lastPongAt || conn.lastPongAt < conn.lastPingAt) &&
          now - conn.lastPingAt.getTime() > timeout
        ) {
          conn.destroy();
          this._removeConnection(conn, 1006, 'Ping timeout');
          continue;
        }

        conn.ping();
      }
    }, this._options.pingInterval);

    // Allow the process to exit even if the timer is active
    if (this._pingTimer.unref) this._pingTimer.unref();
  }

  private _stopHeartbeat(): void {
    if (this._pingTimer) {
      clearInterval(this._pingTimer);
      this._pingTimer = null;
    }
  }

  // -------------------------------------------------------------------------
  // Attach to existing http.Server
  // -------------------------------------------------------------------------

  /**
   * Attach this WebSocket server to an already-existing http.Server
   * (instead of creating a new one). Useful for sharing a port with
   * @stardust/http.
   */
  attach(server: Server): void {
    this._httpServer = server;
    this._listening = true;
    server.on('upgrade', (req, socket, head) => {
      this._handleUpgrade(req, socket as Socket, head);
    });
    this._startHeartbeat();
  }
}

// ---------------------------------------------------------------------------
// Re-export Connection metadata helper
// ---------------------------------------------------------------------------

export { Connection };
export type { ConnectionId, ConnectionMetadata };
