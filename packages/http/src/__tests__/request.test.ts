/**
 * StardustRequest tests
 *
 * Tests request parsing: URL, query, headers, cookies, body, IP extraction.
 */

import { describe, it, expect, afterEach } from 'vitest';
import { HttpServer } from '../server.js';
import type { Context } from '../context.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getPort(): number {
  return 19100 + Math.floor(Math.random() * 50);
}

async function withServer(
  handler: (ctx: Context) => void | Promise<void>,
  port?: number,
): Promise<{ url: string; stop: () => Promise<void> }> {
  const p = port ?? getPort();
  const s = new HttpServer({ port: p, host: '127.0.0.1' });
  s.use(async (ctx) => {
    await handler(ctx);
  });
  await s.start();
  return {
    url: `http://127.0.0.1:${p}`,
    stop: () => s.stop(),
  };
}

// ---------------------------------------------------------------------------
// URL / Path / Query
// ---------------------------------------------------------------------------

describe('StardustRequest - URL parsing', () => {
  it('should expose the request path', async () => {
    let captured = '';
    const { url, stop } = await withServer((ctx) => {
      captured = ctx.request.path;
      ctx.response.status(200).end();
    });
    await fetch(url + '/hello/world');
    expect(captured).toBe('/hello/world');
    await stop();
  });

  it('should parse query parameters', async () => {
    let captured: Record<string, string | string[]> = {};
    const { url, stop } = await withServer((ctx) => {
      captured = ctx.request.query;
      ctx.response.status(200).end();
    });
    await fetch(url + '/path?foo=bar&baz=qux');
    expect(captured).toMatchObject({ foo: 'bar', baz: 'qux' });
    await stop();
  });

  it('should parse repeated query parameters as arrays', async () => {
    let captured: Record<string, string | string[]> = {};
    const { url, stop } = await withServer((ctx) => {
      captured = ctx.request.query;
      ctx.response.status(200).end();
    });
    await fetch(url + '/path?tag=a&tag=b&tag=c');
    expect(Array.isArray(captured['tag'])).toBe(true);
    expect(captured['tag']).toEqual(['a', 'b', 'c']);
    await stop();
  });

  it('should return single query parameter with getQuery()', async () => {
    let captured = '';
    const { url, stop } = await withServer((ctx) => {
      captured = ctx.request.getQuery('id') ?? '';
      ctx.response.status(200).end();
    });
    await fetch(url + '/?id=42');
    expect(captured).toBe('42');
    await stop();
  });

  it('should return all values with getQueryAll()', async () => {
    let captured: string[] = [];
    const { url, stop } = await withServer((ctx) => {
      captured = ctx.request.getQueryAll('x');
      ctx.response.status(200).end();
    });
    await fetch(url + '/?x=1&x=2&x=3');
    expect(captured).toEqual(['1', '2', '3']);
    await stop();
  });

  it('should expose the full URL', async () => {
    let captured = '';
    const { url, stop } = await withServer((ctx) => {
      captured = ctx.request.url;
      ctx.response.status(200).end();
    });
    await fetch(url + '/test?q=1');
    expect(captured).toContain('/test?q=1');
    await stop();
  });

  it('should handle URL with no query string', async () => {
    let captured = '';
    const { url, stop } = await withServer((ctx) => {
      captured = ctx.request.queryString;
      ctx.response.status(200).end();
    });
    await fetch(url + '/path');
    expect(captured).toBe('');
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Headers
// ---------------------------------------------------------------------------

describe('StardustRequest - headers', () => {
  it('should expose all request headers', async () => {
    let hasHeader = false;
    const { url, stop } = await withServer((ctx) => {
      hasHeader = ctx.request.hasHeader('x-custom');
      ctx.response.status(200).end();
    });
    await fetch(url + '/', { headers: { 'x-custom': 'test' } });
    expect(hasHeader).toBe(true);
    await stop();
  });

  it('should get a header by name case-insensitively', async () => {
    let val = '';
    const { url, stop } = await withServer((ctx) => {
      val = ctx.request.getHeaderString('X-Custom') ?? '';
      ctx.response.status(200).end();
    });
    await fetch(url + '/', { headers: { 'x-custom': 'hello' } });
    expect(val).toBe('hello');
    await stop();
  });

  it('should expose content-type', async () => {
    let ct = '';
    const { url, stop } = await withServer((ctx) => {
      ct = ctx.request.contentType ?? '';
      ctx.response.status(200).end();
    });
    await fetch(url + '/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(ct).toContain('application/json');
    await stop();
  });

  it('should expose user-agent', async () => {
    let ua = '';
    const { url, stop } = await withServer((ctx) => {
      ua = ctx.request.userAgent ?? '';
      ctx.response.status(200).end();
    });
    await fetch(url + '/', { headers: { 'User-Agent': 'TestAgent/1.0' } });
    expect(ua).toBe('TestAgent/1.0');
    await stop();
  });

  it('should expose authorization header', async () => {
    let auth = '';
    const { url, stop } = await withServer((ctx) => {
      auth = ctx.request.authorization ?? '';
      ctx.response.status(200).end();
    });
    await fetch(url + '/', { headers: { Authorization: 'Bearer token123' } });
    expect(auth).toBe('Bearer token123');
    await stop();
  });

  it('should expose accept header', async () => {
    let accept = '';
    const { url, stop } = await withServer((ctx) => {
      accept = ctx.request.accept ?? '';
      ctx.response.status(200).end();
    });
    await fetch(url + '/', { headers: { Accept: 'application/json' } });
    expect(accept).toContain('application/json');
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Cookies
// ---------------------------------------------------------------------------

describe('StardustRequest - cookies', () => {
  it('should parse cookies from Cookie header', async () => {
    let cookies: Record<string, string> = {};
    const { url, stop } = await withServer((ctx) => {
      cookies = ctx.request.cookies;
      ctx.response.status(200).end();
    });
    await fetch(url + '/', { headers: { Cookie: 'session=abc123; user=john' } });
    expect(cookies['session']).toBe('abc123');
    expect(cookies['user']).toBe('john');
    await stop();
  });

  it('should return empty object when no cookies', async () => {
    let cookies: Record<string, string> = { x: 'y' };
    const { url, stop } = await withServer((ctx) => {
      cookies = ctx.request.cookies;
      ctx.response.status(200).end();
    });
    await fetch(url + '/');
    expect(Object.keys(cookies)).toHaveLength(0);
    await stop();
  });

  it('should get a single cookie by name', async () => {
    let val = '';
    const { url, stop } = await withServer((ctx) => {
      val = ctx.request.getCookie('token') ?? '';
      ctx.response.status(200).end();
    });
    await fetch(url + '/', { headers: { Cookie: 'token=xyz' } });
    expect(val).toBe('xyz');
    await stop();
  });

  it('should URL-decode cookie values', async () => {
    let val = '';
    const { url, stop } = await withServer((ctx) => {
      val = ctx.request.getCookie('name') ?? '';
      ctx.response.status(200).end();
    });
    await fetch(url + '/', {
      headers: { Cookie: `name=${encodeURIComponent('hello world')}` },
    });
    expect(val).toBe('hello world');
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Body parsing
// ---------------------------------------------------------------------------

describe('StardustRequest - body parsing', () => {
  it('should read body as text', async () => {
    let body = '';
    const { url, stop } = await withServer(async (ctx) => {
      body = await ctx.request.text();
      ctx.response.status(200).end();
    });
    await fetch(url + '/', { method: 'POST', body: 'hello text' });
    expect(body).toBe('hello text');
    await stop();
  });

  it('should read body as buffer', async () => {
    let len = 0;
    const { url, stop } = await withServer(async (ctx) => {
      const buf = await ctx.request.buffer();
      len = buf.length;
      ctx.response.status(200).end();
    });
    await fetch(url + '/', { method: 'POST', body: 'test' });
    expect(len).toBe(4);
    await stop();
  });

  it('should parse JSON body', async () => {
    let parsed: unknown = null;
    const { url, stop } = await withServer(async (ctx) => {
      parsed = await ctx.request.json();
      ctx.response.status(200).end();
    });
    await fetch(url + '/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'value' }),
    });
    expect(parsed).toEqual({ key: 'value' });
    await stop();
  });

  it('should parse URL-encoded form data', async () => {
    let form: Record<string, string | string[]> = {};
    const { url, stop } = await withServer(async (ctx) => {
      form = await ctx.request.formData();
      ctx.response.status(200).end();
    });
    await fetch(url + '/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'name=Alice&age=30',
    });
    expect(form['name']).toBe('Alice');
    expect(form['age']).toBe('30');
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Content-type checking
// ---------------------------------------------------------------------------

describe('StardustRequest - is() method', () => {
  it('should match exact content type', async () => {
    let result: string | false = false;
    const { url, stop } = await withServer((ctx) => {
      result = ctx.request.is('application/json');
      ctx.response.status(200).end();
    });
    await fetch(url + '/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(result).toBeTruthy();
    await stop();
  });

  it('should match shorthand type', async () => {
    let result: string | false = false;
    const { url, stop } = await withServer((ctx) => {
      result = ctx.request.is('json');
      ctx.response.status(200).end();
    });
    await fetch(url + '/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(result).toBeTruthy();
    await stop();
  });

  it('should return false for non-matching type', async () => {
    let result: string | false = 'initial';
    const { url, stop } = await withServer((ctx) => {
      result = ctx.request.is('text/html');
      ctx.response.status(200).end();
    });
    await fetch(url + '/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(result).toBe(false);
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Method / Protocol
// ---------------------------------------------------------------------------

describe('StardustRequest - method and protocol', () => {
  it('should expose HTTP method in uppercase', async () => {
    let method = '';
    const { url, stop } = await withServer((ctx) => {
      method = ctx.request.method;
      ctx.response.status(200).end();
    });
    await fetch(url + '/', { method: 'delete' });
    expect(method).toBe('DELETE');
    await stop();
  });

  it('should report non-secure protocol for plain http', async () => {
    let protocol = '';
    const { url, stop } = await withServer((ctx) => {
      protocol = ctx.request.protocol;
      ctx.response.status(200).end();
    });
    await fetch(url + '/');
    expect(protocol).toBe('http');
    await stop();
  });

  it('should detect XHR requests', async () => {
    let isXhr = false;
    const { url, stop } = await withServer((ctx) => {
      isXhr = ctx.request.xhr;
      ctx.response.status(200).end();
    });
    await fetch(url + '/', { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
    expect(isXhr).toBe(true);
    await stop();
  });
});

// ---------------------------------------------------------------------------
// IP address
// ---------------------------------------------------------------------------

describe('StardustRequest - IP extraction', () => {
  it('should expose a valid IP address', async () => {
    let ip = '';
    const { url, stop } = await withServer((ctx) => {
      ip = ctx.request.ip;
      ctx.response.status(200).end();
    });
    await fetch(url + '/');
    expect(typeof ip).toBe('string');
    expect(ip.length).toBeGreaterThan(0);
    await stop();
  });

  it('should expose ips array', async () => {
    let ips: string[] = [];
    const { url, stop } = await withServer((ctx) => {
      ips = ctx.request.ips;
      ctx.response.status(200).end();
    });
    await fetch(url + '/');
    expect(Array.isArray(ips)).toBe(true);
    expect(ips.length).toBeGreaterThan(0);
    await stop();
  });
});
