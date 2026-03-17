/**
 * Tests for Router registration, grouping, and middleware
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Router } from '../router.js';
import { Route } from '../route.js';
import type { Context, Middleware } from '../types.js';

// ---------------------------------------------------------------------------
// Context mock factory
// ---------------------------------------------------------------------------

function makeCtx(
  method: string,
  url: string,
  overrides: Partial<Context> = {},
): Context & { _body: unknown; _status: number; _headers: Record<string, string> } {
  const ctx: Context & { _body: unknown; _status: number; _headers: Record<string, string> } = {
    req: { method, url, headers: {} },
    params: {},
    query: {},
    body: undefined,
    status: 200,
    headersSent: false,
    state: {},
    _body: undefined,
    _status: 200,
    _headers: {},
    async json(data, status = 200) {
      ctx._body = data;
      ctx._status = status;
      ctx.status = status;
      ctx.headersSent = true;
    },
    async text(data, status = 200) {
      ctx._body = data;
      ctx._status = status;
      ctx.status = status;
      ctx.headersSent = true;
    },
    async html(data, status = 200) {
      ctx._body = data;
      ctx._status = status;
      ctx.status = status;
      ctx.headersSent = true;
    },
    async redirect(url, status = 302) {
      ctx._headers['location'] = url;
      ctx._status = status;
      ctx.status = status;
      ctx.headersSent = true;
    },
    setHeader(name, value) {
      ctx._headers[name.toLowerCase()] = value;
    },
    getHeader(name) {
      return ctx._headers[name.toLowerCase()];
    },
    ...overrides,
  };
  return ctx;
}

async function dispatch(router: Router, method: string, url: string): Promise<ReturnType<typeof makeCtx>> {
  const ctx = makeCtx(method, url);
  const mw = router.routes();
  let nextCalled = false;
  await mw(ctx as Context, async () => { nextCalled = true; });
  (ctx as ReturnType<typeof makeCtx> & { _nextCalled: boolean })._nextCalled = nextCalled;
  return ctx;
}

// ---------------------------------------------------------------------------
// Suite
// ---------------------------------------------------------------------------

describe('Router', () => {
  let router: Router;

  beforeEach(() => {
    router = new Router();
  });

  // -------------------------------------------------------------------------
  // Basic registration
  // -------------------------------------------------------------------------

  describe('route registration', () => {
    it('registers a GET route', async () => {
      router.get('/users', async (ctx) => { await ctx.json({ ok: true }); });
      const ctx = await dispatch(router, 'GET', '/users');
      expect(ctx._body).toEqual({ ok: true });
    });

    it('registers a POST route', async () => {
      router.post('/users', async (ctx) => { await ctx.json({ created: true }, 201); });
      const ctx = await dispatch(router, 'POST', '/users');
      expect(ctx._status).toBe(201);
    });

    it('registers a PUT route', async () => {
      router.put('/users/:id', async (ctx) => { await ctx.json({ id: ctx.params.id }); });
      const ctx = await dispatch(router, 'PUT', '/users/42');
      expect(ctx._body).toEqual({ id: '42' });
    });

    it('registers a PATCH route', async () => {
      router.patch('/users/:id', async (ctx) => { await ctx.json({ patched: ctx.params.id }); });
      const ctx = await dispatch(router, 'PATCH', '/users/5');
      expect(ctx._body).toEqual({ patched: '5' });
    });

    it('registers a DELETE route', async () => {
      router.delete('/users/:id', async (ctx) => { await ctx.json(null, 204); });
      const ctx = await dispatch(router, 'DELETE', '/users/1');
      expect(ctx._status).toBe(204);
    });

    it('registers a HEAD route', async () => {
      router.head('/users', async (ctx) => { ctx.status = 200; ctx.headersSent = true; });
      const ctx = await dispatch(router, 'HEAD', '/users');
      expect(ctx.status).toBe(200);
    });

    it('registers an OPTIONS route', async () => {
      router.options('/users', async (ctx) => { await ctx.json({ methods: ['GET', 'POST'] }); });
      const ctx = await dispatch(router, 'OPTIONS', '/users');
      expect(ctx._body).toEqual({ methods: ['GET', 'POST'] });
    });

    it('returns 404 by calling next for unknown path', async () => {
      router.get('/users', async (ctx) => { await ctx.json({ ok: true }); });
      const ctx = makeCtx('GET', '/nonexistent');
      let nextCalled = false;
      await router.routes()(ctx as Context, async () => { nextCalled = true; });
      expect(nextCalled).toBe(true);
    });

    it('returns 405 for known path with wrong method', async () => {
      router.get('/users', async (ctx) => { await ctx.json({}); });
      const ctx = await dispatch(router, 'DELETE', '/users');
      expect(ctx._status).toBe(405);
      expect(ctx._headers['allow']).toContain('GET');
    });
  });

  // -------------------------------------------------------------------------
  // Path parameters
  // -------------------------------------------------------------------------

  describe('path parameters', () => {
    it('extracts a single path param', async () => {
      router.get('/items/:id', async (ctx) => { await ctx.json(ctx.params); });
      const ctx = await dispatch(router, 'GET', '/items/abc');
      expect(ctx._body).toEqual({ id: 'abc' });
    });

    it('extracts multiple path params', async () => {
      router.get('/a/:x/b/:y', async (ctx) => { await ctx.json(ctx.params); });
      const ctx = await dispatch(router, 'GET', '/a/foo/b/bar');
      expect(ctx._body).toEqual({ x: 'foo', y: 'bar' });
    });
  });

  // -------------------------------------------------------------------------
  // Router prefix
  // -------------------------------------------------------------------------

  describe('router prefix', () => {
    it('prepends prefix to all routes', async () => {
      const api = new Router({ prefix: '/api/v1' });
      api.get('/users', async (ctx) => { await ctx.json({ ok: true }); });
      const ctx = makeCtx('GET', '/api/v1/users');
      await api.routes()(ctx as Context, async () => {});
      expect(ctx._body).toEqual({ ok: true });
    });
  });

  // -------------------------------------------------------------------------
  // Grouping
  // -------------------------------------------------------------------------

  describe('group()', () => {
    it('creates routes under a prefix', async () => {
      router.group('/api', (r) => {
        r.get('/users', async (ctx) => { await ctx.json({ list: true }); });
        r.post('/users', async (ctx) => { await ctx.json({ created: true }); });
      });
      const getCtx = await dispatch(router, 'GET', '/api/users');
      expect(getCtx._body).toEqual({ list: true });
      const postCtx = await dispatch(router, 'POST', '/api/users');
      expect(postCtx._body).toEqual({ created: true });
    });

    it('supports nested groups', async () => {
      router.group('/v1', (r) => {
        r.group('/users', (u) => {
          u.get('/:id', async (ctx) => { await ctx.json({ id: ctx.params.id }); });
        });
      });
      const ctx = await dispatch(router, 'GET', '/v1/users/99');
      expect(ctx._body).toEqual({ id: '99' });
    });

    it('applies group-level middleware to all routes in the group', async () => {
      const calls: string[] = [];
      const mw: Middleware = async (ctx, next) => { calls.push('mw'); await next(); };

      router.group('/guarded', (r) => {
        r.get('/resource', async (ctx) => { await ctx.json({ ok: true }); });
      }, { middleware: [mw] });

      await dispatch(router, 'GET', '/guarded/resource');
      expect(calls).toEqual(['mw']);
    });
  });

  // -------------------------------------------------------------------------
  // Nested routers (use)
  // -------------------------------------------------------------------------

  describe('use()', () => {
    it('mounts a sub-router under a prefix', async () => {
      const sub = new Router();
      sub.get('/:id', async (ctx) => { await ctx.json({ id: ctx.params.id }); });

      router.use('/users', sub);
      const ctx = await dispatch(router, 'GET', '/users/77');
      expect(ctx._body).toEqual({ id: '77' });
    });

    it('does not affect routes outside the sub-router', async () => {
      const sub = new Router();
      sub.get('/list', async (ctx) => { await ctx.json({ list: true }); });

      router.get('/other', async (ctx) => { await ctx.json({ other: true }); });
      router.use('/api', sub);

      const otherCtx = await dispatch(router, 'GET', '/other');
      expect(otherCtx._body).toEqual({ other: true });
      const apiCtx = await dispatch(router, 'GET', '/api/list');
      expect(apiCtx._body).toEqual({ list: true });
    });
  });

  // -------------------------------------------------------------------------
  // Middleware
  // -------------------------------------------------------------------------

  describe('per-route middleware', () => {
    it('runs middleware before handler', async () => {
      const order: string[] = [];
      const mw: Middleware = async (ctx, next) => {
        order.push('before');
        await next();
        order.push('after');
      };

      router.get('/test', { middleware: [mw] }, async (ctx) => {
        order.push('handler');
        await ctx.json({});
      });

      await dispatch(router, 'GET', '/test');
      expect(order).toEqual(['before', 'handler', 'after']);
    });

    it('middleware can short-circuit the handler', async () => {
      const block: Middleware = async (ctx) => {
        await ctx.json({ blocked: true }, 403);
      };

      router.get('/protected', { middleware: [block] }, async (ctx) => {
        await ctx.json({ secret: true });
      });

      const ctx = await dispatch(router, 'GET', '/protected');
      expect(ctx._status).toBe(403);
      expect(ctx._body).toEqual({ blocked: true });
    });
  });

  // -------------------------------------------------------------------------
  // addRoute()
  // -------------------------------------------------------------------------

  describe('addRoute()', () => {
    it('accepts a pre-built Route object', async () => {
      const route = new Route('GET', '/items', async (ctx) => { await ctx.json({ items: [] }); });
      router.addRoute(route);
      const ctx = await dispatch(router, 'GET', '/items');
      expect(ctx._body).toEqual({ items: [] });
    });
  });

  // -------------------------------------------------------------------------
  // any()
  // -------------------------------------------------------------------------

  describe('any()', () => {
    it('registers the same handler for multiple methods', async () => {
      router.any(['GET', 'POST'], '/multi', async (ctx) => {
        await ctx.json({ method: ctx.req.method });
      });
      const getCtx = await dispatch(router, 'GET', '/multi');
      expect(getCtx._body).toEqual({ method: 'GET' });
      const postCtx = await dispatch(router, 'POST', '/multi');
      expect(postCtx._body).toEqual({ method: 'POST' });
    });
  });

  // -------------------------------------------------------------------------
  // allRoutes() / debug()
  // -------------------------------------------------------------------------

  describe('introspection', () => {
    it('allRoutes() returns all registered routes', () => {
      router.get('/a', async () => {});
      router.post('/b', async () => {});
      router.delete('/c', async () => {});
      expect(router.allRoutes()).toHaveLength(3);
    });

    it('debug() returns a string', () => {
      router.get('/users/:id', async () => {});
      expect(typeof router.debug()).toBe('string');
    });
  });
});
