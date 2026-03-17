/**
 * @stardust/realtime - RoomManager
 *
 * Manages room membership: join, leave, broadcast to rooms,
 * room lifecycle (auto-create/delete), and per-connection room listing.
 */

import { EventEmitter } from 'node:events';
import type { Connection } from './connection.js';
import type { ConnectionId, RoomName, RoomInfo } from './types.js';

// ---------------------------------------------------------------------------
// Internal state
// ---------------------------------------------------------------------------

interface RoomEntry {
  name: RoomName;
  members: Set<ConnectionId>;
  createdAt: Date;
}

// ---------------------------------------------------------------------------
// RoomManager
// ---------------------------------------------------------------------------

export class RoomManager extends EventEmitter {
  /** room name → RoomEntry */
  private readonly _rooms = new Map<RoomName, RoomEntry>();

  /** connection id → set of room names */
  private readonly _memberRooms = new Map<ConnectionId, Set<RoomName>>();

  /** Connection lookup — injected so RoomManager can send frames */
  private _connectionLookup: ((id: ConnectionId) => Connection | undefined) | null = null;

  // -------------------------------------------------------------------------
  // Dependency injection
  // -------------------------------------------------------------------------

  /**
   * Provide a function that resolves a Connection by ID.
   * Must be called before broadcast() is used.
   */
  setConnectionLookup(fn: (id: ConnectionId) => Connection | undefined): void {
    this._connectionLookup = fn;
  }

  // -------------------------------------------------------------------------
  // Join / Leave
  // -------------------------------------------------------------------------

  /**
   * Add a connection to a room, creating the room if it does not exist.
   */
  join(connectionId: ConnectionId, roomName: RoomName): void {
    // Ensure room exists
    if (!this._rooms.has(roomName)) {
      this._rooms.set(roomName, {
        name: roomName,
        members: new Set(),
        createdAt: new Date(),
      });
      this.emit('roomCreated', roomName);
    }

    const room = this._rooms.get(roomName)!;

    // Already a member
    if (room.members.has(connectionId)) return;

    room.members.add(connectionId);

    // Track reverse mapping
    if (!this._memberRooms.has(connectionId)) {
      this._memberRooms.set(connectionId, new Set());
    }
    this._memberRooms.get(connectionId)!.add(roomName);

    this.emit('join', connectionId, roomName);
  }

  /**
   * Remove a connection from a room.
   * Deletes the room automatically when it becomes empty.
   */
  leave(connectionId: ConnectionId, roomName: RoomName): boolean {
    const room = this._rooms.get(roomName);
    if (!room) return false;

    if (!room.members.has(connectionId)) return false;

    room.members.delete(connectionId);

    // Update reverse mapping
    const memberRooms = this._memberRooms.get(connectionId);
    if (memberRooms) {
      memberRooms.delete(roomName);
      if (memberRooms.size === 0) {
        this._memberRooms.delete(connectionId);
      }
    }

    this.emit('leave', connectionId, roomName);

    // Auto-delete empty rooms
    if (room.members.size === 0) {
      this._rooms.delete(roomName);
      this.emit('roomDeleted', roomName);
    }

    return true;
  }

  /**
   * Remove a connection from every room it has joined.
   * Called automatically on disconnect.
   */
  leaveAll(connectionId: ConnectionId): RoomName[] {
    const rooms = this._memberRooms.get(connectionId);
    if (!rooms || rooms.size === 0) {
      this._memberRooms.delete(connectionId);
      return [];
    }

    const left: RoomName[] = [];
    // Copy to array since leave() mutates the set
    for (const roomName of [...rooms]) {
      this.leave(connectionId, roomName);
      left.push(roomName);
    }

    return left;
  }

  // -------------------------------------------------------------------------
  // Broadcast
  // -------------------------------------------------------------------------

  /**
   * Send data to all members of a room, optionally excluding some connections.
   *
   * @param roomName  Target room.
   * @param data      Text or binary payload.
   * @param exclude   Connection IDs to skip (e.g. the sender).
   * @returns Number of connections the message was sent to.
   */
  broadcast(
    roomName: RoomName,
    data: string | Buffer,
    exclude?: ConnectionId[],
  ): number {
    const room = this._rooms.get(roomName);
    if (!room) return 0;

    const excludeSet = exclude ? new Set(exclude) : null;
    let sent = 0;

    for (const memberId of room.members) {
      if (excludeSet?.has(memberId)) continue;

      const conn = this._connectionLookup?.(memberId);
      if (conn?.isOpen) {
        conn.send(data);
        sent++;
      }
    }

    return sent;
  }

  // -------------------------------------------------------------------------
  // Queries
  // -------------------------------------------------------------------------

  /**
   * List all connection IDs that are members of a room.
   */
  getRoomMembers(roomName: RoomName): ConnectionId[] {
    const room = this._rooms.get(roomName);
    if (!room) return [];
    return [...room.members];
  }

  /**
   * List all room names a connection has joined.
   */
  getRooms(connectionId: ConnectionId): RoomName[] {
    const rooms = this._memberRooms.get(connectionId);
    if (!rooms) return [];
    return [...rooms];
  }

  /**
   * Check whether a connection is a member of a specific room.
   */
  isMember(connectionId: ConnectionId, roomName: RoomName): boolean {
    return this._rooms.get(roomName)?.members.has(connectionId) ?? false;
  }

  /**
   * Check whether a room exists.
   */
  hasRoom(roomName: RoomName): boolean {
    return this._rooms.has(roomName);
  }

  /**
   * Get info about a room (or undefined if it doesn't exist).
   */
  getRoomInfo(roomName: RoomName): RoomInfo | undefined {
    const room = this._rooms.get(roomName);
    if (!room) return undefined;
    return {
      name: room.name,
      memberCount: room.members.size,
      createdAt: room.createdAt,
    };
  }

  /**
   * List all existing rooms.
   */
  listRooms(): RoomInfo[] {
    return [...this._rooms.values()].map((r) => ({
      name: r.name,
      memberCount: r.members.size,
      createdAt: r.createdAt,
    }));
  }

  /**
   * Total number of rooms currently tracked.
   */
  get roomCount(): number {
    return this._rooms.size;
  }

  /**
   * Total number of unique connections tracked across all rooms.
   */
  get memberCount(): number {
    return this._memberRooms.size;
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  /**
   * Forcibly delete a room and notify all members.
   * Does NOT send any WebSocket frames; callers must handle cleanup.
   */
  deleteRoom(roomName: RoomName): boolean {
    const room = this._rooms.get(roomName);
    if (!room) return false;

    for (const memberId of [...room.members]) {
      const memberRooms = this._memberRooms.get(memberId);
      if (memberRooms) {
        memberRooms.delete(roomName);
        if (memberRooms.size === 0) {
          this._memberRooms.delete(memberId);
        }
      }
      this.emit('leave', memberId, roomName);
    }

    this._rooms.delete(roomName);
    this.emit('roomDeleted', roomName);
    return true;
  }

  /**
   * Remove all rooms and memberships.
   */
  clear(): void {
    this._rooms.clear();
    this._memberRooms.clear();
  }
}
