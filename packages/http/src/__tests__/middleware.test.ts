/**
 * Middleware pipeline tests
 *
 * Tests compose(), MiddlewarePipeline, conditional middleware, error handling.
 */

import { describe, it, expect } from 'vitest';
import { compose, MiddlewarePipeline } from '../middleware.js';
import { HttpServer } from '../server.js';
import type { Context } from '../context.js';
import type { Middleware } from '../middleware.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getPort(): number {
  return 19300 + Math.floor(Math.random() * 50);
}

type Handler = (ctx: Context) => void | Promise<void>;

async function withServer(
  setup: (s: HttpServer) => void,
  port?: number,
): Promise<{ url: string; stop: () => Promise<void> }> {
  const p = port ?? getPort();
  const s = new HttpServer({ port: p, host: '127.0.0.1' });
  setup(s);
  await s.start();
  return { url: `http://127.0.0.1:${p}`, stop: () => s.stop() };
}

// ---------------------------------------------------------------------------
// compose()
// ---------------------------------------------------------------------------

describe('compose()', () => {
  it('should execute middlewares in order', async () => {
    const order: number[] = [];
    const mws: Middleware[] = [
      async (ctx, next) => { order.push(1); await next(); order.push(5); },
      async (ctx, next) => { order.push(2); await next(); order.push(4); },
      async (ctx, next) => { order.push(3); await next(); },
    ];

    // Create a minimal mock context
    const { url, stop } = await withServer((s) => {
      const composed = compose(mws);
      s.use(async (ctx, next) => {
        await composed(ctx, next);
        ctx.response.status(200).end();
      });
    });

    await fetch(url + '/');
    expect(order).toEqual([1, 2, 3, 4, 5]);
    await stop();
  });

  it('should call next() to proceed to the outer next handler', async () => {
    let outerNextCalled = false;
    const { url, stop } = await withServer((s) => {
      const composed = compose([async (ctx, next) => { await next(); }]);
      s.use(async (ctx, next) => {
        await composed(ctx, async () => { outerNextCalled = true; });
        ctx.response.status(200).end();
      });
    });

    await fetch(url + '/');
    expect(outerNextCalled).toBe(true);
    await stop();
  });

  it('should propagate errors from middleware', async () => {
    const { url, stop } = await withServer((s) => {
      const composed = compose([async () => { throw new Error('mw error'); }]);
      s.use(async (ctx, next) => {
        try {
          await composed(ctx, next);
        } catch {
          ctx.response.status(500).json({ error: 'caught' });
        }
      });
    });

    const res = await fetch(url + '/');
    expect(res.status).toBe(500);
    await stop();
  });

  it('should handle empty middleware array', async () => {
    const { url, stop } = await withServer((s) => {
      const composed = compose([]);
      s.use(async (ctx, next) => {
        await composed(ctx, async () => {
          ctx.response.status(200).json({ empty: true });
        });
      });
    });

    const res = await fetch(url + '/');
    expect(res.status).toBe(200);
    await stop();
  });
});

// ---------------------------------------------------------------------------
// MiddlewarePipeline
// ---------------------------------------------------------------------------

describe('MiddlewarePipeline', () => {
  it('should execute middlewares in insertion order', async () => {
    const order: string[] = [];
    const { url, stop } = await withServer((s) => {
      const pipeline = new MiddlewarePipeline();
      pipeline.use(async (ctx, next) => { order.push('a'); await next(); });
      pipeline.use(async (ctx, next) => { order.push('b'); await next(); });
      pipeline.use(async (ctx) => { order.push('c'); ctx.response.status(200).end(); });
      s.use(pipeline.middleware());
    });

    await fetch(url + '/');
    expect(order).toEqual(['a', 'b', 'c']);
    await stop();
  });

  it('should support named middlewares', () => {
    const pipeline = new MiddlewarePipeline();
    pipeline.use(async (_, next) => next(), { name: 'logger' });
    pipeline.use(async (_, next) => next(), { name: 'auth' });
    expect(pipeline.names).toEqual(['logger', 'auth']);
  });

  it('should report length correctly', () => {
    const pipeline = new MiddlewarePipeline();
    expect(pipeline.length).toBe(0);
    pipeline.use(async (_, next) => next());
    pipeline.use(async (_, next) => next());
    expect(pipeline.length).toBe(2);
  });

  it('should clear all middlewares', () => {
    const pipeline = new MiddlewarePipeline();
    pipeline.use(async (_, next) => next());
    pipeline.clear();
    expect(pipeline.length).toBe(0);
  });

  it('should skip conditional middleware when condition is false', async () => {
    let ran = false;
    const { url, stop } = await withServer((s) => {
      const pipeline = new MiddlewarePipeline();
      pipeline.useIf(
        (ctx) => ctx.path === '/special',
        async (ctx, next) => { ran = true; await next(); },
        'conditional',
      );
      pipeline.use(async (ctx) => { ctx.response.status(200).end(); });
      s.use(pipeline.middleware());
    });

    await fetch(url + '/other');
    expect(ran).toBe(false);
    await stop();
  });

  it('should run conditional middleware when condition is true', async () => {
    let ran = false;
    const { url, stop } = await withServer((s) => {
      const pipeline = new MiddlewarePipeline();
      pipeline.useIf(
        (ctx) => ctx.path === '/special',
        async (ctx, next) => { ran = true; await next(); },
      );
      pipeline.use(async (ctx) => { ctx.response.status(200).end(); });
      s.use(pipeline.middleware());
    });

    await fetch(url + '/special');
    expect(ran).toBe(true);
    await stop();
  });

  it('should run useOn middleware for matching path prefix', async () => {
    let ran = false;
    const { url, stop } = await withServer((s) => {
      const pipeline = new MiddlewarePipeline();
      pipeline.useOn('/api', async (ctx, next) => { ran = true; await next(); });
      pipeline.use(async (ctx) => { ctx.response.status(200).end(); });
      s.use(pipeline.middleware());
    });

    await fetch(url + '/api/users');
    expect(ran).toBe(true);
    await stop();
  });

  it('should not run useOn middleware for non-matching prefix', async () => {
    let ran = false;
    const { url, stop } = await withServer((s) => {
      const pipeline = new MiddlewarePipeline();
      pipeline.useOn('/api', async (ctx, next) => { ran = true; await next(); });
      pipeline.use(async (ctx) => { ctx.response.status(200).end(); });
      s.use(pipeline.middleware());
    });

    await fetch(url + '/public/file.js');
    expect(ran).toBe(false);
    await stop();
  });

  it('should call finalHandler when all middleware complete', async () => {
    let finalCalled = false;
    const { url, stop } = await withServer((s) => {
      const pipeline = new MiddlewarePipeline();
      pipeline.use(async (ctx, next) => { await next(); });
      s.use(async (ctx) => {
        await pipeline.execute(ctx, async () => { finalCalled = true; });
        ctx.response.status(200).end();
      });
    });

    await fetch(url + '/');
    expect(finalCalled).toBe(true);
    await stop();
  });

  it('should propagate errors thrown in middleware', async () => {
    const { url, stop } = await withServer((s) => {
      const pipeline = new MiddlewarePipeline();
      pipeline.use(async () => { throw new Error('pipeline error'); });
      s.use(async (ctx) => {
        try {
          await pipeline.execute(ctx);
        } catch {
          ctx.response.status(500).json({ caught: true });
        }
      });
    });

    const res = await fetch(url + '/');
    expect(res.status).toBe(500);
    await stop();
  });

  it('should return composed middleware from middleware()', async () => {
    const { url, stop } = await withServer((s) => {
      const pipeline = new MiddlewarePipeline();
      pipeline.use(async (ctx, next) => {
        ctx.response.setHeader('X-Pipeline', 'yes');
        await next();
      });
      pipeline.use(async (ctx) => { ctx.response.status(200).end(); });

      const mw = pipeline.middleware();
      s.use(mw);
    });

    const res = await fetch(url + '/');
    expect(res.headers.get('x-pipeline')).toBe('yes');
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Error handling in middleware
// ---------------------------------------------------------------------------

describe('Middleware error handling', () => {
  it('should allow try/catch error handling pattern', async () => {
    const { url, stop } = await withServer((s) => {
      s.use(async (ctx, next) => {
        try {
          await next();
        } catch (err) {
          ctx.response.status(500).json({
            error: err instanceof Error ? err.message : 'unknown',
          });
        }
      });
      s.use(async () => { throw new Error('downstream error'); });
    });

    const res = await fetch(url + '/');
    expect(res.status).toBe(500);
    const body = await res.json() as { error: string };
    expect(body.error).toBe('downstream error');
    await stop();
  });

  it('should support multiple error boundaries', async () => {
    const errors: string[] = [];
    const { url, stop } = await withServer((s) => {
      s.use(async (ctx, next) => {
        try { await next(); } catch (err) {
          errors.push(err instanceof Error ? err.message : 'outer');
          ctx.response.status(500).end();
        }
      });
      s.use(async (ctx, next) => {
        await next();
      });
      s.use(async () => { throw new Error('deep error'); });
    });

    await fetch(url + '/');
    expect(errors).toContain('deep error');
    await stop();
  });
});
