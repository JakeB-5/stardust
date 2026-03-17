/**
 * Tests for async context tracking
 */

import { describe, it, expect } from 'vitest';
import {
  withContext,
  getContext,
  getRequestId,
  getCorrelationId,
  setContextValue,
  withoutContext,
  LogContextManager,
} from '../context.js';

describe('LogContext', () => {
  describe('withContext / getContext', () => {
    it('returns empty object outside any context', () => {
      const ctx = withoutContext(() => getContext());
      expect(ctx).toEqual({});
    });

    it('provides context inside withContext', () => {
      withContext({ requestId: 'req-1' }, () => {
        expect(getContext().requestId).toBe('req-1');
      });
    });

    it('context is not visible outside the withContext call', () => {
      withContext({ requestId: 'req-scoped' }, () => {
        // inside
      });
      // context should no longer be visible (or at least not the one we set)
      const ctx = getContext();
      expect(ctx.requestId).not.toBe('req-scoped');
    });

    it('merges nested contexts', () => {
      withContext({ requestId: 'req-1' }, () => {
        withContext({ correlationId: 'corr-1' }, () => {
          const ctx = getContext();
          expect(ctx.requestId).toBe('req-1');
          expect(ctx.correlationId).toBe('corr-1');
        });
      });
    });

    it('inner context overrides outer on key conflict', () => {
      withContext({ requestId: 'outer' }, () => {
        withContext({ requestId: 'inner' }, () => {
          expect(getContext().requestId).toBe('inner');
        });
      });
    });

    it('works with async functions', async () => {
      const result = await withContext({ requestId: 'async-req' }, async () => {
        await new Promise<void>((r) => setTimeout(r, 1));
        return getContext().requestId;
      });
      expect(result).toBe('async-req');
    });

    it('preserves context across await boundaries', async () => {
      await withContext({ requestId: 'persist' }, async () => {
        await new Promise<void>((r) => setTimeout(r, 5));
        expect(getContext().requestId).toBe('persist');
      });
    });

    it('isolates contexts between concurrent async operations', async () => {
      const results: string[] = [];

      await Promise.all([
        withContext({ requestId: 'req-A' }, async () => {
          await new Promise<void>((r) => setTimeout(r, 10));
          results.push(getContext().requestId as string);
        }),
        withContext({ requestId: 'req-B' }, async () => {
          await new Promise<void>((r) => setTimeout(r, 5));
          results.push(getContext().requestId as string);
        }),
      ]);

      expect(results).toContain('req-A');
      expect(results).toContain('req-B');
    });
  });

  describe('getRequestId / getCorrelationId', () => {
    it('returns requestId from context', () => {
      withContext({ requestId: 'my-req' }, () => {
        expect(getRequestId()).toBe('my-req');
      });
    });

    it('returns undefined when no requestId', () => {
      withoutContext(() => {
        expect(getRequestId()).toBeUndefined();
      });
    });

    it('returns correlationId from context', () => {
      withContext({ correlationId: 'corr-abc' }, () => {
        expect(getCorrelationId()).toBe('corr-abc');
      });
    });

    it('returns undefined when no correlationId', () => {
      withoutContext(() => {
        expect(getCorrelationId()).toBeUndefined();
      });
    });
  });

  describe('setContextValue', () => {
    it('returns false when no context is active', () => {
      const result = withoutContext(() => setContextValue('key', 'val'));
      expect(result).toBe(false);
    });

    it('returns true and mutates context when active', () => {
      withContext({ requestId: 'r1' }, () => {
        const ok = setContextValue('extra', 'value');
        expect(ok).toBe(true);
        expect(getContext()['extra']).toBe('value');
      });
    });
  });

  describe('LogContextManager', () => {
    it('provides the same API via OOP wrapper', () => {
      const mgr = new LogContextManager();
      mgr.withContext({ requestId: 'mgr-req' }, () => {
        expect(mgr.getContext().requestId).toBe('mgr-req');
        expect(mgr.getRequestId()).toBe('mgr-req');
      });
    });
  });
});
