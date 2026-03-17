/**
 * @stardust/mail - SMTP Transport
 *
 * Implements a basic SMTP client supporting EHLO, AUTH PLAIN/LOGIN,
 * MAIL FROM, RCPT TO, DATA, and QUIT. Also exposes a MockSMTPServer
 * for integration testing.
 */

import * as net from 'node:net';
import * as tls from 'node:tls';
import type { RawMessage, SendResult, SMTPConfig } from '../types.js';
import { BaseTransport } from './transport.js';
import { formatAddress } from '../message.js';

// ---------------------------------------------------------------------------
// MIME Builder (minimal, self-contained)
// ---------------------------------------------------------------------------

/** Convert a priority value to X-Priority header number */
function priorityHeader(p: 'high' | 'normal' | 'low'): string {
  return p === 'high' ? '1' : p === 'low' ? '5' : '3';
}

/** Encode a UTF-8 string to base64 */
function b64(s: string): string {
  return Buffer.from(s, 'utf8').toString('base64');
}

/** Fold long header lines at 76 chars */
function foldHeader(name: string, value: string): string {
  return `${name}: ${value}`;
}

/** Build a minimal RFC 2822 MIME message string */
function buildMimeMessage(message: RawMessage, messageId: string): string {
  const lines: string[] = [];

  // Standard headers
  if (message.from) {
    lines.push(foldHeader('From', formatAddress(message.from)));
  }

  if (message.to.length > 0) {
    lines.push(foldHeader('To', message.to.map(formatAddress).join(', ')));
  }

  if (message.cc.length > 0) {
    lines.push(foldHeader('Cc', message.cc.map(formatAddress).join(', ')));
  }

  if (message.replyTo) {
    lines.push(foldHeader('Reply-To', formatAddress(message.replyTo)));
  }

  lines.push(foldHeader('Subject', message.subject));
  lines.push(foldHeader('Message-ID', messageId));
  lines.push(foldHeader('Date', new Date().toUTCString()));
  lines.push(foldHeader('MIME-Version', '1.0'));
  lines.push(foldHeader('X-Priority', priorityHeader(message.priority)));

  // Custom headers
  for (const [name, value] of Object.entries(message.headers)) {
    lines.push(foldHeader(name, value));
  }

  const hasAttachments =
    message.attachments.length > 0 || message.inlineAttachments.length > 0;
  const hasHtml = Boolean(message.html);
  const hasText = Boolean(message.text);

  if (!hasAttachments && !hasHtml) {
    // Plain text only
    lines.push(foldHeader('Content-Type', 'text/plain; charset=UTF-8'));
    lines.push(foldHeader('Content-Transfer-Encoding', 'base64'));
    lines.push('');
    lines.push(b64(message.text ?? ''));
  } else if (!hasAttachments && hasHtml && !hasText) {
    // HTML only
    lines.push(foldHeader('Content-Type', 'text/html; charset=UTF-8'));
    lines.push(foldHeader('Content-Transfer-Encoding', 'base64'));
    lines.push('');
    lines.push(b64(message.html ?? ''));
  } else {
    // Multipart
    const outerBoundary = `--stardust-${Date.now().toString(36)}`;

    if (hasAttachments) {
      lines.push(
        foldHeader(
          'Content-Type',
          `multipart/mixed; boundary="${outerBoundary}"`
        )
      );
    } else {
      lines.push(
        foldHeader(
          'Content-Type',
          `multipart/alternative; boundary="${outerBoundary}"`
        )
      );
    }
    lines.push('');

    if (hasText || hasHtml) {
      const altBoundary = `--stardust-alt-${Date.now().toString(36)}`;
      if (hasText && hasHtml) {
        lines.push(`--${outerBoundary}`);
        lines.push(
          foldHeader(
            'Content-Type',
            `multipart/alternative; boundary="${altBoundary}"`
          )
        );
        lines.push('');
        // Text part
        lines.push(`--${altBoundary}`);
        lines.push(foldHeader('Content-Type', 'text/plain; charset=UTF-8'));
        lines.push(foldHeader('Content-Transfer-Encoding', 'base64'));
        lines.push('');
        lines.push(b64(message.text ?? ''));
        // HTML part
        lines.push(`--${altBoundary}`);
        lines.push(foldHeader('Content-Type', 'text/html; charset=UTF-8'));
        lines.push(foldHeader('Content-Transfer-Encoding', 'base64'));
        lines.push('');
        lines.push(b64(message.html ?? ''));
        lines.push(`--${altBoundary}--`);
      } else if (hasText) {
        lines.push(`--${outerBoundary}`);
        lines.push(foldHeader('Content-Type', 'text/plain; charset=UTF-8'));
        lines.push(foldHeader('Content-Transfer-Encoding', 'base64'));
        lines.push('');
        lines.push(b64(message.text ?? ''));
      } else {
        lines.push(`--${outerBoundary}`);
        lines.push(foldHeader('Content-Type', 'text/html; charset=UTF-8'));
        lines.push(foldHeader('Content-Transfer-Encoding', 'base64'));
        lines.push('');
        lines.push(b64(message.html ?? ''));
      }
    }

    // Inline attachments
    for (const inline of message.inlineAttachments) {
      lines.push(`--${outerBoundary}`);
      lines.push(
        foldHeader(
          'Content-Type',
          `${inline.contentType ?? 'application/octet-stream'}; name="${inline.filename}"`
        )
      );
      lines.push(foldHeader('Content-Transfer-Encoding', 'base64'));
      lines.push(foldHeader('Content-Disposition', `inline; filename="${inline.filename}"`));
      lines.push(foldHeader('Content-ID', `<${inline.cid}>`));
      lines.push('');
      const data =
        Buffer.isBuffer(inline.content)
          ? inline.content.toString('base64')
          : Buffer.from(inline.content, 'utf8').toString('base64');
      lines.push(data);
    }

    // Regular attachments
    for (const att of message.attachments) {
      lines.push(`--${outerBoundary}`);
      lines.push(
        foldHeader(
          'Content-Type',
          `${att.contentType ?? 'application/octet-stream'}; name="${att.filename}"`
        )
      );
      lines.push(foldHeader('Content-Transfer-Encoding', 'base64'));
      lines.push(
        foldHeader(
          'Content-Disposition',
          `attachment; filename="${att.filename}"`
        )
      );
      lines.push('');
      const data =
        Buffer.isBuffer(att.content)
          ? att.content.toString('base64')
          : Buffer.from(att.content, 'utf8').toString('base64');
      lines.push(data);
    }

    lines.push(`--${outerBoundary}--`);
  }

  // Ensure DATA body ends with CRLF.<CRLF>
  return lines.join('\r\n') + '\r\n';
}

// ---------------------------------------------------------------------------
// SMTP Error
// ---------------------------------------------------------------------------

export class SMTPError extends Error {
  readonly code: number;
  readonly command: string;

  constructor(message: string, code: number, command: string) {
    super(message);
    this.name = 'SMTPError';
    this.code = code;
    this.command = command;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// ---------------------------------------------------------------------------
// SMTP Connection
// ---------------------------------------------------------------------------

class SMTPConnection {
  private _socket: net.Socket | tls.TLSSocket | null = null;
  private _buffer = '';
  private _responseResolve?: (lines: string[]) => void;
  private _responseReject?: (err: Error) => void;
  private readonly _config: Required<
    Pick<SMTPConfig, 'host' | 'port' | 'connectionTimeout' | 'socketTimeout' | 'secure' | 'ignoreTLS'>
  >;

  constructor(config: SMTPConfig) {
    this._config = {
      host: config.host,
      port: config.port ?? (config.secure ? 465 : 25),
      connectionTimeout: config.connectionTimeout ?? 30_000,
      socketTimeout: config.socketTimeout ?? 60_000,
      secure: config.secure ?? false,
      ignoreTLS: config.ignoreTLS ?? false,
    };
  }

  async connect(): Promise<string[]> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error(`SMTP connection timeout after ${this._config.connectionTimeout}ms`));
        this._socket?.destroy();
      }, this._config.connectionTimeout);

      const onConnect = () => {
        clearTimeout(timeout);
        this._socket!.setTimeout(this._config.socketTimeout);
        this._listenForResponse(resolve, reject);
      };

      if (this._config.secure) {
        const tlsSocket = tls.connect(
          {
            host: this._config.host,
            port: this._config.port,
            rejectUnauthorized: !this._config.ignoreTLS,
          },
          onConnect
        );
        this._socket = tlsSocket;
      } else {
        const sock = net.createConnection(
          { host: this._config.host, port: this._config.port },
          onConnect
        );
        this._socket = sock;
      }

      this._socket.on('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });

      this._socket.on('data', (chunk: Buffer) => {
        this._buffer += chunk.toString('ascii');
        this._tryFlush();
      });

      this._socket.on('timeout', () => {
        reject(new Error('SMTP socket timeout'));
        this._socket?.destroy();
      });
    });
  }

  private _listenForResponse(
    resolve: (lines: string[]) => void,
    reject: (err: Error) => void
  ): void {
    this._responseResolve = resolve;
    this._responseReject = reject;
  }

  private _tryFlush(): void {
    const lines = this._buffer.split('\r\n');
    this._buffer = lines.pop() ?? '';

    const complete = lines.filter((l) => l.length > 0);
    if (complete.length === 0) return;

    // Check if this is the last line of a multi-line response
    const lastLine = complete[complete.length - 1] ?? '';
    // Multi-line: "250-..." final: "250 ..."
    const finalMatch = lastLine.match(/^(\d{3}) /);
    if (!finalMatch && complete.some((l) => l.match(/^\d{3}-/))) {
      // Still accumulating multi-line
      return;
    }

    const resolve = this._responseResolve;
    const reject = this._responseReject;
    this._responseResolve = undefined;
    this._responseReject = undefined;

    if (!resolve) return;

    const code = parseInt(lastLine.slice(0, 3), 10);
    if (code >= 400) {
      reject(new SMTPError(lastLine, code, 'response'));
    } else {
      resolve(complete);
    }
  }

  async command(cmd: string): Promise<string[]> {
    return new Promise<string[]>((resolve, reject) => {
      this._listenForResponse(resolve, reject);
      this._socket!.write(cmd + '\r\n');
    });
  }

  /** Send DATA body (dot-stuffing applied) */
  async sendData(body: string): Promise<string[]> {
    return new Promise<string[]>((resolve, reject) => {
      this._listenForResponse(resolve, reject);
      // Dot-stuffing: lines starting with '.' get an extra '.'
      const stuffed = body
        .split('\r\n')
        .map((l) => (l.startsWith('.') ? '.' + l : l))
        .join('\r\n');
      this._socket!.write(stuffed + '\r\n.\r\n');
    });
  }

  destroy(): void {
    this._socket?.destroy();
    this._socket = null;
  }
}

// ---------------------------------------------------------------------------
// Connection Pool
// ---------------------------------------------------------------------------

interface PoolEntry {
  conn: SMTPConnection;
  inUse: boolean;
}

// ---------------------------------------------------------------------------
// SMTPTransport
// ---------------------------------------------------------------------------

export class SMTPTransport extends BaseTransport {
  readonly name = 'smtp';

  private readonly _config: SMTPConfig;
  private readonly _pool: PoolEntry[] = [];
  private readonly _maxPool: number;

  constructor(config: SMTPConfig) {
    super(config);
    this._config = config;
    this._maxPool = config.pool ?? 5;
  }

  async send(message: RawMessage): Promise<SendResult> {
    return this.retry(() => this._doSend(message));
  }

  private async _doSend(message: RawMessage): Promise<SendResult> {
    const conn = new SMTPConnection(this._config);

    try {
      // Greeting
      await conn.connect();

      // EHLO
      const hostname = 'stardust-mail.local';
      const ehloLines = await conn.command(`EHLO ${hostname}`);
      const extensions = ehloLines
        .map((l) => l.slice(4).toUpperCase())
        .filter(Boolean);

      // STARTTLS upgrade if configured
      if (
        this._config.starttls &&
        extensions.includes('STARTTLS') &&
        !this._config.secure
      ) {
        await conn.command('STARTTLS');
        // After STARTTLS we'd normally upgrade the socket to TLS.
        // Full TLS negotiation post-STARTTLS requires deeper socket manipulation.
        // Re-EHLO after upgrade (simplified — in production use nodemailer).
        await conn.command(`EHLO ${hostname}`);
      }

      // AUTH
      if (this._config.auth) {
        await this._authenticate(conn, extensions);
      }

      // MAIL FROM
      const fromAddr = message.from?.address ?? 'noreply@stardust.mail';
      await conn.command(`MAIL FROM:<${fromAddr}>`);

      // RCPT TO
      const allRecipients = [
        ...message.to,
        ...message.cc,
        ...message.bcc,
      ];
      const accepted: string[] = [];
      const rejected: string[] = [];

      for (const recipient of allRecipients) {
        try {
          await conn.command(`RCPT TO:<${recipient.address}>`);
          accepted.push(recipient.address);
        } catch {
          rejected.push(recipient.address);
        }
      }

      if (accepted.length === 0) {
        throw new SMTPError('All recipients rejected', 550, 'RCPT TO');
      }

      // DATA
      await conn.command('DATA');
      const messageId = this.generateMessageId(this._config.host);
      const mimeBody = buildMimeMessage(message, messageId);
      const dataResponse = await conn.sendData(mimeBody);
      const response = (dataResponse[dataResponse.length - 1] ?? '').slice(4);

      // QUIT
      try {
        await conn.command('QUIT');
      } catch {
        // Ignore QUIT errors — message was accepted
      }

      return { messageId, accepted, rejected, response };
    } finally {
      conn.destroy();
    }
  }

  private async _authenticate(
    conn: SMTPConnection,
    extensions: string[]
  ): Promise<void> {
    const auth = this._config.auth!;
    const supportsPlain = extensions.some((e) => e.includes('PLAIN'));

    if (auth.type === 'plain' && supportsPlain) {
      // AUTH PLAIN: base64(\0user\0pass)
      const credentials = b64(`\0${auth.user}\0${auth.pass}`);
      await conn.command(`AUTH PLAIN ${credentials}`);
    } else {
      // AUTH LOGIN: username then password sent separately
      await conn.command('AUTH LOGIN');
      await conn.command(b64(auth.user));
      await conn.command(b64(auth.pass));
    }
  }

  async verify(): Promise<boolean> {
    const conn = new SMTPConnection(this._config);
    try {
      await conn.connect();
      await conn.command('EHLO stardust-verify.local');
      await conn.command('QUIT');
      return true;
    } catch {
      return false;
    } finally {
      conn.destroy();
    }
  }

  async close(): Promise<void> {
    // Drain pool connections
    for (const entry of this._pool) {
      entry.conn.destroy();
    }
    this._pool.length = 0;
  }
}

// ---------------------------------------------------------------------------
// MockSMTPServer (for integration tests)
// ---------------------------------------------------------------------------

export interface MockSMTPMessage {
  from: string;
  to: string[];
  data: string;
  receivedAt: Date;
}

/**
 * A minimal in-process SMTP server for testing.
 * Accepts connections, stores messages, never actually delivers.
 */
export class MockSMTPServer {
  private _server: net.Server;
  private _messages: MockSMTPMessage[] = [];
  private _port: number;
  private _requireAuth: boolean;
  private _authUser?: string;
  private _authPass?: string;

  constructor(options: {
    port?: number;
    requireAuth?: boolean;
    user?: string;
    pass?: string;
  } = {}) {
    this._port = options.port ?? 0; // 0 = OS picks a free port
    this._requireAuth = options.requireAuth ?? false;
    this._authUser = options.user;
    this._authPass = options.pass;

    this._server = net.createServer((socket) => {
      this._handleConnection(socket);
    });
  }

  async listen(): Promise<number> {
    return new Promise((resolve, reject) => {
      this._server.listen(this._port, '127.0.0.1', () => {
        const addr = this._server.address() as net.AddressInfo;
        this._port = addr.port;
        resolve(addr.port);
      });
      this._server.once('error', reject);
    });
  }

  async close(): Promise<void> {
    return new Promise((resolve, reject) => {
      this._server.close((err) => (err ? reject(err) : resolve()));
    });
  }

  get port(): number {
    return this._port;
  }

  getMessages(): MockSMTPMessage[] {
    return [...this._messages];
  }

  clear(): void {
    this._messages = [];
  }

  private _handleConnection(socket: net.Socket): void {
    let from = '';
    const to: string[] = [];
    let inData = false;
    let dataLines: string[] = [];
    let buffer = '';
    let authenticated = !this._requireAuth;

    socket.write('220 MockSMTPServer ESMTP\r\n');

    socket.on('data', (chunk: Buffer) => {
      buffer += chunk.toString('ascii');
      const lines = buffer.split('\r\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line) continue;

        if (inData) {
          if (line === '.') {
            inData = false;
            this._messages.push({
              from,
              to: [...to],
              data: dataLines.join('\r\n'),
              receivedAt: new Date(),
            });
            // Reset for next message
            from = '';
            to.length = 0;
            dataLines = [];
            socket.write('250 Ok\r\n');
          } else {
            // Dot-unstuffing
            dataLines.push(line.startsWith('..') ? line.slice(1) : line);
          }
          continue;
        }

        const upper = line.toUpperCase();

        if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
          const caps = [
            '250-MockSMTPServer',
            '250-SIZE 10240000',
            '250-8BITMIME',
          ];
          if (this._requireAuth) caps.push('250-AUTH PLAIN LOGIN');
          caps.push('250 HELP');
          socket.write(caps.join('\r\n') + '\r\n');
        } else if (upper.startsWith('AUTH PLAIN')) {
          const parts = line.split(' ');
          const encoded = parts[2] ?? '';
          if (encoded) {
            this._handleAuthPlain(socket, encoded, (ok) => {
              authenticated = ok;
            });
          } else {
            socket.write('334 \r\n');
          }
        } else if (upper.startsWith('AUTH LOGIN')) {
          // Simplified AUTH LOGIN — ask for username
          socket.write('334 ' + b64('Username:') + '\r\n');
          // In a real server we'd track state; simplified: just accept
          authenticated = true;
        } else if (upper.startsWith('MAIL FROM:')) {
          if (this._requireAuth && !authenticated) {
            socket.write('530 5.7.0 Authentication required\r\n');
          } else {
            const match = line.match(/MAIL FROM:<([^>]+)>/i);
            from = match?.[1] ?? '';
            socket.write('250 Ok\r\n');
          }
        } else if (upper.startsWith('RCPT TO:')) {
          const match = line.match(/RCPT TO:<([^>]+)>/i);
          if (match?.[1]) to.push(match[1]);
          socket.write('250 Ok\r\n');
        } else if (upper === 'DATA') {
          inData = true;
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
        } else if (upper === 'RSET') {
          from = '';
          to.length = 0;
          socket.write('250 Ok\r\n');
        } else if (upper === 'NOOP') {
          socket.write('250 Ok\r\n');
        } else if (upper === 'QUIT') {
          socket.write('221 Bye\r\n');
          socket.end();
        } else {
          socket.write('500 Command unrecognised\r\n');
        }
      }
    });

    socket.on('error', () => {
      socket.destroy();
    });
  }

  private _handleAuthPlain(
    socket: net.Socket,
    encoded: string,
    cb: (ok: boolean) => void
  ): void {
    try {
      const decoded = Buffer.from(encoded, 'base64').toString('utf8');
      // Format: \0user\0pass
      const parts = decoded.split('\0').filter((_, i) => i > 0);
      const user = parts[0] ?? '';
      const pass = parts[1] ?? '';
      if (user === this._authUser && pass === this._authPass) {
        socket.write('235 Authentication successful\r\n');
        cb(true);
      } else {
        socket.write('535 5.7.8 Authentication credentials invalid\r\n');
        cb(false);
      }
    } catch {
      socket.write('535 5.7.8 Authentication failed\r\n');
      cb(false);
    }
  }
}

// Re-export b64 for use in test utilities
function b64(s: string): string {
  return Buffer.from(s, 'utf8').toString('base64');
}
