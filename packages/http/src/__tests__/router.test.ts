/**
 * Router tests
 *
 * Tests path matching, path parameters, wildcards, HTTP methods,
 * route groups, and middleware composition.
 */

import { describe, it, expect } from 'vitest';
import { Router } from '../router.js';
import { HttpServer } from '../server.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getPort(): number {
  return 19500 + Math.floor(Math.random() * 50);
}

async function withRouter(
  setup: (router: Router) => void,
): Promise<{ url: string; stop: () => Promise<void> }> {
  const p = getPort();
  const s = new HttpServer({ port: p, host: '127.0.0.1' });
  const router = new Router();
  setup(router);
  s.use(router.routes());
  await s.start();
  return { url: `http://127.0.0.1:${p}`, stop: () => s.stop() };
}

// ---------------------------------------------------------------------------
// Basic routing
// ---------------------------------------------------------------------------

describe('Router - basic routing', () => {
  it('should match GET route', async () => {
    const { url, stop } = await withRouter((r) => {
      r.get('/hello', async (ctx) => { ctx.json({ method: 'GET' }); });
    });
    const res = await fetch(url + '/hello');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ method: 'GET' });
    await stop();
  });

  it('should match POST route', async () => {
    const { url, stop } = await withRouter((r) => {
      r.post('/data', async (ctx) => { ctx.json({ method: 'POST' }); });
    });
    const res = await fetch(url + '/data', { method: 'POST', body: '{}' });
    expect(res.status).toBe(200);
    await stop();
  });

  it('should match PUT route', async () => {
    const { url, stop } = await withRouter((r) => {
      r.put('/resource', async (ctx) => { ctx.json({ method: 'PUT' }); });
    });
    const res = await fetch(url + '/resource', { method: 'PUT', body: '{}' });
    expect(res.status).toBe(200);
    await stop();
  });

  it('should match PATCH route', async () => {
    const { url, stop } = await withRouter((r) => {
      r.patch('/item', async (ctx) => { ctx.json({ ok: true }); });
    });
    const res = await fetch(url + '/item', { method: 'PATCH', body: '{}' });
    expect(res.status).toBe(200);
    await stop();
  });

  it('should match DELETE route', async () => {
    const { url, stop } = await withRouter((r) => {
      r.delete('/item', async (ctx) => { ctx.json({ deleted: true }); });
    });
    const res = await fetch(url + '/item', { method: 'DELETE' });
    expect(res.status).toBe(200);
    await stop();
  });

  it('should return 404 for unmatched route', async () => {
    const { url, stop } = await withRouter((r) => {
      r.get('/exists', async (ctx) => { ctx.json({ ok: true }); });
    });
    const res = await fetch(url + '/does-not-exist');
    expect(res.status).toBe(404);
    await stop();
  });

  it('should match root route', async () => {
    const { url, stop } = await withRouter((r) => {
      r.get('/', async (ctx) => { ctx.json({ root: true }); });
    });
    const res = await fetch(url + '/');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ root: true });
    await stop();
  });

  it('should match all() for any HTTP method', async () => {
    const { url, stop } = await withRouter((r) => {
      r.all('/any', async (ctx) => { ctx.json({ method: ctx.method }); });
    });

    const get = await fetch(url + '/any');
    const post = await fetch(url + '/any', { method: 'POST', body: '{}' });
    expect(get.status).toBe(200);
    expect(post.status).toBe(200);
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Path parameters
// ---------------------------------------------------------------------------

describe('Router - path parameters', () => {
  it('should extract a single path parameter', async () => {
    const { url, stop } = await withRouter((r) => {
      r.get('/users/:id', async (ctx) => {
        ctx.json({ id: ctx.params.id });
      });
    });
    const res = await fetch(url + '/users/42');
    expect(await res.json()).toEqual({ id: '42' });
    await stop();
  });

  it('should extract multiple path parameters', async () => {
    const { url, stop } = await withRouter((r) => {
      r.get('/orgs/:org/repos/:repo', async (ctx) => {
        ctx.json({ org: ctx.params.org, repo: ctx.params.repo });
      });
    });
    const res = await fetch(url + '/orgs/myorg/repos/myrepo');
    expect(await res.json()).toEqual({ org: 'myorg', repo: 'myrepo' });
    await stop();
  });

  it('should decode URL-encoded path parameters', async () => {
    const { url, stop } = await withRouter((r) => {
      r.get('/items/:name', async (ctx) => {
        ctx.json({ name: ctx.params.name });
      });
    });
    const res = await fetch(url + '/items/hello%20world');
    expect(await res.json()).toEqual({ name: 'hello world' });
    await stop();
  });

  it('should not match a route when a segment is missing', async () => {
    const { url, stop } = await withRouter((r) => {
      r.get('/users/:id/posts/:postId', async (ctx) => {
        ctx.json({ ok: true });
      });
    });
    const res = await fetch(url + '/users/42');
    expect(res.status).toBe(404);
    await stop();
  });

  it('should prefer static routes over param routes', async () => {
    const { url, stop } = await withRouter((r) => {
      r.get('/users/me', async (ctx) => { ctx.json({ user: 'me' }); });
      r.get('/users/:id', async (ctx) => { ctx.json({ user: ctx.params.id }); });
    });

    const me = await fetch(url + '/users/me');
    const other = await fetch(url + '/users/42');
    expect(await me.json()).toEqual({ user: 'me' });
    expect(await other.json()).toEqual({ user: '42' });
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Wildcard routes
// ---------------------------------------------------------------------------

describe('Router - wildcard routes', () => {
  it('should match wildcard route', async () => {
    const { url, stop } = await withRouter((r) => {
      r.get('/files/*', async (ctx) => {
        ctx.json({ wildcard: ctx.params['*'] });
      });
    });
    const res = await fetch(url + '/files/a/b/c.txt');
    expect(res.status).toBe(200);
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Route groups with prefix
// ---------------------------------------------------------------------------

describe('Router - prefix/groups', () => {
  it('should prefix routes in a sub-router', async () => {
    const p = getPort();
    const s = new HttpServer({ port: p, host: '127.0.0.1' });
    const router = new Router();
    const api = router.prefix('/api');
    api.get('/users', async (ctx) => { ctx.json({ users: [] }); });
    s.use(router.routes());
    await s.start();

    const res = await fetch(`http://127.0.0.1:${p}/api/users`);
    await s.stop();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ users: [] });
  });

  it('should handle nested prefixes', async () => {
    const p = getPort();
    const s = new HttpServer({ port: p, host: '127.0.0.1' });
    const router = new Router();
    const v1 = router.prefix('/v1');
    const users = v1.prefix('/users');
    users.get('/:id', async (ctx) => { ctx.json({ id: ctx.params.id }); });
    s.use(router.routes());
    await s.start();

    const res = await fetch(`http://127.0.0.1:${p}/v1/users/99`);
    await s.stop();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: '99' });
  });
});

// ---------------------------------------------------------------------------
// Middleware in routes
// ---------------------------------------------------------------------------

describe('Router - route middleware', () => {
  it('should run middleware before the handler', async () => {
    const order: string[] = [];
    const { url, stop } = await withRouter((r) => {
      r.get(
        '/guarded',
        async (ctx, next) => { order.push('mw'); await next(); },
        async (ctx) => { order.push('handler'); ctx.json({ ok: true }); },
      );
    });
    await fetch(url + '/guarded');
    expect(order).toEqual(['mw', 'handler']);
    await stop();
  });

  it('should allow middleware to short-circuit the handler', async () => {
    const { url, stop } = await withRouter((r) => {
      r.get(
        '/secure',
        async (ctx) => {
          // Short-circuit: no call to next()
          ctx.response.status(401).json({ error: 'unauthorized' });
        },
        async (ctx) => {
          ctx.json({ secret: 'data' });
        },
      );
    });
    const res = await fetch(url + '/secure');
    expect(res.status).toBe(401);
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Router.find()
// ---------------------------------------------------------------------------

describe('Router.find()', () => {
  it('should return null for unregistered route', () => {
    const r = new Router();
    r.get('/hello', async () => {});
    expect(r.find('GET', '/not-found')).toBeNull();
  });

  it('should return match with params', () => {
    const r = new Router();
    const handler = async () => {};
    r.get('/users/:id', handler);
    const match = r.find('GET', '/users/123');
    expect(match).not.toBeNull();
    expect(match!.params).toEqual({ id: '123' });
    expect(match!.handler).toBe(handler);
  });

  it('should return null for wrong method', () => {
    const r = new Router();
    r.get('/only-get', async () => {});
    expect(r.find('POST', '/only-get')).toBeNull();
  });

  it('should match ALL for any method', () => {
    const r = new Router();
    const handler = async () => {};
    r.all('/any', handler);
    expect(r.find('GET', '/any')).not.toBeNull();
    expect(r.find('DELETE', '/any')).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// allowedMethods()
// ---------------------------------------------------------------------------

describe('Router - allowedMethods()', () => {
  it('should return 405 when method not allowed', async () => {
    const p = getPort();
    const s = new HttpServer({ port: p, host: '127.0.0.1' });
    const router = new Router();
    router.get('/item', async (ctx) => { ctx.json({ ok: true }); });
    s.use(router.routes());
    s.use(router.allowedMethods());
    await s.start();

    const res = await fetch(`http://127.0.0.1:${p}/item`, { method: 'DELETE' });
    await s.stop();
    expect(res.status).toBe(405);
  });
});

// ---------------------------------------------------------------------------
// Multiple routes on same path
// ---------------------------------------------------------------------------

describe('Router - multiple methods on same path', () => {
  it('should route GET and POST independently', async () => {
    const { url, stop } = await withRouter((r) => {
      r.get('/resource', async (ctx) => { ctx.json({ method: 'GET' }); });
      r.post('/resource', async (ctx) => { ctx.json({ method: 'POST' }); });
    });

    const getRes = await fetch(url + '/resource');
    const postRes = await fetch(url + '/resource', { method: 'POST', body: '{}' });

    expect(await getRes.json()).toEqual({ method: 'GET' });
    expect(await postRes.json()).toEqual({ method: 'POST' });
    await stop();
  });
});
