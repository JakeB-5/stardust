/**
 * StardustResponse tests
 *
 * Tests response methods: JSON, text, HTML, redirects, cookies, headers, status helpers.
 */

import { describe, it, expect } from 'vitest';
import { HttpServer } from '../server.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getPort(): number {
  return 19200 + Math.floor(Math.random() * 50);
}

type Handler = (ctx: import('../context.js').Context) => void | Promise<void>;

async function withServer(handler: Handler): Promise<{ url: string; stop: () => Promise<void> }> {
  const p = getPort();
  const s = new HttpServer({ port: p, host: '127.0.0.1' });
  s.use(async (ctx) => { await handler(ctx); });
  await s.start();
  return { url: `http://127.0.0.1:${p}`, stop: () => s.stop() };
}

// ---------------------------------------------------------------------------
// JSON responses
// ---------------------------------------------------------------------------

describe('StardustResponse - json()', () => {
  it('should send JSON with correct content-type', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.json({ hello: 'world' });
    });
    const res = await fetch(url + '/');
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toEqual({ hello: 'world' });
    await stop();
  });

  it('should send JSON arrays', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.json([1, 2, 3]);
    });
    const res = await fetch(url + '/');
    expect(await res.json()).toEqual([1, 2, 3]);
    await stop();
  });

  it('should respect the status code set before json()', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.status(201).json({ created: true });
    });
    const res = await fetch(url + '/');
    expect(res.status).toBe(201);
    await stop();
  });

  it('should send null as JSON', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.json(null);
    });
    const res = await fetch(url + '/');
    expect(await res.json()).toBeNull();
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Text responses
// ---------------------------------------------------------------------------

describe('StardustResponse - text()', () => {
  it('should send plain text', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.text('hello text');
    });
    const res = await fetch(url + '/');
    expect(res.headers.get('content-type')).toContain('text/plain');
    expect(await res.text()).toBe('hello text');
    await stop();
  });

  it('should set content-length for text responses', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.text('hi');
    });
    const res = await fetch(url + '/');
    expect(Number(res.headers.get('content-length'))).toBeGreaterThan(0);
    await stop();
  });
});

// ---------------------------------------------------------------------------
// HTML responses
// ---------------------------------------------------------------------------

describe('StardustResponse - html()', () => {
  it('should send HTML with correct content-type', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.html('<h1>Hello</h1>');
    });
    const res = await fetch(url + '/');
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(await res.text()).toBe('<h1>Hello</h1>');
    await stop();
  });
});

// ---------------------------------------------------------------------------
// send() method
// ---------------------------------------------------------------------------

describe('StardustResponse - send()', () => {
  it('should detect HTML and set content-type', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.send('<html><body>test</body></html>');
    });
    const res = await fetch(url + '/');
    expect(res.headers.get('content-type')).toContain('text/html');
    await stop();
  });

  it('should detect plain string and set text/plain', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.send('plain string');
    });
    const res = await fetch(url + '/');
    expect(res.headers.get('content-type')).toContain('text/plain');
    await stop();
  });

  it('should send objects as JSON', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.send({ key: 'val' });
    });
    const res = await fetch(url + '/');
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toEqual({ key: 'val' });
    await stop();
  });

  it('should send Buffer with octet-stream', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.send(Buffer.from('binary'));
    });
    const res = await fetch(url + '/');
    expect(res.headers.get('content-type')).toContain('application/octet-stream');
    await stop();
  });

  it('should send null/undefined as empty response', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.send(null);
    });
    const res = await fetch(url + '/');
    expect(await res.text()).toBe('');
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Redirect
// ---------------------------------------------------------------------------

describe('StardustResponse - redirect()', () => {
  it('should redirect with 302 by default', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.redirect('/new-path');
    });
    const res = await fetch(url + '/', { redirect: 'manual' });
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/new-path');
    await stop();
  });

  it('should redirect with custom status code', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.redirect('/permanent', 301);
    });
    const res = await fetch(url + '/', { redirect: 'manual' });
    expect(res.status).toBe(301);
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Cookies
// ---------------------------------------------------------------------------

describe('StardustResponse - cookie()', () => {
  it('should set a cookie', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.cookie('session', 'abc123').end();
    });
    const res = await fetch(url + '/');
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('session=abc123');
    await stop();
  });

  it('should set cookie with options', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.cookie('token', 'xyz', {
        httpOnly: true,
        secure: true,
        maxAge: 3600,
      }).end();
    });
    const res = await fetch(url + '/');
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('Max-Age=3600');
    await stop();
  });

  it('should clear a cookie', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.clearCookie('session').end();
    });
    const res = await fetch(url + '/');
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('session=');
    expect(setCookie).toContain('Expires=Thu, 01 Jan 1970');
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Status helpers
// ---------------------------------------------------------------------------

describe('StardustResponse - status helpers', () => {
  it('should send 404 with notFound()', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.notFound();
    });
    const res = await fetch(url + '/');
    expect(res.status).toBe(404);
    await stop();
  });

  it('should send 400 with badRequest()', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.badRequest('missing field');
    });
    const res = await fetch(url + '/');
    expect(res.status).toBe(400);
    const body = await res.json() as { error: { message: string } };
    expect(body.error.message).toBe('missing field');
    await stop();
  });

  it('should send 401 with unauthorized()', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.unauthorized();
    });
    const res = await fetch(url + '/');
    expect(res.status).toBe(401);
    await stop();
  });

  it('should send 403 with forbidden()', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.forbidden();
    });
    const res = await fetch(url + '/');
    expect(res.status).toBe(403);
    await stop();
  });

  it('should send 204 with noContent()', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.noContent();
    });
    const res = await fetch(url + '/');
    expect(res.status).toBe(204);
    await stop();
  });

  it('should send 201 with created()', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.created({ id: 1 });
    });
    const res = await fetch(url + '/');
    expect(res.status).toBe(201);
    await stop();
  });

  it('should send 500 with internalError()', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.internalError();
    });
    const res = await fetch(url + '/');
    expect(res.status).toBe(500);
    await stop();
  });

  it('should send 409 with conflict()', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.conflict('Already exists');
    });
    const res = await fetch(url + '/');
    expect(res.status).toBe(409);
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Headers
// ---------------------------------------------------------------------------

describe('StardustResponse - headers', () => {
  it('should set a custom header', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.setHeader('X-Custom', 'TestValue').end();
    });
    const res = await fetch(url + '/');
    expect(res.headers.get('x-custom')).toBe('TestValue');
    await stop();
  });

  it('should set ETag header', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.etag('abc123').end();
    });
    const res = await fetch(url + '/');
    expect(res.headers.get('etag')).toContain('abc123');
    await stop();
  });

  it('should set Cache-Control header', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.cacheControl('public, max-age=3600').end();
    });
    const res = await fetch(url + '/');
    expect(res.headers.get('cache-control')).toBe('public, max-age=3600');
    await stop();
  });

  it('should set Vary header', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.vary('Accept').end();
    });
    const res = await fetch(url + '/');
    expect(res.headers.get('vary')).toContain('Accept');
    await stop();
  });

  it('should set Last-Modified header', async () => {
    const now = new Date();
    const { url, stop } = await withServer((ctx) => {
      ctx.response.lastModified(now).end();
    });
    const res = await fetch(url + '/');
    expect(res.headers.get('last-modified')).toBeTruthy();
    await stop();
  });

  it('should set no-cache headers', async () => {
    const { url, stop } = await withServer((ctx) => {
      ctx.response.noCache().end();
    });
    const res = await fetch(url + '/');
    const cc = res.headers.get('cache-control') ?? '';
    expect(cc).toContain('no-cache');
    await stop();
  });
});
