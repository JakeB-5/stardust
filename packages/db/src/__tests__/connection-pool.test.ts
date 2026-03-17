/**
 * Tests for ConnectionPool
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ConnectionPool } from '../connection-pool.js';
import { MemoryAdapter } from '../memory-adapter.js';

// ---------------------------------------------------------------------------
// Factory helper
// ---------------------------------------------------------------------------

function makeFactory(): () => MemoryAdapter {
  return () => new MemoryAdapter();
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('ConnectionPool', () => {
  let pool: ConnectionPool;

  afterEach(async () => {
    if (pool) {
      try {
        await pool.drain();
      } catch {
        // swallow drain errors in cleanup
      }
    }
  });

  // ---------------------------------------------------------------------------
  // Initialisation
  // ---------------------------------------------------------------------------

  describe('start()', () => {
    it('creates minimum connections on start', async () => {
      pool = new ConnectionPool(makeFactory(), { min: 2, max: 5 });
      await pool.start();
      const stats = pool.stats();
      expect(stats.total).toBe(2);
      expect(stats.idle).toBe(2);
    });

    it('defaults to min=1 when not specified', async () => {
      pool = new ConnectionPool(makeFactory());
      await pool.start();
      expect(pool.stats().total).toBeGreaterThanOrEqual(1);
    });
  });

  // ---------------------------------------------------------------------------
  // acquire() / release()
  // ---------------------------------------------------------------------------

  describe('acquire() / release()', () => {
    it('acquires an idle connection', async () => {
      pool = new ConnectionPool(makeFactory(), { min: 1, max: 5 });
      await pool.start();
      const conn = await pool.acquire();
      expect(conn).toBeDefined();
      expect(conn.adapter).toBeDefined();
      pool.release(conn);
    });

    it('marks connection as active while acquired', async () => {
      pool = new ConnectionPool(makeFactory(), { min: 1, max: 5 });
      await pool.start();
      const conn = await pool.acquire();
      expect(pool.stats().active).toBe(1);
      pool.release(conn);
    });

    it('marks connection as idle after release', async () => {
      pool = new ConnectionPool(makeFactory(), { min: 1, max: 5 });
      await pool.start();
      const conn = await pool.acquire();
      pool.release(conn);
      expect(pool.stats().idle).toBe(1);
      expect(pool.stats().active).toBe(0);
    });

    it('creates new connection when all are busy (under max)', async () => {
      pool = new ConnectionPool(makeFactory(), { min: 1, max: 5 });
      await pool.start();
      const conn1 = await pool.acquire();
      const conn2 = await pool.acquire();
      expect(pool.stats().total).toBe(2);
      pool.release(conn1);
      pool.release(conn2);
    });

    it('queues requests when at max capacity', async () => {
      pool = new ConnectionPool(makeFactory(), { min: 1, max: 1, acquireTimeoutMs: 200 });
      await pool.start();
      const conn = await pool.acquire();

      // This should queue and resolve when released
      const promise = pool.acquire();
      setTimeout(() => pool.release(conn), 50);
      const conn2 = await promise;
      expect(conn2).toBeDefined();
      pool.release(conn2);
    });

    it('times out when acquire exceeds timeout', async () => {
      pool = new ConnectionPool(makeFactory(), { min: 1, max: 1, acquireTimeoutMs: 50 });
      await pool.start();
      const conn = await pool.acquire();

      await expect(pool.acquire()).rejects.toThrow(/timeout/i);
      pool.release(conn);
    });

    it('throws when acquiring from draining pool', async () => {
      pool = new ConnectionPool(makeFactory(), { min: 1, max: 2 });
      await pool.start();
      // Start drain in background, then try acquire
      const drainPromise = pool.drain();
      await expect(pool.acquire()).rejects.toThrow(/draining/i);
      await drainPromise;
      pool = null as unknown as ConnectionPool; // prevent afterEach from double-draining
    });
  });

  // ---------------------------------------------------------------------------
  // withConnection()
  // ---------------------------------------------------------------------------

  describe('withConnection()', () => {
    it('runs callback with adapter and releases on success', async () => {
      pool = new ConnectionPool(makeFactory(), { min: 1, max: 2 });
      await pool.start();

      let gotAdapter = false;
      await pool.withConnection(async (adapter) => {
        gotAdapter = true;
        expect(adapter).toBeDefined();
      });

      expect(gotAdapter).toBe(true);
      expect(pool.stats().active).toBe(0);
    });

    it('releases connection on error and rethrows', async () => {
      pool = new ConnectionPool(makeFactory(), { min: 1, max: 2 });
      await pool.start();

      await expect(
        pool.withConnection(async () => {
          throw new Error('callback error');
        }),
      ).rejects.toThrow('callback error');

      expect(pool.stats().active).toBe(0);
    });

    it('executes queries inside withConnection', async () => {
      pool = new ConnectionPool(makeFactory(), { min: 1, max: 2 });
      await pool.start();

      const result = await pool.withConnection(async (adapter) => {
        (adapter as MemoryAdapter).seedTable('pool_test', [{ id: 1 }]);
        return adapter.query('SELECT * FROM pool_test');
      });

      expect(result.rows).toHaveLength(1);
    });
  });

  // ---------------------------------------------------------------------------
  // stats()
  // ---------------------------------------------------------------------------

  describe('stats()', () => {
    it('returns correct pool statistics', async () => {
      pool = new ConnectionPool(makeFactory(), { min: 2, max: 5 });
      await pool.start();

      const stats = pool.stats();
      expect(stats).toMatchObject({
        total: 2,
        active: 0,
        idle: 2,
        waiting: 0,
      });
    });

    it('updates stats as connections are acquired', async () => {
      pool = new ConnectionPool(makeFactory(), { min: 1, max: 5 });
      await pool.start();

      const conn = await pool.acquire();
      const stats = pool.stats();
      expect(stats.active).toBe(1);
      expect(stats.idle).toBe(0);
      pool.release(conn);
    });
  });

  // ---------------------------------------------------------------------------
  // drain()
  // ---------------------------------------------------------------------------

  describe('drain()', () => {
    it('drains all connections', async () => {
      pool = new ConnectionPool(makeFactory(), { min: 2, max: 3 });
      await pool.start();
      await pool.drain();
      expect(pool.stats().total).toBe(0);
      pool = null as unknown as ConnectionPool;
    });

    it('rejects queued requests on drain', async () => {
      pool = new ConnectionPool(makeFactory(), { min: 1, max: 1, acquireTimeoutMs: 5000 });
      await pool.start();
      const conn = await pool.acquire();

      const queuedPromise = pool.acquire();
      const drainPromise = pool.drain();

      await expect(queuedPromise).rejects.toThrow(/draining/i);
      pool.release(conn);
      await drainPromise;
      pool = null as unknown as ConnectionPool;
    });
  });

  // ---------------------------------------------------------------------------
  // destroy()
  // ---------------------------------------------------------------------------

  describe('destroy()', () => {
    it('removes destroyed connection from pool', async () => {
      pool = new ConnectionPool(makeFactory(), { min: 2, max: 5 });
      await pool.start();

      const conn = await pool.acquire();
      await pool.destroy(conn, false);

      expect(pool.stats().total).toBe(1);
      // Clean up the remaining connection
    });
  });
});
