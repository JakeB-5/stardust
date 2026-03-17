/**
 * Tests for @stardust/realtime WebSocketServer
 *
 * Uses raw TCP/HTTP to exercise the RFC 6455 handshake and frame parsing
 * without any external ws library dependency.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as net from 'node:net';
import * as crypto from 'node:crypto';
import { WebSocketServer, buildFrame, parseFrames, computeAcceptKey } from '../server.js';
import { Opcode } from '../server.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const WS_MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function getAvailablePort(): Promise<number> {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address() as net.AddressInfo;
      srv.close(() => resolve(addr.port));
    });
  });
}

/**
 * Open a raw TCP connection to the server and perform the WS handshake.
 * Returns the socket and the nonce key used.
 */
function openWebSocket(
  port: number,
  path = '/',
): Promise<{ socket: net.Socket; key: string }> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ port, host: '127.0.0.1' });
    const key = crypto.randomBytes(16).toString('base64');

    socket.once('error', reject);

    const handshake = [
      `GET ${path} HTTP/1.1`,
      'Host: 127.0.0.1',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Key: ${key}`,
      'Sec-WebSocket-Version: 13',
      '\r\n',
    ].join('\r\n');

    socket.write(handshake);

    let buf = '';
    const onData = (chunk: Buffer) => {
      buf += chunk.toString('utf8');
      if (buf.includes('\r\n\r\n')) {
        socket.removeListener('data', onData);
        if (buf.includes('101 Switching Protocols')) {
          resolve({ socket, key });
        } else {
          reject(new Error(`Unexpected handshake response:\n${buf}`));
        }
      }
    };
    socket.on('data', onData);
  });
}

/**
 * Send a client-masked WebSocket text frame.
 */
function sendTextFrame(socket: net.Socket, text: string): void {
  const payload = Buffer.from(text, 'utf8');
  const mask = crypto.randomBytes(4);
  const headerLen = payload.length <= 125 ? 2 : payload.length <= 65535 ? 4 : 10;
  const frame = Buffer.allocUnsafe(headerLen + 4 + payload.length);

  frame[0] = 0x80 | 0x01; // FIN + Text opcode
  if (payload.length <= 125) {
    frame[1] = 0x80 | payload.length; // MASK + length
    mask.copy(frame, 2);
    for (let i = 0; i < payload.length; i++) {
      frame[6 + i] = payload[i]! ^ mask[i % 4]!;
    }
  } else if (payload.length <= 65535) {
    frame[1] = 0x80 | 126;
    frame.writeUInt16BE(payload.length, 2);
    mask.copy(frame, 4);
    for (let i = 0; i < payload.length; i++) {
      frame[8 + i] = payload[i]! ^ mask[i % 4]!;
    }
  }
  socket.write(frame);
}

/**
 * Send a client-masked close frame.
 */
function sendCloseFrame(socket: net.Socket, code = 1000): void {
  const payload = Buffer.allocUnsafe(2);
  payload.writeUInt16BE(code, 0);
  const mask = crypto.randomBytes(4);
  const frame = Buffer.allocUnsafe(2 + 4 + 2);
  frame[0] = 0x80 | 0x08; // FIN + Close
  frame[1] = 0x80 | 2;    // MASK + 2-byte payload
  mask.copy(frame, 2);
  for (let i = 0; i < 2; i++) {
    frame[6 + i] = payload[i]! ^ mask[i % 4]!;
  }
  socket.write(frame);
}

/**
 * Collect one WS frame from the server's raw data.
 */
function readServerFrame(socket: net.Socket): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timed out waiting for frame')), 3000);
    const handler = (chunk: Buffer) => {
      clearTimeout(timeout);
      socket.removeListener('data', handler);
      resolve(chunk);
    };
    socket.once('data', handler);
  });
}

// ---------------------------------------------------------------------------
// Unit tests: buildFrame / parseFrames / computeAcceptKey
// ---------------------------------------------------------------------------

describe('buildFrame', () => {
  it('builds a short text frame (FIN + Text opcode)', () => {
    const payload = Buffer.from('hello');
    const frame = buildFrame(Opcode.Text, payload);
    expect(frame[0]).toBe(0x80 | 0x01); // FIN + text
    expect(frame[1]).toBe(5);            // payload length
    expect(frame.slice(2).toString()).toBe('hello');
  });

  it('uses 16-bit extended length for 126-byte payload', () => {
    const payload = Buffer.alloc(200, 0x42);
    const frame = buildFrame(Opcode.Binary, payload);
    expect(frame[1]).toBe(126);
    expect(frame.readUInt16BE(2)).toBe(200);
  });

  it('uses 64-bit extended length for large payload', () => {
    const payload = Buffer.alloc(70000, 0x00);
    const frame = buildFrame(Opcode.Binary, payload);
    expect(frame[1]).toBe(127);
    const high = frame.readUInt32BE(2);
    const low = frame.readUInt32BE(6);
    expect(high * 0x100000000 + low).toBe(70000);
  });

  it('respects fin=false', () => {
    const frame = buildFrame(Opcode.Text, Buffer.from('x'), false);
    expect(frame[0] & 0x80).toBe(0); // FIN bit is 0
  });
});

describe('parseFrames', () => {
  it('parses a masked client text frame', () => {
    const text = 'hello world';
    const payload = Buffer.from(text, 'utf8');
    const mask = Buffer.from([0x12, 0x34, 0x56, 0x78]);
    const masked = Buffer.allocUnsafe(payload.length);
    for (let i = 0; i < payload.length; i++) {
      masked[i] = payload[i]! ^ mask[i % 4]!;
    }
    const frame = Buffer.concat([
      Buffer.from([0x81, 0x80 | payload.length]),
      mask,
      masked,
    ]);
    const { frames, remaining } = parseFrames(frame, 1024 * 1024);
    expect(frames).toHaveLength(1);
    expect(frames[0]!.payload.toString()).toBe(text);
    expect(remaining.length).toBe(0);
  });

  it('returns remaining bytes for incomplete frames', () => {
    const partial = Buffer.from([0x81, 0x05, 0x68]); // incomplete
    const { frames, remaining } = parseFrames(partial, 1024);
    expect(frames).toHaveLength(0);
    expect(remaining.length).toBe(3);
  });

  it('parses multiple frames from a single buffer', () => {
    const f1 = buildFrame(Opcode.Text, Buffer.from('a'));
    const f2 = buildFrame(Opcode.Text, Buffer.from('b'));
    const combined = Buffer.concat([f1, f2]);
    // Simulate unmasked server→server (mask=false, no masking key)
    const { frames } = parseFrames(combined, 1024);
    expect(frames).toHaveLength(2);
  });

  it('throws when payload exceeds maxMessageSize', () => {
    const bigPayload = Buffer.alloc(200, 0xff);
    const frame = buildFrame(Opcode.Text, bigPayload);
    expect(() => parseFrames(frame, 100)).toThrow(/maxMessageSize/);
  });
});

describe('computeAcceptKey', () => {
  it('produces the correct accept key', () => {
    const key = 'dGhlIHNhbXBsZSBub25jZQ=='; // from RFC 6455 example
    const expected = 's3pPLMBiTxaQ9kYGzzhZRbK+xOo=';
    expect(computeAcceptKey(key)).toBe(expected);
  });

  it('differs for different client keys', () => {
    const a = computeAcceptKey('AAAAAAAAAAAAAAAAAAAAAA==');
    const b = computeAcceptKey('BBBBBBBBBBBBBBBBBBBBBB==');
    expect(a).not.toBe(b);
  });
});

// ---------------------------------------------------------------------------
// Integration tests: WebSocketServer
// ---------------------------------------------------------------------------

describe('WebSocketServer (integration)', () => {
  let server: WebSocketServer;
  let port: number;

  beforeEach(async () => {
    port = await getAvailablePort();
    server = new WebSocketServer({ port, host: '127.0.0.1', pingInterval: 0 });
    await server.listen();
  });

  afterEach(async () => {
    await server.close();
  });

  // -------------------------------------------------------------------------
  // Handshake
  // -------------------------------------------------------------------------

  it('completes WebSocket handshake (101 Switching Protocols)', async () => {
    const { socket } = await openWebSocket(port);
    socket.destroy();
  });

  it('rejects upgrade without Sec-WebSocket-Key', async () => {
    await new Promise<void>((resolve) => {
      const socket = net.createConnection({ port, host: '127.0.0.1' });
      socket.write(
        'GET / HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\n\r\n',
      );
      socket.once('data', (chunk) => {
        expect(chunk.toString()).toContain('400');
        socket.destroy();
        resolve();
      });
    });
  });

  it('rejects upgrade to wrong path', async () => {
    const srv = new WebSocketServer({ port: port + 1, host: '127.0.0.1', path: '/ws', pingInterval: 0 });
    await srv.listen();
    await new Promise<void>((resolve) => {
      const socket = net.createConnection({ port: port + 1, host: '127.0.0.1' });
      const key = crypto.randomBytes(16).toString('base64');
      socket.write(
        `GET /wrong HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`,
      );
      socket.once('data', (chunk) => {
        expect(chunk.toString()).toContain('404');
        socket.destroy();
        resolve();
      });
    });
    await srv.close();
  });

  // -------------------------------------------------------------------------
  // Connection tracking
  // -------------------------------------------------------------------------

  it('onConnection fires and tracks the connection', async () => {
    const handler = vi.fn();
    server.onConnection(handler);
    const { socket } = await openWebSocket(port);
    await new Promise((r) => setTimeout(r, 50));
    expect(handler).toHaveBeenCalledOnce();
    expect(server.connectionCount).toBe(1);
    socket.destroy();
  });

  it('connectionCount decrements after close', async () => {
    const { socket } = await openWebSocket(port);
    await new Promise((r) => setTimeout(r, 50));
    expect(server.connectionCount).toBe(1);
    sendCloseFrame(socket);
    await new Promise((r) => setTimeout(r, 100));
    expect(server.connectionCount).toBe(0);
    socket.destroy();
  });

  // -------------------------------------------------------------------------
  // Message receiving
  // -------------------------------------------------------------------------

  it('onMessage receives text messages from client', async () => {
    const received: string[] = [];
    server.onMessage((_conn, data) => {
      received.push(data.toString());
    });

    const { socket } = await openWebSocket(port);
    await new Promise((r) => setTimeout(r, 30));
    sendTextFrame(socket, 'hello server');
    await new Promise((r) => setTimeout(r, 100));
    expect(received).toContain('hello server');
    socket.destroy();
  });

  it('receives multiple messages sequentially', async () => {
    const received: string[] = [];
    server.onMessage((_conn, data) => received.push(data.toString()));

    const { socket } = await openWebSocket(port);
    await new Promise((r) => setTimeout(r, 30));
    sendTextFrame(socket, 'msg-1');
    sendTextFrame(socket, 'msg-2');
    sendTextFrame(socket, 'msg-3');
    await new Promise((r) => setTimeout(r, 150));
    expect(received).toHaveLength(3);
    socket.destroy();
  });

  // -------------------------------------------------------------------------
  // Sending / broadcast
  // -------------------------------------------------------------------------

  it('server can send a text frame to connected client', async () => {
    server.onConnection((conn) => {
      conn.send('welcome!');
    });

    const { socket } = await openWebSocket(port);
    const frame = await readServerFrame(socket);
    // Parse the server frame (unmasked)
    const { frames } = parseFrames(frame, 1024 * 1024);
    // First frame might be handshake tail or welcome — find text frame
    const textFrame = frames.find((f) => f.opcode === Opcode.Text);
    expect(textFrame?.payload.toString()).toBe('welcome!');
    socket.destroy();
  });

  it('broadcast sends to all connected clients', async () => {
    const { socket: s1 } = await openWebSocket(port);
    const { socket: s2 } = await openWebSocket(port);
    await new Promise((r) => setTimeout(r, 80));

    const p1 = readServerFrame(s1);
    const p2 = readServerFrame(s2);

    server.broadcast('broadcast-msg');

    const [f1, f2] = await Promise.all([p1, p2]);
    for (const raw of [f1, f2]) {
      const { frames } = parseFrames(raw, 1024 * 1024);
      const txt = frames.find((f) => f.opcode === Opcode.Text);
      expect(txt?.payload.toString()).toBe('broadcast-msg');
    }
    s1.destroy();
    s2.destroy();
  });

  it('broadcast with filter only sends to matching connections', async () => {
    let secondId = '';
    server.onConnection((conn) => {
      secondId = conn.id;
    });

    const { socket: s1 } = await openWebSocket(port);
    const { socket: s2 } = await openWebSocket(port);
    await new Promise((r) => setTimeout(r, 80));

    const received: string[] = [];
    // Only listen on s2
    s2.on('data', (chunk: Buffer) => {
      const { frames } = parseFrames(chunk, 1024 * 1024);
      for (const f of frames) {
        if (f.opcode === Opcode.Text) received.push(f.payload.toString());
      }
    });

    // Broadcast only to the second connection
    server.broadcast('filtered', (conn) => conn.id === secondId);
    await new Promise((r) => setTimeout(r, 100));

    expect(received).toContain('filtered');
    s1.destroy();
    s2.destroy();
  });

  // -------------------------------------------------------------------------
  // Close handling
  // -------------------------------------------------------------------------

  it('onClose fires when client sends close frame', async () => {
    const closeHandler = vi.fn();
    server.onClose(closeHandler);

    const { socket } = await openWebSocket(port);
    await new Promise((r) => setTimeout(r, 30));
    sendCloseFrame(socket, 1000);
    await new Promise((r) => setTimeout(r, 150));
    expect(closeHandler).toHaveBeenCalledOnce();
    const [, code] = closeHandler.mock.calls[0];
    expect(code).toBe(1000);
    socket.destroy();
  });

  // -------------------------------------------------------------------------
  // address / lifecycle
  // -------------------------------------------------------------------------

  it('address() returns bound host and port', () => {
    const addr = server.address();
    expect(addr?.port).toBe(port);
    expect(typeof addr?.host).toBe('string');
  });

  it('listening is true after start', () => {
    expect(server.listening).toBe(true);
  });

  it('listening is false after close', async () => {
    const srv = new WebSocketServer({ port: port + 2, host: '127.0.0.1', pingInterval: 0 });
    await srv.listen();
    expect(srv.listening).toBe(true);
    await srv.close();
    expect(srv.listening).toBe(false);
  });

  it('getConnection returns the connection by id', async () => {
    let connId = '';
    server.onConnection((conn) => { connId = conn.id; });
    const { socket } = await openWebSocket(port);
    await new Promise((r) => setTimeout(r, 50));
    expect(server.getConnection(connId)).toBeDefined();
    socket.destroy();
  });
});
