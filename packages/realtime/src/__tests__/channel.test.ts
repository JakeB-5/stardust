/**
 * Tests for @stardust/realtime ChannelManager
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ChannelManager, patternToRegex, isPattern } from '../channel.js';
import type { Connection } from '../connection.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeConn(id: string, open = true): Connection {
  return { id, isOpen: open, send: vi.fn() } as unknown as Connection;
}

// ---------------------------------------------------------------------------
// patternToRegex / isPattern helpers
// ---------------------------------------------------------------------------

describe('patternToRegex', () => {
  it('matches exact channel with no wildcards', () => {
    const re = patternToRegex('chat');
    expect(re.test('chat')).toBe(true);
    expect(re.test('chats')).toBe(false);
  });

  it('* matches one segment but not dots', () => {
    const re = patternToRegex('chat.*');
    expect(re.test('chat.room1')).toBe(true);
    expect(re.test('chat.room.sub')).toBe(false);
    expect(re.test('other.room')).toBe(false);
  });

  it('** matches across dots', () => {
    const re = patternToRegex('chat.**');
    expect(re.test('chat.room')).toBe(true);
    expect(re.test('chat.room.sub')).toBe(true);
  });
});

describe('isPattern', () => {
  it('returns true for patterns with *', () => {
    expect(isPattern('chat.*')).toBe(true);
    expect(isPattern('**')).toBe(true);
  });

  it('returns false for exact channel names', () => {
    expect(isPattern('chat.room1')).toBe(false);
    expect(isPattern('updates')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// ChannelManager
// ---------------------------------------------------------------------------

describe('ChannelManager', () => {
  let mgr: ChannelManager;

  beforeEach(() => {
    mgr = new ChannelManager();
  });

  // -------------------------------------------------------------------------
  // subscribe
  // -------------------------------------------------------------------------

  describe('subscribe', () => {
    it('returns ok on first subscribe', async () => {
      const result = await mgr.subscribe('c1', 'chat');
      expect(result).toBe('ok');
    });

    it('returns already_subscribed on duplicate subscribe', async () => {
      await mgr.subscribe('c1', 'chat');
      const result = await mgr.subscribe('c1', 'chat');
      expect(result).toBe('already_subscribed');
    });

    it('returns unauthorized when auth handler denies', async () => {
      mgr.authorize('private', () => false);
      const result = await mgr.subscribe('c1', 'private');
      expect(result).toBe('unauthorized');
    });

    it('allows when auth handler returns true', async () => {
      mgr.authorize('public', () => true);
      const result = await mgr.subscribe('c1', 'public');
      expect(result).toBe('ok');
    });

    it('uses default auth handler as fallback', async () => {
      mgr.setDefaultAuthHandler(() => false);
      const result = await mgr.subscribe('c1', 'anything');
      expect(result).toBe('unauthorized');
    });

    it('emits subscribe event', async () => {
      const handler = vi.fn();
      mgr.on('subscribe', handler);
      await mgr.subscribe('c1', 'ch');
      expect(handler).toHaveBeenCalledWith('c1', 'ch');
    });

    it('accepts pattern subscriptions', async () => {
      const result = await mgr.subscribe('c1', 'chat.*');
      expect(result).toBe('ok');
      expect(isPattern('chat.*')).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // unsubscribe
  // -------------------------------------------------------------------------

  describe('unsubscribe', () => {
    it('removes an existing subscription', async () => {
      await mgr.subscribe('c1', 'ch');
      expect(mgr.unsubscribe('c1', 'ch')).toBe(true);
      expect(mgr.isSubscribed('c1', 'ch')).toBe(false);
    });

    it('returns false for non-existent subscription', () => {
      expect(mgr.unsubscribe('c1', 'ghost')).toBe(false);
    });

    it('emits unsubscribe event', async () => {
      const handler = vi.fn();
      mgr.on('unsubscribe', handler);
      await mgr.subscribe('c1', 'ch');
      mgr.unsubscribe('c1', 'ch');
      expect(handler).toHaveBeenCalledWith('c1', 'ch');
    });
  });

  // -------------------------------------------------------------------------
  // unsubscribeAll
  // -------------------------------------------------------------------------

  describe('unsubscribeAll', () => {
    it('removes all subscriptions for a connection', async () => {
      await mgr.subscribe('c1', 'a');
      await mgr.subscribe('c1', 'b');
      await mgr.subscribe('c1', 'c.*');
      const removed = mgr.unsubscribeAll('c1');
      expect(removed).toHaveLength(3);
      expect(mgr.getSubscriptions('c1')).toHaveLength(0);
    });

    it('returns empty array for unknown connection', () => {
      expect(mgr.unsubscribeAll('nobody')).toEqual([]);
    });
  });

  // -------------------------------------------------------------------------
  // publish
  // -------------------------------------------------------------------------

  describe('publish', () => {
    it('delivers to exact subscribers', async () => {
      const c1 = makeConn('c1');
      mgr.setConnectionLookup((id) => (id === 'c1' ? c1 : undefined));
      await mgr.subscribe('c1', 'news');
      const count = mgr.publish('news', 'headline');
      expect(count).toBe(1);
      expect(c1.send).toHaveBeenCalledWith('headline');
    });

    it('delivers to pattern subscribers', async () => {
      const c1 = makeConn('c1');
      mgr.setConnectionLookup(() => c1);
      await mgr.subscribe('c1', 'chat.*');
      const count = mgr.publish('chat.general', 'hello');
      expect(count).toBe(1);
      expect(c1.send).toHaveBeenCalledWith('hello');
    });

    it('does not deliver to non-matching pattern', async () => {
      const c1 = makeConn('c1');
      mgr.setConnectionLookup(() => c1);
      await mgr.subscribe('c1', 'chat.*');
      const count = mgr.publish('events.update', 'data');
      expect(count).toBe(0);
    });

    it('delivers to both exact and pattern subscribers without duplicates', async () => {
      const c1 = makeConn('c1');
      mgr.setConnectionLookup(() => c1);
      await mgr.subscribe('c1', 'chat.general');
      await mgr.subscribe('c1', 'chat.*');
      const count = mgr.publish('chat.general', 'hi');
      // c1 should only receive it once
      expect(count).toBe(1);
      expect(c1.send).toHaveBeenCalledTimes(1);
    });

    it('skips closed connections', async () => {
      const c1 = makeConn('c1', false);
      mgr.setConnectionLookup(() => c1);
      await mgr.subscribe('c1', 'ch');
      expect(mgr.publish('ch', 'data')).toBe(0);
    });

    it('emits publish event', async () => {
      const handler = vi.fn();
      mgr.on('publish', handler);
      mgr.publish('ch', 'data');
      expect(handler).toHaveBeenCalledWith('ch', 'data', 0);
    });
  });

  // -------------------------------------------------------------------------
  // queries
  // -------------------------------------------------------------------------

  describe('queries', () => {
    it('getSubscriptions returns all subscribed channels', async () => {
      await mgr.subscribe('c1', 'a');
      await mgr.subscribe('c1', 'b');
      const subs = mgr.getSubscriptions('c1').sort();
      expect(subs).toEqual(['a', 'b']);
    });

    it('getSubscribers returns matching connection ids', async () => {
      await mgr.subscribe('c1', 'news');
      await mgr.subscribe('c2', 'news');
      const subs = mgr.getSubscribers('news').sort();
      expect(subs).toEqual(['c1', 'c2']);
    });

    it('subscriptionCount tracks total subscriptions', async () => {
      expect(mgr.subscriptionCount).toBe(0);
      await mgr.subscribe('c1', 'a');
      await mgr.subscribe('c1', 'b');
      expect(mgr.subscriptionCount).toBe(2);
    });
  });
});
