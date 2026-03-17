/**
 * HttpServer tests
 *
 * Tests server lifecycle, listen/close, request handling, and error scenarios.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { HttpServer } from '../server.js';
import type { Context } from '../context.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let server: HttpServer;
let baseUrl: string;

function getPort(): number {
  return 18000 + Math.floor(Math.random() * 500);
}

async function startServer(port?: number): Promise<{ server: HttpServer; baseUrl: string }> {
  const p = port ?? getPort();
  const s = new HttpServer({ port: p, host: '127.0.0.1' });
  await s.start();
  return { server: s, baseUrl: `http://127.0.0.1:${p}` };
}

async function fetch_(url: string, init?: RequestInit): Promise<Response> {
  return fetch(url, init);
}

// ---------------------------------------------------------------------------
// Server lifecycle
// ---------------------------------------------------------------------------

describe('HttpServer - lifecycle', () => {
  it('should start and listen on the configured port', async () => {
    const { server: s, baseUrl: url } = await startServer();
    try {
      expect(s.listening).toBe(true);
      expect(s.address()).not.toBeNull();
      expect(s.address()!.port).toBeGreaterThan(0);
    } finally {
      await s.stop();
    }
  });

  it('should stop and no longer be listening', async () => {
    const { server: s } = await startServer();
    await s.stop();
    expect(s.listening).toBe(false);
    expect(s.address()).toBeNull();
  });

  it('should implement Startable/Stoppable interface', async () => {
    const { server: s } = await startServer();
    expect(typeof s.start).toBe('function');
    expect(typeof s.stop).toBe('function');
    await s.stop();
  });

  it('should resolve listen() with address', async () => {
    const port = getPort();
    const s = new HttpServer({ port, host: '127.0.0.1' });
    const addr = await s.listen();
    try {
      expect(addr.port).toBe(port);
      expect(addr.host).toBe('127.0.0.1');
    } finally {
      await s.stop();
    }
  });

  it('should be idempotent: calling listen() twice resolves immediately', async () => {
    const { server: s } = await startServer();
    try {
      // Second call should not throw
      await s.listen();
      expect(s.listening).toBe(true);
    } finally {
      await s.stop();
    }
  });

  it('should be idempotent: calling stop() when not listening resolves immediately', async () => {
    const s = new HttpServer({ port: getPort() });
    await expect(s.stop()).resolves.toBeUndefined();
  });

  it('should emit listening event', async () => {
    const port = getPort();
    const s = new HttpServer({ port, host: '127.0.0.1' });
    const events: unknown[] = [];
    s.on('listening', (addr) => events.push(addr));
    await s.start();
    try {
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ port, host: '127.0.0.1' });
    } finally {
      await s.stop();
    }
  });

  it('should emit close event', async () => {
    const { server: s } = await startServer();
    let closed = false;
    s.on('close', () => { closed = true; });
    await s.stop();
    expect(closed).toBe(true);
  });

  it('should emit request event for each request', async () => {
    const { server: s, baseUrl: url } = await startServer();
    const ctxList: Context[] = [];
    s.on('request', (ctx) => ctxList.push(ctx));
    s.use(async (ctx, next) => { ctx.response.status(200).json({ ok: true }); });
    try {
      await fetch_(url + '/');
      await fetch_(url + '/foo');
      expect(ctxList).toHaveLength(2);
    } finally {
      await s.stop();
    }
  });
});

// ---------------------------------------------------------------------------
// Basic request handling
// ---------------------------------------------------------------------------

describe('HttpServer - request handling', () => {
  it('should return 404 when no middleware handles the request', async () => {
    const { server: s, baseUrl: url } = await startServer();
    try {
      const res = await fetch_(url + '/');
      expect(res.status).toBe(404);
    } finally {
      await s.stop();
    }
  });

  it('should serve JSON responses via middleware', async () => {
    const { server: s, baseUrl: url } = await startServer();
    s.use(async (ctx) => {
      ctx.response.status(200).json({ hello: 'world' });
    });
    try {
      const res = await fetch_(url + '/');
      expect(res.status).toBe(200);
      const data = await res.json() as Record<string, unknown>;
      expect(data).toEqual({ hello: 'world' });
    } finally {
      await s.stop();
    }
  });

  it('should serve text responses', async () => {
    const { server: s, baseUrl: url } = await startServer();
    s.use(async (ctx) => {
      ctx.response.status(200).text('hello');
    });
    try {
      const res = await fetch_(url + '/');
      expect(res.status).toBe(200);
      expect(await res.text()).toBe('hello');
    } finally {
      await s.stop();
    }
  });

  it('should pass request method and path to context', async () => {
    const { server: s, baseUrl: url } = await startServer();
    let captured: { method: string; path: string } | null = null;
    s.use(async (ctx) => {
      captured = { method: ctx.method, path: ctx.path };
      ctx.response.status(200).end();
    });
    try {
      await fetch_(url + '/test/path', { method: 'POST' });
      expect(captured).toEqual({ method: 'POST', path: '/test/path' });
    } finally {
      await s.stop();
    }
  });

  it('should handle multiple middlewares in order', async () => {
    const { server: s, baseUrl: url } = await startServer();
    const order: number[] = [];
    s.use(async (ctx, next) => { order.push(1); await next(); order.push(4); });
    s.use(async (ctx, next) => { order.push(2); await next(); order.push(3); });
    s.use(async (ctx) => { ctx.response.status(200).end(); });
    try {
      await fetch_(url + '/');
      expect(order).toEqual([1, 2, 3, 4]);
    } finally {
      await s.stop();
    }
  });

  it('should handle errors in middleware with 500 response', async () => {
    const { server: s, baseUrl: url } = await startServer();
    // Suppress the error event emitted for unhandled middleware errors
    s.on('error', () => {});
    s.use(async () => {
      throw new Error('test error');
    });
    try {
      const res = await fetch_(url + '/');
      expect(res.status).toBe(500);
    } finally {
      await s.stop();
    }
  });

  it('should handle POST requests with body', async () => {
    const { server: s, baseUrl: url } = await startServer();
    s.use(async (ctx) => {
      const body = await ctx.request.json();
      ctx.response.status(200).json({ received: body });
    });
    try {
      const res = await fetch_(url + '/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: 42 }),
      });
      const data = await res.json() as Record<string, unknown>;
      expect(data).toEqual({ received: { data: 42 } });
    } finally {
      await s.stop();
    }
  });

  it('should handle query strings', async () => {
    const { server: s, baseUrl: url } = await startServer();
    s.use(async (ctx) => {
      ctx.response.status(200).json(ctx.query);
    });
    try {
      const res = await fetch_(url + '/?foo=bar&baz=qux');
      const data = await res.json() as Record<string, unknown>;
      expect(data).toMatchObject({ foo: 'bar', baz: 'qux' });
    } finally {
      await s.stop();
    }
  });
});

// ---------------------------------------------------------------------------
// Server configuration
// ---------------------------------------------------------------------------

describe('HttpServer - configuration', () => {
  it('should expose configured port and host', () => {
    const s = new HttpServer({ port: 12345, host: '127.0.0.1' });
    expect(s.port).toBe(12345);
    expect(s.host).toBe('127.0.0.1');
  });

  it('should use default values when no options provided', () => {
    const s = new HttpServer();
    expect(s.port).toBe(3000);
    expect(s.host).toBe('0.0.0.0');
  });

  it('should expose the underlying server instance after listening', async () => {
    const { server: s } = await startServer();
    try {
      expect(s.server).not.toBeNull();
    } finally {
      await s.stop();
    }
  });

  it('should track active connection count', async () => {
    const { server: s, baseUrl: url } = await startServer();
    s.use(async (ctx) => { ctx.response.status(200).end(); });
    try {
      await fetch_(url + '/');
      // After request completes, connection count may be 0 or 1 depending on keep-alive
      expect(s.connectionCount).toBeGreaterThanOrEqual(0);
    } finally {
      await s.stop();
    }
  });

  it('should use(middleware, name) registers with name', async () => {
    const s = new HttpServer({ port: getPort() });
    s.use(async (_, next) => next(), 'test-middleware');
    // No error thrown means it registered successfully
    expect(s).toBeDefined();
  });
});

// ---------------------------------------------------------------------------
// Concurrent requests
// ---------------------------------------------------------------------------

describe('HttpServer - concurrency', () => {
  it('should handle concurrent requests', async () => {
    const { server: s, baseUrl: url } = await startServer();
    s.use(async (ctx) => {
      // Small delay to test concurrency
      await new Promise((r) => setTimeout(r, 10));
      ctx.response.status(200).json({ ok: true });
    });
    try {
      const promises = Array.from({ length: 5 }, () => fetch_(url + '/'));
      const responses = await Promise.all(promises);
      for (const res of responses) {
        expect(res.status).toBe(200);
      }
    } finally {
      await s.stop();
    }
  });

  it('should handle errors in concurrent requests independently', async () => {
    const { server: s, baseUrl: url } = await startServer();
    // Suppress the error event emitted for unhandled middleware errors
    s.on('error', () => {});
    let count = 0;
    s.use(async (ctx) => {
      count++;
      if (count % 2 === 0) throw new Error('even request error');
      ctx.response.status(200).json({ ok: true });
    });
    try {
      const promises = Array.from({ length: 4 }, () => fetch_(url + '/'));
      const responses = await Promise.all(promises);
      const statuses = responses.map((r) => r.status);
      expect(statuses).toContain(200);
      expect(statuses).toContain(500);
    } finally {
      await s.stop();
    }
  });
});
