/**
 * AsyncEventEmitter tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AsyncEventEmitter } from '../async-emitter.js';
import { AggregateHandlerError, HandlerTimeoutError } from '../types.js';

interface AsyncEvents {
  'job': { id: string };
  'tick': number;
  'done': undefined;
}

describe('AsyncEventEmitter', () => {
  let emitter: AsyncEventEmitter<AsyncEvents>;

  beforeEach(() => {
    emitter = new AsyncEventEmitter<AsyncEvents>();
  });

  // ---------------------------------------------------------------------------
  // on / off / once
  // ---------------------------------------------------------------------------

  it('registers a handler with on()', async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    emitter.on('job', handler);
    await emitter.emitAsync('job', { id: '1' });
    expect(handler).toHaveBeenCalledWith({ id: '1' });
  });

  it('once() fires only one time', async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    emitter.once('job', handler);
    await emitter.emitAsync('job', { id: '1' });
    await emitter.emitAsync('job', { id: '2' });
    expect(handler).toHaveBeenCalledOnce();
  });

  it('off() removes the handler', async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    emitter.on('job', handler);
    emitter.off('job', handler);
    await emitter.emitAsync('job', { id: '1' });
    expect(handler).not.toHaveBeenCalled();
  });

  it('removeAllListeners() clears all handlers', async () => {
    const h = vi.fn().mockResolvedValue(undefined);
    emitter.on('job', h);
    emitter.on('tick', h);
    emitter.removeAllListeners();
    await emitter.emitAsync('job', { id: '1' });
    expect(h).not.toHaveBeenCalled();
  });

  // ---------------------------------------------------------------------------
  // emitSerial
  // ---------------------------------------------------------------------------

  it('emitSerial calls handlers in registered order', async () => {
    const order: number[] = [];
    emitter.on('tick', async (v) => { order.push(v); });
    emitter.on('tick', async (v) => { order.push(v * 2); });
    await emitter.emitSerial('tick', 3);
    expect(order).toEqual([3, 6]);
  });

  it('emitSerial continues after a handler error and re-throws first error', async () => {
    const second = vi.fn().mockResolvedValue(undefined);
    emitter.on('tick', async () => { throw new Error('first fail'); });
    emitter.on('tick', second);

    await expect(emitter.emitSerial('tick', 1)).rejects.toThrow('first fail');
    expect(second).toHaveBeenCalledOnce();
  });

  // ---------------------------------------------------------------------------
  // emitParallel
  // ---------------------------------------------------------------------------

  it('emitParallel runs all handlers concurrently', async () => {
    const started: number[] = [];
    const finished: number[] = [];

    emitter.on('tick', async (v) => {
      started.push(v);
      await new Promise((r) => setTimeout(r, 20));
      finished.push(v);
    });
    emitter.on('tick', async (v) => {
      started.push(v * 10);
      await new Promise((r) => setTimeout(r, 5));
      finished.push(v * 10);
    });

    await emitter.emitParallel('tick', 1);
    // Both started before either finished
    expect(started).toContain(1);
    expect(started).toContain(10);
    // Shorter one finishes first
    expect(finished[0]).toBe(10);
    expect(finished[1]).toBe(1);
  });

  it('emitParallel collects all errors into AggregateHandlerError', async () => {
    emitter.on('tick', async () => { throw new Error('err A'); });
    emitter.on('tick', async () => { throw new Error('err B'); });

    await expect(emitter.emitParallel('tick', 1)).rejects.toBeInstanceOf(AggregateHandlerError);

    try {
      await emitter.emitParallel('tick', 1);
    } catch (e) {
      const agg = e as AggregateHandlerError;
      expect(agg.errors).toHaveLength(2);
      expect(agg.errors.map((e) => e.message)).toContain('err A');
      expect(agg.errors.map((e) => e.message)).toContain('err B');
    }
  });

  // ---------------------------------------------------------------------------
  // Handler timeout
  // ---------------------------------------------------------------------------

  it('times out a slow handler', async () => {
    emitter.on(
      'tick',
      async () => { await new Promise((r) => setTimeout(r, 500)); },
      { timeout: 30 },
    );

    await expect(emitter.emitSerial('tick', 1)).rejects.toBeInstanceOf(HandlerTimeoutError);
  });

  it('does not time out a fast handler', async () => {
    emitter.on(
      'tick',
      async (v) => { return; },
      { timeout: 500 },
    );
    await expect(emitter.emitSerial('tick', 1)).resolves.toBeUndefined();
  });

  // ---------------------------------------------------------------------------
  // Priority
  // ---------------------------------------------------------------------------

  it('higher-priority handlers run first in serial mode', async () => {
    const order: string[] = [];
    emitter.on('tick', async () => { order.push('low'); }, { priority: 1 });
    emitter.on('tick', async () => { order.push('high'); }, { priority: 10 });
    await emitter.emitSerial('tick', 1);
    expect(order).toEqual(['high', 'low']);
  });

  // ---------------------------------------------------------------------------
  // waitFor
  // ---------------------------------------------------------------------------

  it('waitFor resolves on next emit', async () => {
    setTimeout(() => emitter.emit?.('tick' as keyof AsyncEvents, 77), 10);
    // Use the on() + promise pattern since waitFor is on this class
    const p = emitter.waitFor('tick');
    // Trigger manually
    setTimeout(() => {
      // manually trigger — simulate via a fake emit by calling handlers
      emitter.emitAsync('tick', 77);
    }, 5);
    const val = await p;
    expect(val).toBe(77);
  });

  it('waitFor rejects on timeout', async () => {
    await expect(emitter.waitFor('tick', 20)).rejects.toThrow(/timed out/);
  });

  // ---------------------------------------------------------------------------
  // Introspection
  // ---------------------------------------------------------------------------

  it('listenerCount returns correct count', () => {
    emitter.on('tick', vi.fn());
    emitter.on('tick', vi.fn());
    expect(emitter.listenerCount('tick')).toBe(2);
  });

  it('eventNames lists events with handlers', () => {
    emitter.on('tick', vi.fn());
    emitter.on('job', vi.fn());
    expect(emitter.eventNames()).toContain('tick');
    expect(emitter.eventNames()).toContain('job');
  });

  it('listeners() returns handler functions', () => {
    const h = vi.fn();
    emitter.on('tick', h);
    expect(emitter.listeners('tick')).toContain(h);
  });

  // ---------------------------------------------------------------------------
  // emitAsync is alias for emitSerial
  // ---------------------------------------------------------------------------

  it('emitAsync is an alias for emitSerial', async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    emitter.on('tick', handler);
    await emitter.emitAsync('tick', 5);
    expect(handler).toHaveBeenCalledWith(5);
  });
});
