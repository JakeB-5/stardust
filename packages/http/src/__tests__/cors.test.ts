/**
 * CORS middleware tests
 */

import { describe, it, expect } from 'vitest';
import { HttpServer } from '../server.js';
import { cors } from '../cors.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getPort(): number {
  return 19600 + Math.floor(Math.random() * 50);
}

async function withCors(
  corsOptions: Parameters<typeof cors>[0],
): Promise<{ url: string; stop: () => Promise<void> }> {
  const p = getPort();
  const s = new HttpServer({ port: p, host: '127.0.0.1' });
  s.use(cors(corsOptions));
  s.use(async (ctx) => { ctx.json({ ok: true }); });
  await s.start();
  return { url: `http://127.0.0.1:${p}`, stop: () => s.stop() };
}

// ---------------------------------------------------------------------------
// Basic CORS
// ---------------------------------------------------------------------------

describe('cors() - basic', () => {
  it('should allow all origins by default', async () => {
    const { url, stop } = await withCors({});
    const res = await fetch(url + '/', {
      headers: { Origin: 'http://example.com' },
    });
    expect(res.headers.get('access-control-allow-origin')).toBeTruthy();
    await stop();
  });

  it('should echo the request origin when origin=true', async () => {
    const { url, stop } = await withCors({ origin: true });
    const res = await fetch(url + '/', {
      headers: { Origin: 'http://myapp.com' },
    });
    expect(res.headers.get('access-control-allow-origin')).toBe('http://myapp.com');
    await stop();
  });

  it('should set wildcard when origin="*"', async () => {
    const { url, stop } = await withCors({ origin: '*' });
    const res = await fetch(url + '/', {
      headers: { Origin: 'http://any.com' },
    });
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    await stop();
  });

  it('should match a specific origin string', async () => {
    const { url, stop } = await withCors({ origin: 'http://allowed.com' });

    const allowed = await fetch(url + '/', {
      headers: { Origin: 'http://allowed.com' },
    });
    const denied = await fetch(url + '/', {
      headers: { Origin: 'http://denied.com' },
    });

    expect(allowed.headers.get('access-control-allow-origin')).toBe('http://allowed.com');
    expect(denied.headers.get('access-control-allow-origin')).toBeNull();
    await stop();
  });

  it('should set credentials header when credentials=true', async () => {
    const { url, stop } = await withCors({ credentials: true });
    const res = await fetch(url + '/', {
      headers: { Origin: 'http://example.com' },
    });
    expect(res.headers.get('access-control-allow-credentials')).toBe('true');
    await stop();
  });

  it('should set exposed headers', async () => {
    const { url, stop } = await withCors({ exposedHeaders: ['X-Custom', 'X-Other'] });
    const res = await fetch(url + '/', {
      headers: { Origin: 'http://example.com' },
    });
    const exposed = res.headers.get('access-control-expose-headers') ?? '';
    expect(exposed).toContain('X-Custom');
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Preflight requests
// ---------------------------------------------------------------------------

describe('cors() - preflight', () => {
  it('should respond to OPTIONS preflight with 204', async () => {
    const { url, stop } = await withCors({});
    const res = await fetch(url + '/', {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://example.com',
        'Access-Control-Request-Method': 'POST',
      },
    });
    expect(res.status).toBe(204);
    await stop();
  });

  it('should set Access-Control-Allow-Methods on preflight', async () => {
    const { url, stop } = await withCors({ methods: ['GET', 'POST'] });
    const res = await fetch(url + '/', {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://example.com',
        'Access-Control-Request-Method': 'POST',
      },
    });
    const methods = res.headers.get('access-control-allow-methods') ?? '';
    expect(methods).toContain('POST');
    await stop();
  });

  it('should set Access-Control-Allow-Headers on preflight', async () => {
    const { url, stop } = await withCors({ allowedHeaders: ['Content-Type', 'Authorization'] });
    const res = await fetch(url + '/', {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://example.com',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type',
      },
    });
    const allowedHeaders = res.headers.get('access-control-allow-headers') ?? '';
    expect(allowedHeaders).toContain('Content-Type');
    await stop();
  });

  it('should set Access-Control-Max-Age on preflight', async () => {
    const { url, stop } = await withCors({ maxAge: 600 });
    const res = await fetch(url + '/', {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://example.com',
        'Access-Control-Request-Method': 'GET',
      },
    });
    expect(res.headers.get('access-control-max-age')).toBe('600');
    await stop();
  });

  it('should use function-based origin matching', async () => {
    const { url, stop } = await withCors({
      origin: (origin) => origin.endsWith('.trusted.com'),
    });

    const allowed = await fetch(url + '/', {
      headers: { Origin: 'http://app.trusted.com' },
    });
    const denied = await fetch(url + '/', {
      headers: { Origin: 'http://evil.com' },
    });

    expect(allowed.headers.get('access-control-allow-origin')).toBeTruthy();
    expect(denied.headers.get('access-control-allow-origin')).toBeNull();
    await stop();
  });
});
