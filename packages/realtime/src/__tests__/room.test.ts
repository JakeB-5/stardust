/**
 * Tests for @stardust/realtime RoomManager
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RoomManager } from '../room.js';
import type { Connection } from '../connection.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeConnection(id: string, open = true): Connection {
  return {
    id,
    isOpen: open,
    send: vi.fn(),
  } as unknown as Connection;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('RoomManager', () => {
  let mgr: RoomManager;

  beforeEach(() => {
    mgr = new RoomManager();
  });

  // -------------------------------------------------------------------------
  // join
  // -------------------------------------------------------------------------

  describe('join', () => {
    it('creates the room when first member joins', () => {
      mgr.join('conn-1', 'lobby');
      expect(mgr.hasRoom('lobby')).toBe(true);
    });

    it('emits roomCreated event on first join', () => {
      const handler = vi.fn();
      mgr.on('roomCreated', handler);
      mgr.join('conn-1', 'lobby');
      expect(handler).toHaveBeenCalledWith('lobby');
    });

    it('emits join event', () => {
      const handler = vi.fn();
      mgr.on('join', handler);
      mgr.join('conn-1', 'lobby');
      expect(handler).toHaveBeenCalledWith('conn-1', 'lobby');
    });

    it('does not emit roomCreated for subsequent members', () => {
      const handler = vi.fn();
      mgr.join('conn-1', 'lobby');
      mgr.on('roomCreated', handler);
      mgr.join('conn-2', 'lobby');
      expect(handler).not.toHaveBeenCalled();
    });

    it('is idempotent — joining same room twice does nothing', () => {
      const joinHandler = vi.fn();
      mgr.on('join', joinHandler);
      mgr.join('conn-1', 'lobby');
      mgr.join('conn-1', 'lobby');
      expect(joinHandler).toHaveBeenCalledTimes(1);
      expect(mgr.getRoomMembers('lobby')).toHaveLength(1);
    });

    it('allows a connection to join multiple rooms', () => {
      mgr.join('conn-1', 'room-a');
      mgr.join('conn-1', 'room-b');
      expect(mgr.getRooms('conn-1')).toContain('room-a');
      expect(mgr.getRooms('conn-1')).toContain('room-b');
    });
  });

  // -------------------------------------------------------------------------
  // leave
  // -------------------------------------------------------------------------

  describe('leave', () => {
    it('removes the member from the room', () => {
      mgr.join('conn-1', 'lobby');
      mgr.leave('conn-1', 'lobby');
      expect(mgr.isMember('conn-1', 'lobby')).toBe(false);
    });

    it('emits leave event', () => {
      const handler = vi.fn();
      mgr.on('leave', handler);
      mgr.join('conn-1', 'lobby');
      mgr.leave('conn-1', 'lobby');
      expect(handler).toHaveBeenCalledWith('conn-1', 'lobby');
    });

    it('auto-deletes empty room and emits roomDeleted', () => {
      const handler = vi.fn();
      mgr.on('roomDeleted', handler);
      mgr.join('conn-1', 'lobby');
      mgr.leave('conn-1', 'lobby');
      expect(mgr.hasRoom('lobby')).toBe(false);
      expect(handler).toHaveBeenCalledWith('lobby');
    });

    it('does not delete room if other members remain', () => {
      mgr.join('conn-1', 'lobby');
      mgr.join('conn-2', 'lobby');
      mgr.leave('conn-1', 'lobby');
      expect(mgr.hasRoom('lobby')).toBe(true);
    });

    it('returns false when connection is not in the room', () => {
      mgr.join('conn-1', 'lobby');
      expect(mgr.leave('conn-2', 'lobby')).toBe(false);
    });

    it('returns false for non-existent room', () => {
      expect(mgr.leave('conn-1', 'ghost')).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // leaveAll
  // -------------------------------------------------------------------------

  describe('leaveAll', () => {
    it('removes connection from all rooms', () => {
      mgr.join('conn-1', 'a');
      mgr.join('conn-1', 'b');
      mgr.join('conn-1', 'c');
      const left = mgr.leaveAll('conn-1');
      expect(left).toHaveLength(3);
      expect(mgr.getRooms('conn-1')).toHaveLength(0);
    });

    it('returns empty array for unknown connection', () => {
      expect(mgr.leaveAll('nobody')).toEqual([]);
    });

    it('deletes rooms that become empty', () => {
      mgr.join('conn-1', 'solo');
      mgr.leaveAll('conn-1');
      expect(mgr.hasRoom('solo')).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // broadcast
  // -------------------------------------------------------------------------

  describe('broadcast', () => {
    it('sends to all open members', () => {
      const c1 = makeConnection('conn-1');
      const c2 = makeConnection('conn-2');
      mgr.setConnectionLookup((id) => (id === 'conn-1' ? c1 : c2));
      mgr.join('conn-1', 'lobby');
      mgr.join('conn-2', 'lobby');
      const count = mgr.broadcast('lobby', 'hello');
      expect(count).toBe(2);
      expect(c1.send).toHaveBeenCalledWith('hello');
      expect(c2.send).toHaveBeenCalledWith('hello');
    });

    it('skips excluded connections', () => {
      const c1 = makeConnection('conn-1');
      const c2 = makeConnection('conn-2');
      mgr.setConnectionLookup((id) => (id === 'conn-1' ? c1 : c2));
      mgr.join('conn-1', 'lobby');
      mgr.join('conn-2', 'lobby');
      const count = mgr.broadcast('lobby', 'hello', ['conn-1']);
      expect(count).toBe(1);
      expect(c1.send).not.toHaveBeenCalled();
      expect(c2.send).toHaveBeenCalledWith('hello');
    });

    it('skips closed connections', () => {
      const c1 = makeConnection('conn-1', false); // closed
      mgr.setConnectionLookup(() => c1);
      mgr.join('conn-1', 'lobby');
      const count = mgr.broadcast('lobby', 'hello');
      expect(count).toBe(0);
    });

    it('returns 0 for non-existent room', () => {
      expect(mgr.broadcast('ghost', 'data')).toBe(0);
    });
  });

  // -------------------------------------------------------------------------
  // queries
  // -------------------------------------------------------------------------

  describe('queries', () => {
    it('getRoomMembers returns all members', () => {
      mgr.join('c1', 'room');
      mgr.join('c2', 'room');
      expect(mgr.getRoomMembers('room').sort()).toEqual(['c1', 'c2']);
    });

    it('getRooms returns all rooms for a connection', () => {
      mgr.join('c1', 'a');
      mgr.join('c1', 'b');
      expect(mgr.getRooms('c1').sort()).toEqual(['a', 'b']);
    });

    it('getRoomInfo returns correct metadata', () => {
      mgr.join('c1', 'r');
      const info = mgr.getRoomInfo('r');
      expect(info?.name).toBe('r');
      expect(info?.memberCount).toBe(1);
      expect(info?.createdAt).toBeInstanceOf(Date);
    });

    it('getRoomInfo returns undefined for missing room', () => {
      expect(mgr.getRoomInfo('ghost')).toBeUndefined();
    });

    it('listRooms returns all existing rooms', () => {
      mgr.join('c1', 'alpha');
      mgr.join('c2', 'beta');
      const names = mgr.listRooms().map((r) => r.name).sort();
      expect(names).toEqual(['alpha', 'beta']);
    });

    it('roomCount tracks correctly', () => {
      expect(mgr.roomCount).toBe(0);
      mgr.join('c1', 'r1');
      expect(mgr.roomCount).toBe(1);
      mgr.join('c1', 'r2');
      expect(mgr.roomCount).toBe(2);
      mgr.leave('c1', 'r1');
      expect(mgr.roomCount).toBe(1);
    });
  });

  // -------------------------------------------------------------------------
  // deleteRoom
  // -------------------------------------------------------------------------

  describe('deleteRoom', () => {
    it('removes room and all memberships', () => {
      mgr.join('c1', 'r');
      mgr.join('c2', 'r');
      mgr.deleteRoom('r');
      expect(mgr.hasRoom('r')).toBe(false);
      expect(mgr.getRooms('c1')).not.toContain('r');
    });

    it('returns false for non-existent room', () => {
      expect(mgr.deleteRoom('ghost')).toBe(false);
    });

    it('emits roomDeleted', () => {
      const handler = vi.fn();
      mgr.on('roomDeleted', handler);
      mgr.join('c1', 'r');
      mgr.deleteRoom('r');
      expect(handler).toHaveBeenCalledWith('r');
    });
  });

  // -------------------------------------------------------------------------
  // clear
  // -------------------------------------------------------------------------

  describe('clear', () => {
    it('removes everything', () => {
      mgr.join('c1', 'r1');
      mgr.join('c2', 'r2');
      mgr.clear();
      expect(mgr.roomCount).toBe(0);
      expect(mgr.memberCount).toBe(0);
    });
  });
});
