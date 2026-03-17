/**
 * @stardust/http - HttpServer
 *
 * A high-performance HTTP server built on Node.js `http` module.
 * Supports graceful shutdown, connection draining, and lifecycle integration.
 */

import { createServer, type Server, type IncomingMessage, type ServerResponse } from 'node:http';
import { EventEmitter } from 'node:events';
import type { Startable, Stoppable } from '@stardust/core';
import type { HttpServerOptions } from './types.js';
import { StardustRequest } from './request.js';
import { StardustResponse } from './response.js';
import { Context } from './context.js';
import type { Middleware } from './middleware.js';
import { MiddlewarePipeline } from './middleware.js';

// ---------------------------------------------------------------------------
// HttpServer
// ---------------------------------------------------------------------------

export type RequestHandler = (ctx: Context) => Promise<void> | void;

export interface HttpServerEvents {
  listening: (address: { host: string; port: number }) => void;
  close: () => void;
  error: (err: Error) => void;
  request: (ctx: Context) => void;
}

/**
 * High-performance HTTP server with middleware pipeline support.
 *
 * @example
 * const server = new HttpServer({ port: 3000 });
 * server.use(loggerMiddleware);
 * server.use(router.routes());
 * await server.start();
 */
export class HttpServer extends EventEmitter implements Startable, Stoppable {
  private readonly _options: Required<HttpServerOptions>;
  private _server: Server | null = null;
  private readonly _pipeline: MiddlewarePipeline;
  private readonly _connections = new Set<import('node:net').Socket>();
  private _listening = false;
  private _closing = false;

  constructor(options: HttpServerOptions = {}) {
    super();
    this._options = {
      port: options.port ?? 3000,
      host: options.host ?? '0.0.0.0',
      backlog: options.backlog ?? 511,
      keepAliveTimeout: options.keepAliveTimeout ?? 5000,
      headersTimeout: options.headersTimeout ?? 60000,
      requestTimeout: options.requestTimeout ?? 0,
      maxHeaderSize: options.maxHeaderSize ?? 16384,
    };
    this._pipeline = new MiddlewarePipeline();
  }

  // -------------------------------------------------------------------------
  // Middleware
  // -------------------------------------------------------------------------

  /**
   * Add middleware to the request pipeline.
   */
  use(middleware: Middleware, name?: string): this {
    this._pipeline.use(middleware, { name });
    return this;
  }

  // -------------------------------------------------------------------------
  // Lifecycle: Startable / Stoppable
  // -------------------------------------------------------------------------

  /**
   * Start the HTTP server (alias for `listen()`).
   */
  async start(): Promise<void> {
    await this.listen();
  }

  /**
   * Stop the HTTP server (alias for `close()`).
   */
  async stop(): Promise<void> {
    await this.close();
  }

  // -------------------------------------------------------------------------
  // Listen / Close
  // -------------------------------------------------------------------------

  /**
   * Start listening for connections.
   * Returns a promise that resolves when the server is listening.
   */
  listen(): Promise<{ host: string; port: number }> {
    return new Promise((resolve, reject) => {
      if (this._listening) {
        resolve(this.address()!);
        return;
      }

      const server = createServer(
        { maxHeaderSize: this._options.maxHeaderSize },
        this._handleRequest.bind(this),
      );

      server.keepAliveTimeout = this._options.keepAliveTimeout;
      server.headersTimeout = this._options.headersTimeout;
      if (this._options.requestTimeout > 0) {
        server.requestTimeout = this._options.requestTimeout;
      }

      // Track active connections for graceful shutdown
      server.on('connection', (socket) => {
        this._connections.add(socket);
        socket.once('close', () => this._connections.delete(socket));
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
          this._server = server;
          this._listening = true;
          const addr = { host: this._options.host, port: this._options.port };
          this.emit('listening', addr);
          resolve(addr);
        },
      );
    });
  }

  /**
   * Close the server, draining existing connections.
   * Returns a promise that resolves when all connections are closed.
   */
  close(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this._server || !this._listening) {
        resolve();
        return;
      }

      this._closing = true;

      // Stop accepting new connections
      this._server.close((err) => {
        this._listening = false;
        this._closing = false;
        this._server = null;
        this.emit('close');
        if (err) reject(err);
        else resolve();
      });

      // Drain idle keep-alive connections
      this._drainConnections();
    });
  }

  /**
   * Destroy all open connections immediately.
   */
  destroy(): void {
    for (const socket of this._connections) {
      socket.destroy();
    }
    this._connections.clear();
  }

  // -------------------------------------------------------------------------
  // Request handling
  // -------------------------------------------------------------------------

  private async _handleRequest(raw: IncomingMessage, rawRes: ServerResponse): Promise<void> {
    const request = new StardustRequest(raw, {
      trustProxy: false,
    });
    const response = new StardustResponse(rawRes);
    const ctx = new Context(request, response);

    this.emit('request', ctx);

    try {
      await this._pipeline.execute(ctx, async () => {
        // Default 404 if no middleware handled it
        if (!ctx.responded) {
          response.status(404).json({
            error: { code: 'NOT_FOUND', message: 'No handler found for this route' },
          });
        }
      });
    } catch (err) {
      // Unhandled error: send 500
      if (!ctx.responded) {
        try {
          const message =
            process.env['NODE_ENV'] === 'development' && err instanceof Error
              ? err.message
              : 'Internal Server Error';
          response.status(500).json({
            error: { code: 'INTERNAL_ERROR', message },
          });
        } catch {
          // Best-effort: if response write fails, just end
          try { rawRes.end(); } catch { /* ignore */ }
        }
      }
      this.emit('error', err instanceof Error ? err : new Error(String(err)));
    }
  }

  // -------------------------------------------------------------------------
  // Graceful drain
  // -------------------------------------------------------------------------

  private _drainConnections(): void {
    // For keep-alive connections, we nudge them to close by ending their current request
    for (const socket of this._connections) {
      // Signal keep-alive connections to close
      socket.end();
    }
  }

  // -------------------------------------------------------------------------
  // Accessors
  // -------------------------------------------------------------------------

  /**
   * Whether the server is currently listening.
   */
  get listening(): boolean {
    return this._listening;
  }

  /**
   * Number of active connections.
   */
  get connectionCount(): number {
    return this._connections.size;
  }

  /**
   * The bound address (or null if not listening).
   */
  address(): { host: string; port: number } | null {
    if (!this._listening) return null;
    const addr = this._server?.address();
    if (!addr || typeof addr === 'string') return null;
    return { host: addr.address, port: addr.port };
  }

  /**
   * The underlying Node.js http.Server instance.
   */
  get server(): Server | null {
    return this._server;
  }

  /**
   * The port configured for this server.
   */
  get port(): number {
    return this._options.port;
  }

  /**
   * The host configured for this server.
   */
  get host(): string {
    return this._options.host;
  }
}
