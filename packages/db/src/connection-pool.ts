/**
 * @stardust/db - Connection Pool
 *
 * Manages a pool of database adapter connections with:
 * - Min/max connection limits
 * - Idle timeout and acquire timeout
 * - Health checking via periodic ping
 * - Connection recycling on error
 * - Graceful drain on shutdown
 * - Queue for pending acquire requests
 */

import type { DatabaseAdapter, PoolConfig, PoolStats } from './types.js';

// ---------------------------------------------------------------------------
// Internal connection wrapper
// ---------------------------------------------------------------------------

interface PooledConnection {
  id: number;
  adapter: DatabaseAdapter;
  idle: boolean;
  createdAt: number;
  lastUsedAt: number;
  errorCount: number;
}

type AcquireRequest = {
  resolve: (conn: PooledConnection) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

// ---------------------------------------------------------------------------
// ConnectionPool
// ---------------------------------------------------------------------------

export class ConnectionPool {
  private readonly config: Required<PoolConfig>;
  private readonly factory: () => DatabaseAdapter;

  private connections: PooledConnection[] = [];
  private queue: AcquireRequest[] = [];
  private nextId = 1;
  private draining = false;
  private healthTimer: ReturnType<typeof setInterval> | null = null;
  private reapTimer: ReturnType<typeof setInterval> | null = null;

  constructor(factory: () => DatabaseAdapter, config: PoolConfig = {}) {
    this.factory = factory;
    this.config = {
      min: config.min ?? 1,
      max: config.max ?? 10,
      idleTimeoutMs: config.idleTimeoutMs ?? 30_000,
      acquireTimeoutMs: config.acquireTimeoutMs ?? 10_000,
      reapIntervalMs: config.reapIntervalMs ?? 10_000,
      pingIntervalMs: config.pingIntervalMs ?? 60_000,
    };
  }

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  /** Initialise pool – create minimum connections. */
  async start(): Promise<void> {
    const promises: Promise<void>[] = [];
    for (let i = 0; i < this.config.min; i++) {
      promises.push(this.createConnection().then(() => undefined));
    }
    await Promise.all(promises);

    // Reap idle connections periodically
    this.reapTimer = setInterval(() => {
      void this.reapIdleConnections();
    }, this.config.reapIntervalMs);

    // Health check
    this.healthTimer = setInterval(() => {
      void this.healthCheck();
    }, this.config.pingIntervalMs);
  }

  /** Gracefully drain and close all connections. */
  async drain(): Promise<void> {
    this.draining = true;

    if (this.reapTimer) {
      clearInterval(this.reapTimer);
      this.reapTimer = null;
    }
    if (this.healthTimer) {
      clearInterval(this.healthTimer);
      this.healthTimer = null;
    }

    // Reject all pending acquire requests
    for (const req of this.queue) {
      clearTimeout(req.timer);
      req.reject(new Error('Pool is draining'));
    }
    this.queue = [];

    // Wait for all active connections to become idle, then close them
    await this.waitForIdle();

    const closePromises = this.connections.map(conn => this.destroyConnection(conn));
    await Promise.allSettled(closePromises);
    this.connections = [];
  }

  // ---------------------------------------------------------------------------
  // Acquire / Release
  // ---------------------------------------------------------------------------

  /** Acquire an idle connection or wait until one is available. */
  async acquire(): Promise<PooledConnection> {
    if (this.draining) {
      throw new Error('Pool is draining – cannot acquire connection');
    }

    // Try to get an idle connection
    const idle = this.connections.find(c => c.idle);
    if (idle) {
      idle.idle = false;
      idle.lastUsedAt = Date.now();
      return idle;
    }

    // Create a new connection if under limit
    if (this.connections.length < this.config.max) {
      const conn = await this.createConnection();
      conn.idle = false;
      conn.lastUsedAt = Date.now();
      return conn;
    }

    // Queue the request with a timeout
    return new Promise<PooledConnection>((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.queue.findIndex(r => r.resolve === resolve);
        if (idx !== -1) this.queue.splice(idx, 1);
        reject(new Error(`Acquire timeout after ${this.config.acquireTimeoutMs}ms`));
      }, this.config.acquireTimeoutMs);

      this.queue.push({ resolve, reject, timer });
    });
  }

  /** Release a connection back to the pool. */
  release(conn: PooledConnection): void {
    if (!this.connections.includes(conn)) return;

    conn.idle = true;
    conn.lastUsedAt = Date.now();

    // Dispatch to next queued requester
    if (this.queue.length > 0) {
      const next = this.queue.shift()!;
      clearTimeout(next.timer);
      conn.idle = false;
      conn.lastUsedAt = Date.now();
      next.resolve(conn);
      return;
    }

    // If draining and this was the last active connection, nothing to do.
  }

  /** Destroy a broken connection and optionally replace it. */
  async destroy(conn: PooledConnection, replace = true): Promise<void> {
    const idx = this.connections.indexOf(conn);
    if (idx !== -1) this.connections.splice(idx, 1);
    await this.destroyConnection(conn);

    if (replace && !this.draining && this.connections.length < this.config.min) {
      try {
        await this.createConnection();
      } catch {
        // best-effort replacement
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Run with connection (convenience)
  // ---------------------------------------------------------------------------

  async withConnection<T>(fn: (adapter: DatabaseAdapter) => Promise<T>): Promise<T> {
    const conn = await this.acquire();
    try {
      const result = await fn(conn.adapter);
      this.release(conn);
      return result;
    } catch (err) {
      conn.errorCount++;
      if (conn.errorCount > 3) {
        await this.destroy(conn, true);
      } else {
        this.release(conn);
      }
      throw err;
    }
  }

  // ---------------------------------------------------------------------------
  // Stats
  // ---------------------------------------------------------------------------

  stats(): PoolStats {
    const active = this.connections.filter(c => !c.idle).length;
    const idle = this.connections.filter(c => c.idle).length;
    return {
      total: this.connections.length,
      active,
      idle,
      waiting: this.queue.length,
    };
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private async createConnection(): Promise<PooledConnection> {
    const adapter = this.factory();
    await adapter.connect();
    const conn: PooledConnection = {
      id: this.nextId++,
      adapter,
      idle: true,
      createdAt: Date.now(),
      lastUsedAt: Date.now(),
      errorCount: 0,
    };
    this.connections.push(conn);
    return conn;
  }

  private async destroyConnection(conn: PooledConnection): Promise<void> {
    try {
      await conn.adapter.disconnect();
    } catch {
      // swallow disconnect errors
    }
  }

  private async reapIdleConnections(): Promise<void> {
    const now = Date.now();
    const toReap = this.connections.filter(
      c => c.idle && (now - c.lastUsedAt) > this.config.idleTimeoutMs && this.connections.length > this.config.min,
    );

    for (const conn of toReap) {
      const idx = this.connections.indexOf(conn);
      if (idx !== -1) this.connections.splice(idx, 1);
      await this.destroyConnection(conn);
    }
  }

  private async healthCheck(): Promise<void> {
    const idleConns = this.connections.filter(c => c.idle);
    for (const conn of idleConns) {
      try {
        const alive = await conn.adapter.ping();
        if (!alive) {
          await this.destroy(conn, true);
        }
      } catch {
        await this.destroy(conn, true);
      }
    }
  }

  private waitForIdle(maxWaitMs = 5000): Promise<void> {
    return new Promise(resolve => {
      const start = Date.now();
      const check = () => {
        const hasActive = this.connections.some(c => !c.idle);
        if (!hasActive || Date.now() - start > maxWaitMs) {
          resolve();
        } else {
          setTimeout(check, 50);
        }
      };
      check();
    });
  }
}
