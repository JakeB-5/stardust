/**
 * Tests for @stardust/realtime PresenceTracker
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PresenceTracker } from '../presence.js';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('PresenceTracker', () => {
  let tracker: PresenceTracker;

  beforeEach(() => {
    tracker = new PresenceTracker();
  });

  // -------------------------------------------------------------------------
  // track
  // -------------------------------------------------------------------------

  describe('track', () => {
    it('adds a presence entry', () => {
      tracker.track('conn-1', 'lobby', { status: 'online' });
      expect(tracker.isPresent('conn-1', 'lobby')).toBe(true);
    });

    it('emits join event with correct info', () => {
      const handler = vi.fn();
      tracker.onJoin(handler);
      tracker.track('conn-1', 'lobby', { status: 'online' });
      expect(handler).toHaveBeenCalledOnce();
      const info = handler.mock.calls[0][0];
      expect(info.connectionId).toBe('conn-1');
      expect(info.room).toBe('lobby');
      expect(info.state).toEqual({ status: 'online' });
    });

    it('stores a copy of the state (not the original reference)', () => {
      const state = { cursor: { x: 0, y: 0 } };
      tracker.track('conn-1', 'r', state);
      state.cursor.x = 99;
      const info = tracker.get('conn-1', 'r');
      expect(info?.state['cursor']).toEqual({ x: 0, y: 0 });
    });

    it('treats second track as an update (no duplicate join event)', () => {
      const joinHandler = vi.fn();
      const updateHandler = vi.fn();
      tracker.onJoin(joinHandler);
      tracker.onUpdate(updateHandler);
      tracker.track('conn-1', 'r', { status: 'online' });
      tracker.track('conn-1', 'r', { status: 'away' });
      expect(joinHandler).toHaveBeenCalledOnce();
      expect(updateHandler).toHaveBeenCalledOnce();
    });

    it('can track same connection in multiple rooms', () => {
      tracker.track('conn-1', 'room-a', {});
      tracker.track('conn-1', 'room-b', {});
      expect(tracker.getRooms('conn-1')).toHaveLength(2);
    });
  });

  // -------------------------------------------------------------------------
  // untrack
  // -------------------------------------------------------------------------

  describe('untrack', () => {
    it('removes the presence entry', () => {
      tracker.track('conn-1', 'lobby', {});
      tracker.untrack('conn-1', 'lobby');
      expect(tracker.isPresent('conn-1', 'lobby')).toBe(false);
    });

    it('emits leave event with the last known state', () => {
      const handler = vi.fn();
      tracker.onLeave(handler);
      tracker.track('conn-1', 'lobby', { status: 'online' });
      tracker.untrack('conn-1', 'lobby');
      const info = handler.mock.calls[0][0];
      expect(info.state).toEqual({ status: 'online' });
    });

    it('returns false for untracked connection', () => {
      expect(tracker.untrack('conn-999', 'lobby')).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // untrackAll
  // -------------------------------------------------------------------------

  describe('untrackAll', () => {
    it('removes connection from all rooms', () => {
      tracker.track('conn-1', 'a', {});
      tracker.track('conn-1', 'b', {});
      tracker.track('conn-1', 'c', {});
      const removed = tracker.untrackAll('conn-1');
      expect(removed).toHaveLength(3);
      expect(tracker.getRooms('conn-1')).toHaveLength(0);
    });

    it('returns empty array for unknown connection', () => {
      expect(tracker.untrackAll('nobody')).toEqual([]);
    });

    it('emits leave for each room', () => {
      const handler = vi.fn();
      tracker.onLeave(handler);
      tracker.track('conn-1', 'r1', {});
      tracker.track('conn-1', 'r2', {});
      tracker.untrackAll('conn-1');
      expect(handler).toHaveBeenCalledTimes(2);
    });
  });

  // -------------------------------------------------------------------------
  // update
  // -------------------------------------------------------------------------

  describe('update', () => {
    it('merges new state over existing state', () => {
      tracker.track('conn-1', 'r', { status: 'online', cursor: { x: 0 } });
      tracker.update('conn-1', 'r', { cursor: { x: 10 } });
      const info = tracker.get('conn-1', 'r');
      expect(info?.state['status']).toBe('online');
      expect(info?.state['cursor']).toEqual({ x: 10 });
    });

    it('emits update event with previous state', () => {
      const handler = vi.fn();
      tracker.onUpdate(handler);
      tracker.track('conn-1', 'r', { status: 'online' });
      tracker.update('conn-1', 'r', { status: 'away' });
      const [info, prevState] = handler.mock.calls[0];
      expect(info.state['status']).toBe('away');
      expect(prevState['status']).toBe('online');
    });

    it('returns false for non-existent entry', () => {
      expect(tracker.update('conn-999', 'r', {})).toBe(false);
    });

    it('updates the updatedAt timestamp', async () => {
      tracker.track('conn-1', 'r', {});
      const before = tracker.get('conn-1', 'r')!.updatedAt;
      await new Promise((r) => setTimeout(r, 5));
      tracker.update('conn-1', 'r', { x: 1 });
      const after = tracker.get('conn-1', 'r')!.updatedAt;
      expect(after.getTime()).toBeGreaterThan(before.getTime());
    });
  });

  // -------------------------------------------------------------------------
  // replace
  // -------------------------------------------------------------------------

  describe('replace', () => {
    it('overwrites entire state', () => {
      tracker.track('conn-1', 'r', { a: 1, b: 2 });
      tracker.replace('conn-1', 'r', { c: 3 });
      const info = tracker.get('conn-1', 'r');
      expect(info?.state).toEqual({ c: 3 });
    });
  });

  // -------------------------------------------------------------------------
  // getPresence
  // -------------------------------------------------------------------------

  describe('getPresence', () => {
    it('returns all presence entries for a room', () => {
      tracker.track('conn-1', 'lobby', { status: 'online' });
      tracker.track('conn-2', 'lobby', { status: 'away' });
      tracker.track('conn-3', 'other', {});
      const presence = tracker.getPresence('lobby');
      expect(presence).toHaveLength(2);
      const ids = presence.map((p) => p.connectionId).sort();
      expect(ids).toEqual(['conn-1', 'conn-2']);
    });

    it('returns empty array for room with no presence', () => {
      expect(tracker.getPresence('empty')).toEqual([]);
    });
  });

  // -------------------------------------------------------------------------
  // size
  // -------------------------------------------------------------------------

  describe('size', () => {
    it('tracks total entries across all rooms', () => {
      expect(tracker.size).toBe(0);
      tracker.track('c1', 'r1', {});
      tracker.track('c1', 'r2', {});
      tracker.track('c2', 'r1', {});
      expect(tracker.size).toBe(3);
    });
  });

  // -------------------------------------------------------------------------
  // clear
  // -------------------------------------------------------------------------

  describe('clear', () => {
    it('removes all entries', () => {
      tracker.track('c1', 'r', {});
      tracker.track('c2', 'r', {});
      tracker.clear();
      expect(tracker.size).toBe(0);
    });
  });
});
