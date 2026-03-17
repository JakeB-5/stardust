/**
 * Middleware pipeline tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  MiddlewarePipeline,
  runMiddlewarePipeline,
  loggingMiddleware,
  validationMiddleware,
  retryMiddleware,
  deduplicationMiddleware,
  enrichmentMiddleware,
  timeoutMiddleware,
  errorBoundaryMiddleware,
} from '../middleware.js';
import type { MiddlewareContext } from '../types.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeCtx<T>(eventName: string, data: T): MiddlewareContext<T> {
  return { eventName, data, metadata: {}, cancelled: false };
}

describe('MiddlewarePipeline', () => {
  // ---------------------------------------------------------------------------
  // runMiddlewarePipeline
  // ---------------------------------------------------------------------------

  it('calls the final handler when no middleware is registered', async () => {
    const final = vi.fn().mockResolvedValue(undefined);
    const ctx = makeCtx('test', {});
    await runMiddlewarePipeline(ctx, [], final);
    expect(final).toHaveBeenCalledOnce();
  });

  it('middleware runs in order before final handler', async () => {
    const order: string[] = [];
    const mw1 = async (_ctx: MiddlewareContext, next: () => Promise<void>) => {
      order.push('mw1-before');
      await next();
      order.push('mw1-after');
    };
    const mw2 = async (_ctx: MiddlewareContext, next: () => Promise<void>) => {
      order.push('mw2-before');
      await next();
      order.push('mw2-after');
    };
    const final = async () => { order.push('final'); };

    const ctx = makeCtx('test', {});
    await runMiddlewarePipeline(ctx, [mw1, mw2], final);
    expect(order).toEqual(['mw1-before', 'mw2-before', 'final', 'mw2-after', 'mw1-after']);
  });

  it('cancelling ctx stops the pipeline', async () => {
    const final = vi.fn().mockResolvedValue(undefined);
    const mw = async (ctx: MiddlewareContext, _next: () => Promise<void>) => {
      ctx.cancelled = true;
      // do NOT call next
    };

    const ctx = makeCtx('test', {});
    await runMiddlewarePipeline(ctx, [mw], final);
    expect(final).not.toHaveBeenCalled();
  });

  // ---------------------------------------------------------------------------
  // MiddlewarePipeline class
  // ---------------------------------------------------------------------------

  it('pipeline.run executes middleware and final handler', async () => {
    const pipeline = new MiddlewarePipeline();
    const called: string[] = [];
    pipeline.use(async (_ctx, next) => { called.push('mw'); await next(); });
    await pipeline.run('event', {}, async () => { called.push('final'); });
    expect(called).toEqual(['mw', 'final']);
  });

  it('pipeline.size reflects the number of middleware layers', () => {
    const pipeline = new MiddlewarePipeline();
    expect(pipeline.size).toBe(0);
    pipeline.use(async (_ctx, next) => next());
    expect(pipeline.size).toBe(1);
  });

  it('pipeline.remove removes the middleware', async () => {
    const pipeline = new MiddlewarePipeline();
    const called: string[] = [];
    const mw = async (_ctx: MiddlewareContext, next: () => Promise<void>) => {
      called.push('mw');
      await next();
    };
    pipeline.use(mw);
    pipeline.remove(mw);
    await pipeline.run('e', {}, async () => {});
    expect(called).toHaveLength(0);
  });

  // ---------------------------------------------------------------------------
  // loggingMiddleware
  // ---------------------------------------------------------------------------

  it('loggingMiddleware calls next and logs', async () => {
    const logger = { info: vi.fn() };
    const pipeline = new MiddlewarePipeline();
    pipeline.use(loggingMiddleware(logger));

    await pipeline.run('user.created', { id: '1' }, async () => {});
    expect(logger.info).toHaveBeenCalledTimes(2);
  });

  // ---------------------------------------------------------------------------
  // validationMiddleware
  // ---------------------------------------------------------------------------

  it('validationMiddleware cancels pipeline on invalid data', async () => {
    const final = vi.fn().mockResolvedValue(undefined);
    const pipeline = new MiddlewarePipeline();
    pipeline.use(validationMiddleware((_name, data: unknown) => !!(data as Record<string, unknown>).valid));

    await pipeline.run('test', { valid: false }, final);
    expect(final).not.toHaveBeenCalled();
  });

  it('validationMiddleware allows valid data through', async () => {
    const final = vi.fn().mockResolvedValue(undefined);
    const pipeline = new MiddlewarePipeline();
    pipeline.use(validationMiddleware((_name, data: unknown) => !!(data as Record<string, unknown>).valid));

    await pipeline.run('test', { valid: true }, final);
    expect(final).toHaveBeenCalledOnce();
  });

  // ---------------------------------------------------------------------------
  // retryMiddleware
  // ---------------------------------------------------------------------------

  it('retryMiddleware retries on failure and eventually succeeds', async () => {
    let attempts = 0;
    const pipeline = new MiddlewarePipeline();
    pipeline.use(retryMiddleware(3, 0));

    await pipeline.run('test', {}, async () => {
      attempts++;
      if (attempts < 3) throw new Error('not yet');
    });

    expect(attempts).toBe(3);
  });

  it('retryMiddleware throws after exhausting retries', async () => {
    const pipeline = new MiddlewarePipeline();
    pipeline.use(retryMiddleware(2, 0));

    await expect(
      pipeline.run('test', {}, async () => { throw new Error('always fail'); })
    ).rejects.toThrow('always fail');
  });

  // ---------------------------------------------------------------------------
  // deduplicationMiddleware
  // ---------------------------------------------------------------------------

  it('deduplicationMiddleware cancels duplicate events', async () => {
    const final = vi.fn().mockResolvedValue(undefined);
    const pipeline = new MiddlewarePipeline();
    pipeline.use(deduplicationMiddleware(60_000));

    await pipeline.run('test', { id: 1 }, final);
    await pipeline.run('test', { id: 1 }, final);

    expect(final).toHaveBeenCalledOnce();
  });

  it('deduplicationMiddleware allows different events', async () => {
    const final = vi.fn().mockResolvedValue(undefined);
    const pipeline = new MiddlewarePipeline();
    pipeline.use(deduplicationMiddleware(60_000));

    await pipeline.run('test', { id: 1 }, final);
    await pipeline.run('test', { id: 2 }, final);

    expect(final).toHaveBeenCalledTimes(2);
  });

  // ---------------------------------------------------------------------------
  // enrichmentMiddleware
  // ---------------------------------------------------------------------------

  it('enrichmentMiddleware adds metadata to context', async () => {
    let capturedMeta: Record<string, unknown> = {};
    const pipeline = new MiddlewarePipeline();
    pipeline.use(enrichmentMiddleware(() => ({ requestId: 'req-123', userId: 'user-1' })));

    await pipeline.run('test', {}, async (ctx) => {
      capturedMeta = ctx.metadata;
    });

    expect(capturedMeta.requestId).toBe('req-123');
    expect(capturedMeta.userId).toBe('user-1');
  });

  // ---------------------------------------------------------------------------
  // timeoutMiddleware
  // ---------------------------------------------------------------------------

  it('timeoutMiddleware throws when handler is slow', async () => {
    const pipeline = new MiddlewarePipeline();
    pipeline.use(timeoutMiddleware(30));

    await expect(
      pipeline.run('test', {}, async () => {
        await new Promise((r) => setTimeout(r, 500));
      })
    ).rejects.toThrow(/timed out/);
  });

  // ---------------------------------------------------------------------------
  // errorBoundaryMiddleware
  // ---------------------------------------------------------------------------

  it('errorBoundaryMiddleware suppresses error when onError returns true', async () => {
    const pipeline = new MiddlewarePipeline();
    pipeline.use(errorBoundaryMiddleware(() => true));

    await expect(
      pipeline.run('test', {}, async () => { throw new Error('caught'); })
    ).resolves.toBeUndefined();
  });

  it('errorBoundaryMiddleware re-throws when onError returns false', async () => {
    const pipeline = new MiddlewarePipeline();
    pipeline.use(errorBoundaryMiddleware(() => false));

    await expect(
      pipeline.run('test', {}, async () => { throw new Error('uncaught'); })
    ).rejects.toThrow('uncaught');
  });
});
