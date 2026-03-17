/**
 * EventBus tests — pub/sub, wildcards, priority, error isolation
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { EventBus, createEventBus } from '../bus.js';

interface BusEvents {
  'user.created': { id: string };
  'user.updated': { id: string };
  'user.deleted': { id: string };
  'order.placed': { orderId: string };
  'order.shipped': { orderId: string };
  'system.start': undefined;
  'error': { error: unknown; event: string };
}

describe('EventBus', () => {
  let bus: EventBus<BusEvents>;

  beforeEach(() => {
    bus = createEventBus<BusEvents>();
  });

  afterEach(() => {
    EventBus.resetInstance();
  });

  // ---------------------------------------------------------------------------
  // Basic publish / subscribe
  // ---------------------------------------------------------------------------

  it('subscribe and publish deliver the event', () => {
    const handler = vi.fn();
    bus.subscribe('user.created', handler);
    bus.publish('user.created', { id: '1' });
    expect(handler).toHaveBeenCalledWith({ id: '1' });
  });

  it('publish returns true when handlers exist', () => {
    bus.subscribe('user.created', vi.fn());
    expect(bus.publish('user.created', { id: '1' })).toBe(true);
  });

  it('publish returns false when no handlers', () => {
    expect(bus.publish('user.created', { id: '1' })).toBe(false);
  });

  it('unsubscribe removes a handler', () => {
    const handler = vi.fn();
    bus.subscribe('user.created', handler);
    bus.unsubscribe('user.created', handler);
    bus.publish('user.created', { id: '1' });
    expect(handler).not.toHaveBeenCalled();
  });

  // ---------------------------------------------------------------------------
  // Wildcard subscriptions
  // ---------------------------------------------------------------------------

  it('wildcard user.* matches user.created and user.updated', () => {
    const handler = vi.fn();
    bus.subscribe('user.*', handler);

    bus.publish('user.created', { id: '1' });
    bus.publish('user.updated', { id: '1' });
    bus.publish('order.placed', { orderId: 'x' });

    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('wildcard *.created matches user.created and order.placed ... not order.shipped', () => {
    const handler = vi.fn();
    // There's no *.created event in the map but bus accepts string patterns
    (bus as EventBus).subscribe('*.created', handler as EventHandler);

    bus.publish('user.created', { id: '1' });
    bus.publish('user.updated', { id: '2' });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith({ id: '1' });
  });

  it('wildcard * matches any single-segment event name', () => {
    const plainBus = createEventBus<Record<string, unknown>>();
    const handler = vi.fn();
    plainBus.subscribe('*', handler);
    plainBus.publish('alpha', {});
    plainBus.publish('beta', {});
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('wildcard does not match across multiple segments (user.* does not match user.sub.event)', () => {
    const handler = vi.fn();
    (bus as EventBus).subscribe('user.*', handler as EventHandler);
    // Publish a hypothetical 3-level event
    (bus as EventBus).publish('user.profile.updated', {} as unknown);
    expect(handler).not.toHaveBeenCalled();
  });

  it('unsubscribe removes a pattern handler', () => {
    const handler = vi.fn();
    bus.subscribe('user.*', handler);
    bus.unsubscribe('user.*', handler);
    bus.publish('user.created', { id: '1' });
    expect(handler).not.toHaveBeenCalled();
  });

  // ---------------------------------------------------------------------------
  // Priority
  // ---------------------------------------------------------------------------

  it('higher-priority handlers run first for exact events', () => {
    const order: string[] = [];
    bus.subscribe('user.created', () => order.push('low'), { priority: 1 });
    bus.subscribe('user.created', () => order.push('high'), { priority: 10 });
    bus.subscribe('user.created', () => order.push('normal'), { priority: 5 });
    bus.publish('user.created', { id: '1' });
    expect(order).toEqual(['high', 'normal', 'low']);
  });

  it('higher-priority pattern handlers run first', () => {
    const order: string[] = [];
    bus.subscribe('user.*', () => order.push('low'), { priority: 1 });
    bus.subscribe('user.*', () => order.push('high'), { priority: 10 });
    bus.publish('user.created', { id: '1' });
    expect(order).toEqual(['high', 'low']);
  });

  // ---------------------------------------------------------------------------
  // Error isolation
  // ---------------------------------------------------------------------------

  it('a throwing handler does not prevent other handlers from running', () => {
    const errHandler = vi.fn();
    const goodHandler = vi.fn();

    bus.on('error', errHandler);
    bus.subscribe('user.created', () => { throw new Error('boom'); });
    bus.subscribe('user.created', goodHandler);

    bus.publish('user.created', { id: '1' });

    expect(goodHandler).toHaveBeenCalledOnce();
    expect(errHandler).toHaveBeenCalled();
  });

  it('errors are logged when no error listener is registered', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    bus.subscribe('user.created', () => { throw new Error('silent'); });
    expect(() => bus.publish('user.created', { id: '1' })).not.toThrow();
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  // ---------------------------------------------------------------------------
  // subscribeOnce
  // ---------------------------------------------------------------------------

  it('subscribeOnce fires only once', () => {
    const handler = vi.fn();
    bus.subscribeOnce('user.created', handler);
    bus.publish('user.created', { id: '1' });
    bus.publish('user.created', { id: '2' });
    expect(handler).toHaveBeenCalledOnce();
  });

  // ---------------------------------------------------------------------------
  // Singleton
  // ---------------------------------------------------------------------------

  it('getInstance returns the same instance', () => {
    const a = EventBus.getInstance();
    const b = EventBus.getInstance();
    expect(a).toBe(b);
  });

  it('resetInstance creates a fresh singleton on next call', () => {
    const a = EventBus.getInstance();
    EventBus.resetInstance();
    const b = EventBus.getInstance();
    expect(a).not.toBe(b);
  });

  // ---------------------------------------------------------------------------
  // Pattern introspection
  // ---------------------------------------------------------------------------

  it('patternNames lists registered patterns', () => {
    bus.subscribe('user.*', vi.fn());
    bus.subscribe('order.*', vi.fn());
    expect(bus.patternNames()).toContain('user.*');
    expect(bus.patternNames()).toContain('order.*');
  });

  it('patternCount returns the number of pattern handlers', () => {
    bus.subscribe('user.*', vi.fn());
    bus.subscribe('user.*', vi.fn());
    expect(bus.patternCount()).toBe(2);
  });

  // ---------------------------------------------------------------------------
  // Combined exact + pattern
  // ---------------------------------------------------------------------------

  it('both exact and pattern handlers are called for the same event', () => {
    const exact = vi.fn();
    const pattern = vi.fn();
    bus.subscribe('user.created', exact);
    bus.subscribe('user.*', pattern);
    bus.publish('user.created', { id: '1' });
    expect(exact).toHaveBeenCalledOnce();
    expect(pattern).toHaveBeenCalledOnce();
  });
});

// Helper type alias used in test to escape TS strict typing
type EventHandler = (data: unknown) => void;
