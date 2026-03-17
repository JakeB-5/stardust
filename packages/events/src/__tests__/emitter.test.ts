/**
 * TypedEventEmitter tests
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TypedEventEmitter } from '../emitter.js';

interface TestEvents {
  'data': { value: number };
  'message': { text: string };
  'empty': undefined;
  'error': { error: unknown; event: string };
  'counter': number;
}

describe('TypedEventEmitter', () => {
  let emitter: TypedEventEmitter<TestEvents>;

  beforeEach(() => {
    emitter = new TypedEventEmitter<TestEvents>();
  });

  // ---------------------------------------------------------------------------
  // on / emit
  // ---------------------------------------------------------------------------

  it('calls a registered handler when the event is emitted', () => {
    const handler = vi.fn();
    emitter.on('data', handler);
    emitter.emit('data', { value: 42 });
    expect(handler).toHaveBeenCalledOnce();
    expect(handler).toHaveBeenCalledWith({ value: 42 });
  });

  it('calls multiple handlers for the same event in priority order', () => {
    const order: number[] = [];
    emitter.on('data', () => order.push(1), { priority: 5 });
    emitter.on('data', () => order.push(2), { priority: 10 });
    emitter.on('data', () => order.push(3), { priority: 1 });
    emitter.emit('data', { value: 0 });
    expect(order).toEqual([2, 1, 3]);
  });

  it('returns true when there are listeners', () => {
    emitter.on('data', vi.fn());
    expect(emitter.emit('data', { value: 1 })).toBe(true);
  });

  it('returns false when there are no listeners', () => {
    expect(emitter.emit('data', { value: 1 })).toBe(false);
  });

  // ---------------------------------------------------------------------------
  // once
  // ---------------------------------------------------------------------------

  it('once-handler is called only once', () => {
    const handler = vi.fn();
    emitter.once('data', handler);
    emitter.emit('data', { value: 1 });
    emitter.emit('data', { value: 2 });
    expect(handler).toHaveBeenCalledOnce();
    expect(handler).toHaveBeenCalledWith({ value: 1 });
  });

  it('once-handler is removed after firing', () => {
    emitter.once('data', vi.fn());
    expect(emitter.listenerCount('data')).toBe(1);
    emitter.emit('data', { value: 1 });
    expect(emitter.listenerCount('data')).toBe(0);
  });

  // ---------------------------------------------------------------------------
  // off
  // ---------------------------------------------------------------------------

  it('off removes a specific handler', () => {
    const handler = vi.fn();
    emitter.on('data', handler);
    emitter.off('data', handler);
    emitter.emit('data', { value: 1 });
    expect(handler).not.toHaveBeenCalled();
  });

  it('off is a no-op when handler is not registered', () => {
    expect(() => emitter.off('data', vi.fn())).not.toThrow();
  });

  it('off does not remove other handlers for the same event', () => {
    const h1 = vi.fn();
    const h2 = vi.fn();
    emitter.on('data', h1);
    emitter.on('data', h2);
    emitter.off('data', h1);
    emitter.emit('data', { value: 1 });
    expect(h1).not.toHaveBeenCalled();
    expect(h2).toHaveBeenCalledOnce();
  });

  // ---------------------------------------------------------------------------
  // removeAllListeners
  // ---------------------------------------------------------------------------

  it('removeAllListeners() clears all handlers', () => {
    emitter.on('data', vi.fn());
    emitter.on('message', vi.fn());
    emitter.removeAllListeners();
    expect(emitter.eventNames()).toHaveLength(0);
  });

  it('removeAllListeners(event) clears only that event', () => {
    emitter.on('data', vi.fn());
    emitter.on('message', vi.fn());
    emitter.removeAllListeners('data');
    expect(emitter.listenerCount('data')).toBe(0);
    expect(emitter.listenerCount('message')).toBe(1);
  });

  // ---------------------------------------------------------------------------
  // listenerCount / eventNames / listeners
  // ---------------------------------------------------------------------------

  it('listenerCount returns the correct count', () => {
    emitter.on('data', vi.fn());
    emitter.on('data', vi.fn());
    expect(emitter.listenerCount('data')).toBe(2);
  });

  it('listenerCount returns 0 for unknown events', () => {
    expect(emitter.listenerCount('counter')).toBe(0);
  });

  it('eventNames returns only events with registered handlers', () => {
    emitter.on('data', vi.fn());
    emitter.on('message', vi.fn());
    const names = emitter.eventNames();
    expect(names).toContain('data');
    expect(names).toContain('message');
    expect(names).toHaveLength(2);
  });

  it('listeners() returns the handler functions', () => {
    const h1 = vi.fn();
    const h2 = vi.fn();
    emitter.on('data', h1);
    emitter.on('data', h2);
    expect(emitter.listeners('data')).toContain(h1);
    expect(emitter.listeners('data')).toContain(h2);
  });

  // ---------------------------------------------------------------------------
  // setMaxListeners / memory leak warning
  // ---------------------------------------------------------------------------

  it('setMaxListeners returns the emitter for chaining', () => {
    expect(emitter.setMaxListeners(20)).toBe(emitter);
  });

  it('getMaxListeners returns the configured value', () => {
    emitter.setMaxListeners(5);
    expect(emitter.getMaxListeners()).toBe(5);
  });

  it('warns when listener count exceeds max', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    emitter.setMaxListeners(2);
    emitter.on('data', vi.fn());
    emitter.on('data', vi.fn());
    emitter.on('data', vi.fn()); // exceeds max
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('setMaxListeners(0) disables the warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    emitter.setMaxListeners(0);
    for (let i = 0; i < 20; i++) emitter.on('data', vi.fn());
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  // ---------------------------------------------------------------------------
  // waitFor
  // ---------------------------------------------------------------------------

  it('waitFor resolves on the next emit', async () => {
    setTimeout(() => emitter.emit('data', { value: 99 }), 10);
    const result = await emitter.waitFor('data');
    expect(result).toEqual({ value: 99 });
  });

  it('waitFor rejects after timeout', async () => {
    await expect(emitter.waitFor('data', 20)).rejects.toThrow(/timed out/);
  });

  it('waitFor resolves immediately if emitted before timeout', async () => {
    setTimeout(() => emitter.emit('data', { value: 1 }), 5);
    const result = await emitter.waitFor('data', 1000);
    expect(result).toEqual({ value: 1 });
  });

  // ---------------------------------------------------------------------------
  // Error propagation
  // ---------------------------------------------------------------------------

  it('errors in handlers are dispatched to error event listeners', () => {
    const errorHandler = vi.fn();
    emitter.on('error', errorHandler);
    emitter.on('data', () => { throw new Error('oops'); });
    emitter.emit('data', { value: 1 });
    expect(errorHandler).toHaveBeenCalled();
  });

  it('throws if no error listener is registered', () => {
    emitter.on('data', () => { throw new Error('boom'); });
    expect(() => emitter.emit('data', { value: 1 })).toThrow('boom');
  });
});
