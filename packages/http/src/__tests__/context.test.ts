/**
 * Context tests
 *
 * Tests the Context class: request/response access, state, shortcuts, assert/throw.
 */

import { describe, it, expect } from 'vitest';
import { HttpServer } from '../server.js';
import { HttpError } from '../context.js';
import type { Context } from '../context.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getPort(): number {
  return 19400 + Math.floor(Math.random() * 50);
}

async function withServer(
  handler: (ctx: Context) => void | Promise<void>,
): Promise<{ url: string; stop: () => Promise<void> }> {
  const p = getPort();
  const s = new HttpServer({ port: p, host: '127.0.0.1' });
  s.use(async (ctx) => { await handler(ctx); });
  await s.start();
  return { url: `http://127.0.0.1:${p}`, stop: () => s.stop() };
}

// ---------------------------------------------------------------------------
// Basic access
// ---------------------------------------------------------------------------

describe('Context - request/response access', () => {
  it('should expose request via ctx.request', async () => {
    const { url, stop } = await withServer((ctx) => {
      expect(ctx.request).toBeDefined();
      ctx.response.status(200).end();
    });
    await fetch(url + '/');
    await stop();
  });

  it('should expose response via ctx.response', async () => {
    const { url, stop } = await withServer((ctx) => {
      expect(ctx.response).toBeDefined();
      ctx.response.status(200).end();
    });
    await fetch(url + '/');
    await stop();
  });

  it('should provide req alias for request', async () => {
    const { url, stop } = await withServer((ctx) => {
      expect(ctx.req).toBe(ctx.request);
      ctx.response.status(200).end();
    });
    await fetch(url + '/');
    await stop();
  });

  it('should provide res alias for response', async () => {
    const { url, stop } = await withServer((ctx) => {
      expect(ctx.res).toBe(ctx.response);
      ctx.response.status(200).end();
    });
    await fetch(url + '/');
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Request shorthand properties
// ---------------------------------------------------------------------------

describe('Context - request shortcuts', () => {
  it('should expose ctx.method', async () => {
    let method = '';
    const { url, stop } = await withServer((ctx) => {
      method = ctx.method;
      ctx.response.status(200).end();
    });
    await fetch(url + '/', { method: 'POST', body: '{}' });
    expect(method).toBe('POST');
    await stop();
  });

  it('should expose ctx.path', async () => {
    let path = '';
    const { url, stop } = await withServer((ctx) => {
      path = ctx.path;
      ctx.response.status(200).end();
    });
    await fetch(url + '/test/path');
    expect(path).toBe('/test/path');
    await stop();
  });

  it('should expose ctx.query', async () => {
    let query: Record<string, string | string[]> = {};
    const { url, stop } = await withServer((ctx) => {
      query = ctx.query;
      ctx.response.status(200).end();
    });
    await fetch(url + '/?a=1&b=2');
    expect(query).toMatchObject({ a: '1', b: '2' });
    await stop();
  });

  it('should expose ctx.ip', async () => {
    let ip = '';
    const { url, stop } = await withServer((ctx) => {
      ip = ctx.ip;
      ctx.response.status(200).end();
    });
    await fetch(url + '/');
    expect(typeof ip).toBe('string');
    expect(ip.length).toBeGreaterThan(0);
    await stop();
  });

  it('should expose ctx.body (null when not parsed)', async () => {
    let body: unknown = 'initial';
    const { url, stop } = await withServer((ctx) => {
      body = ctx.body;
      ctx.response.status(200).end();
    });
    await fetch(url + '/');
    expect(body).toBeUndefined();
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Response shorthand methods
// ---------------------------------------------------------------------------

describe('Context - response shortcuts', () => {
  it('ctx.json() should send JSON', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.json({ ok: true });
    });
    const res = await fetch(url + '/');
    expect(await res.json()).toEqual({ ok: true });
    await stop();
  });

  it('ctx.text() should send text', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.text('hello');
    });
    const res = await fetch(url + '/');
    expect(await res.text()).toBe('hello');
    await stop();
  });

  it('ctx.html() should send HTML', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.html('<p>hi</p>');
    });
    const res = await fetch(url + '/');
    expect(res.headers.get('content-type')).toContain('text/html');
    await stop();
  });

  it('ctx.redirect() should redirect', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.redirect('/new');
    });
    const res = await fetch(url + '/', { redirect: 'manual' });
    expect(res.status).toBe(302);
    await stop();
  });

  it('ctx.status() should set status and return context for chaining', async () => {
    const { url, stop } = await withServer((ctx) => {
      const result = ctx.status(201);
      expect(result).toBe(ctx);
      ctx.json({ created: true });
    });
    const res = await fetch(url + '/');
    expect(res.status).toBe(201);
    await stop();
  });

  it('ctx.send() should detect type and send', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.send({ message: 'sent' });
    });
    const res = await fetch(url + '/');
    expect(await res.json()).toEqual({ message: 'sent' });
    await stop();
  });
});

// ---------------------------------------------------------------------------
// State management
// ---------------------------------------------------------------------------

describe('Context - state', () => {
  it('should store and retrieve values in state', async () => {
    let retrieved: unknown = null;
    const { url, stop } = await withServer((ctx) => {
      ctx.set('userId', 42);
      retrieved = ctx.get('userId');
      ctx.response.status(200).end();
    });
    await fetch(url + '/');
    expect(retrieved).toBe(42);
    await stop();
  });

  it('should return undefined for missing state keys', async () => {
    let retrieved: unknown = 'initial';
    const { url, stop } = await withServer((ctx) => {
      retrieved = ctx.get('missing');
      ctx.response.status(200).end();
    });
    await fetch(url + '/');
    expect(retrieved).toBeUndefined();
    await stop();
  });

  it('should check existence with has()', async () => {
    let hasKey = false;
    let hasOther = true;
    const { url, stop } = await withServer((ctx) => {
      ctx.set('key', 'value');
      hasKey = ctx.has('key');
      hasOther = ctx.has('other');
      ctx.response.status(200).end();
    });
    await fetch(url + '/');
    expect(hasKey).toBe(true);
    expect(hasOther).toBe(false);
    await stop();
  });

  it('should pass state between middlewares', async () => {
    let finalState: unknown = null;
    const p = getPort();
    const s = new HttpServer({ port: p, host: '127.0.0.1' });
    s.use(async (ctx, next) => {
      ctx.set('user', { id: 1, name: 'Alice' });
      await next();
    });
    s.use(async (ctx) => {
      finalState = ctx.get('user');
      ctx.response.status(200).end();
    });
    await s.start();
    await fetch(`http://127.0.0.1:${p}/`);
    await s.stop();
    expect(finalState).toEqual({ id: 1, name: 'Alice' });
  });
});

// ---------------------------------------------------------------------------
// throw() and assert()
// ---------------------------------------------------------------------------

describe('Context - throw() and assert()', () => {
  it('ctx.throw() should throw HttpError with status code', async () => {
    const p = getPort();
    const s = new HttpServer({ port: p, host: '127.0.0.1' });
    s.use(async (ctx, next) => {
      try { await next(); } catch (err) {
        if (err instanceof HttpError) {
          ctx.response.status(err.statusCode).json({ code: err.statusCode, message: err.message });
        }
      }
    });
    s.use(async (ctx) => {
      ctx.throw(404, 'Resource not found');
    });
    await s.start();
    const res = await fetch(`http://127.0.0.1:${p}/`);
    await s.stop();
    expect(res.status).toBe(404);
    const body = await res.json() as { code: number; message: string };
    expect(body.message).toBe('Resource not found');
  });

  it('ctx.throw() with no message uses default', async () => {
    const p = getPort();
    const s = new HttpServer({ port: p, host: '127.0.0.1' });
    s.use(async (ctx, next) => {
      try { await next(); } catch (err) {
        if (err instanceof HttpError) {
          ctx.response.status(err.statusCode).json({ status: err.statusCode });
        }
      }
    });
    s.use(async (ctx) => { ctx.throw(403); });
    await s.start();
    const res = await fetch(`http://127.0.0.1:${p}/`);
    await s.stop();
    expect(res.status).toBe(403);
  });

  it('ctx.assert() should not throw when condition is truthy', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.assert(true, 400, 'should not throw');
      ctx.response.status(200).json({ ok: true });
    });
    const res = await fetch(url + '/');
    expect(res.status).toBe(200);
    await stop();
  });

  it('ctx.assert() should throw HttpError when condition is falsy', async () => {
    const p = getPort();
    const s = new HttpServer({ port: p, host: '127.0.0.1' });
    s.use(async (ctx, next) => {
      try { await next(); } catch (err) {
        if (err instanceof HttpError) {
          ctx.response.status(err.statusCode).json({ message: err.message });
        }
      }
    });
    s.use(async (ctx) => {
      ctx.assert(false, 422, 'Validation failed');
    });
    await s.start();
    const res = await fetch(`http://127.0.0.1:${p}/`);
    await s.stop();
    expect(res.status).toBe(422);
  });

  it('ctx.responded should be false before sending response', async () => {
    let responded = true;
    const { url, stop } = await withServer((ctx) => {
      responded = ctx.responded;
      ctx.response.status(200).end();
    });
    await fetch(url + '/');
    expect(responded).toBe(false);
    await stop();
  });
});
