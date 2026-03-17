/**
 * Integration tests — full request flow through Router + OpenAPI generation
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { Router } from '../router.js';
import { OpenAPIGenerator } from '../openapi.js';
import { Route } from '../route.js';
import { RouteBuilder, route } from '../decorators.js';
import { json, notFound, badRequest } from '../response-helpers.js';
import { s } from '@stardust/validation';
import type { Context, Middleware } from '../types.js';

// ---------------------------------------------------------------------------
// Context factory
// ---------------------------------------------------------------------------

function makeCtx(
  method: string,
  url: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Context & { _body: unknown; _status: number; _headers: Record<string, string> } {
  const ctx: Context & { _body: unknown; _status: number; _headers: Record<string, string> } = {
    req: { method, url, headers },
    params: {},
    query: {},
    body,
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
  };
  return ctx;
}

async function dispatch(
  router: Router,
  method: string,
  url: string,
  body?: unknown,
): Promise<ReturnType<typeof makeCtx>> {
  const ctx = makeCtx(method, url, body);
  let nextCalled = false;
  await router.routes()(ctx as Context, async () => {
    nextCalled = true;
  });
  (ctx as ReturnType<typeof makeCtx> & { _nextCalled: boolean })._nextCalled = nextCalled;
  return ctx;
}

// ---------------------------------------------------------------------------
// Integration Suite
// ---------------------------------------------------------------------------

describe('Integration: full request flow', () => {
  // -------------------------------------------------------------------------
  // Basic CRUD flow
  // -------------------------------------------------------------------------

  describe('basic CRUD flow', () => {
    let router: Router;
    const db: Record<string, { id: string; name: string }> = {};
    let nextId = 1;

    beforeEach(() => {
      router = new Router();
      Object.keys(db).forEach((k) => delete db[k]);
      nextId = 1;

      router.get('/items', async (ctx) => {
        await ctx.json(Object.values(db));
      });

      router.post('/items', async (ctx) => {
        const body = ctx.body as { name: string };
        const id = String(nextId++);
        db[id] = { id, name: body.name };
        await ctx.json(db[id], 201);
      });

      router.get('/items/:id', async (ctx) => {
        const item = db[ctx.params.id];
        if (!item) { await ctx.json({ error: 'Not Found' }, 404); return; }
        await ctx.json(item);
      });

      router.put('/items/:id', async (ctx) => {
        const item = db[ctx.params.id];
        if (!item) { await ctx.json({ error: 'Not Found' }, 404); return; }
        const body = ctx.body as { name: string };
        db[ctx.params.id] = { ...item, name: body.name };
        await ctx.json(db[ctx.params.id]);
      });

      router.delete('/items/:id', async (ctx) => {
        delete db[ctx.params.id];
        await ctx.json(null, 204);
      });
    });

    it('GET /items returns empty list initially', async () => {
      const ctx = await dispatch(router, 'GET', '/items');
      expect(ctx._body).toEqual([]);
      expect(ctx._status).toBe(200);
    });

    it('POST /items creates an item', async () => {
      const ctx = await dispatch(router, 'POST', '/items', { name: 'Widget' });
      expect(ctx._status).toBe(201);
      expect((ctx._body as { name: string }).name).toBe('Widget');
    });

    it('GET /items/:id returns item', async () => {
      await dispatch(router, 'POST', '/items', { name: 'Widget' });
      const ctx = await dispatch(router, 'GET', '/items/1');
      expect(ctx._status).toBe(200);
      expect((ctx._body as { name: string }).name).toBe('Widget');
    });

    it('GET /items/:id returns 404 for missing item', async () => {
      const ctx = await dispatch(router, 'GET', '/items/999');
      expect(ctx._status).toBe(404);
    });

    it('DELETE /items/:id removes item', async () => {
      await dispatch(router, 'POST', '/items', { name: 'ToDelete' });
      await dispatch(router, 'DELETE', '/items/1');
      const ctx = await dispatch(router, 'GET', '/items/1');
      expect(ctx._status).toBe(404);
    });
  });

  // -------------------------------------------------------------------------
  // Middleware chain
  // -------------------------------------------------------------------------

  describe('middleware chain', () => {
    it('runs auth middleware before protected routes', async () => {
      const router = new Router();
      const log: string[] = [];

      const authMw: Middleware = async (ctx, next) => {
        const token = ctx.req.headers['authorization'];
        if (!token) {
          await ctx.json({ error: 'Unauthorized' }, 401);
          return;
        }
        ctx.state.userId = 'user-1';
        log.push('auth');
        await next();
      };

      router.get('/profile', { middleware: [authMw] }, async (ctx) => {
        log.push('handler');
        await ctx.json({ userId: ctx.state.userId });
      });

      // Without token
      const unauthCtx = await dispatch(router, 'GET', '/profile');
      expect(unauthCtx._status).toBe(401);
      expect(log).not.toContain('handler');

      // With token
      const ctx = makeCtx('GET', '/profile', undefined, { authorization: 'Bearer x' });
      await router.routes()(ctx as Context, async () => {});
      expect(ctx._status).toBe(200);
      expect(log).toContain('handler');
    });
  });

  // -------------------------------------------------------------------------
  // Validation
  // -------------------------------------------------------------------------

  describe('body validation', () => {
    it('rejects invalid body with 422', async () => {
      const router = new Router();
      const schema = s.object({ name: s.string().min(3) });

      router.post('/users', { body: schema }, async (ctx) => {
        await ctx.json({ created: true }, 201);
      });

      // Valid body passes
      const validCtx = await dispatch(router, 'POST', '/users', { name: 'Alice' });
      expect(validCtx._status).toBe(201);

      // Invalid body (name too short) is rejected
      const invalidCtx = await dispatch(router, 'POST', '/users', { name: 'Ab' });
      expect(invalidCtx._status).toBe(422);
    });
  });

  // -------------------------------------------------------------------------
  // RouteBuilder (decorators) integration
  // -------------------------------------------------------------------------

  describe('RouteBuilder integration', () => {
    it('builds and dispatches a route via RouteBuilder', async () => {
      const router = new Router();
      const schema = s.object({ title: s.string() });

      const createPost = route('POST', '/posts')
        .describe({ summary: 'Create post', tags: ['posts'] })
        .validate({ body: schema })
        .handle(async (ctx) => {
          const body = ctx.body as { title: string };
          await ctx.json({ id: '1', title: body.title }, 201);
        });

      router.addRoute(createPost);

      const ctx = await dispatch(router, 'POST', '/posts', { title: 'Hello World' });
      expect(ctx._status).toBe(201);
      expect((ctx._body as { title: string }).title).toBe('Hello World');
    });
  });

  // -------------------------------------------------------------------------
  // Router + OpenAPI
  // -------------------------------------------------------------------------

  describe('Router + OpenAPI generation', () => {
    it('generates spec from router routes', () => {
      const router = new Router();

      router.get('/users', { meta: { summary: 'List users', tags: ['users'] } }, async () => {});
      router.post('/users', { meta: { summary: 'Create user', tags: ['users'] } }, async () => {});
      router.get('/users/:id', { meta: { summary: 'Get user' } }, async () => {});

      const gen = new OpenAPIGenerator({ info: { title: 'My API', version: '2.0.0' } });
      gen.addRoutes(router.allRoutes());

      const spec = gen.toJSON();
      expect(spec.paths['/users']?.get).toBeDefined();
      expect(spec.paths['/users']?.post).toBeDefined();
      expect(spec.paths['/users/{id}']?.get).toBeDefined();
    });

    it('spec JSON is parseable', () => {
      const router = new Router();
      router.get('/health', async (ctx) => { await ctx.json({ ok: true }); });

      const gen = new OpenAPIGenerator({ info: { title: 'Health API', version: '1.0.0' } });
      gen.addRoutes(router.allRoutes());

      expect(() => JSON.parse(gen.toJSONString())).not.toThrow();
    });
  });

  // -------------------------------------------------------------------------
  // Grouped routes
  // -------------------------------------------------------------------------

  describe('grouped routes flow', () => {
    it('routes within a group are reachable', async () => {
      const router = new Router();

      router.group('/api/v1', (r) => {
        r.get('/ping', async (ctx) => { await ctx.json({ pong: true }); });
        r.get('/users/:id', async (ctx) => { await ctx.json({ id: ctx.params.id }); });
      });

      const pingCtx = await dispatch(router, 'GET', '/api/v1/ping');
      expect(pingCtx._body).toEqual({ pong: true });

      const userCtx = await dispatch(router, 'GET', '/api/v1/users/123');
      expect((userCtx._body as { id: string }).id).toBe('123');
    });
  });

  // -------------------------------------------------------------------------
  // Response helpers
  // -------------------------------------------------------------------------

  describe('response helpers', () => {
    it('json() helper creates correct structure', () => {
      const resp = json({ hello: 'world' }, 200);
      expect(resp._type).toBe('json');
      expect(resp.data).toEqual({ hello: 'world' });
      expect(resp.status).toBe(200);
      expect(resp.headers['content-type']).toContain('application/json');
    });

    it('notFound() creates 404 response', () => {
      const resp = notFound('Resource not found');
      expect(resp.status).toBe(404);
      expect((resp.data as { error: string }).error).toBe('Resource not found');
    });

    it('badRequest() creates 400 response', () => {
      const resp = badRequest('Invalid input');
      expect(resp.status).toBe(400);
    });
  });
});
