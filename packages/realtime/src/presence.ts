/**
 * @stardust/realtime - PresenceTracker
 *
 * Tracks which connections are "present" in which rooms, along with
 * arbitrary user-defined state (e.g. { status: 'online', cursor: { x, y } }).
 *
 * Emits join/leave/update events and cleans up automatically on disconnect.
 */

import { EventEmitter } from 'node:events';
import type {
  ConnectionId,
  RoomName,
  PresenceState,
  PresenceInfo,
  PresenceJoinHandler,
  PresenceLeaveHandler,
  PresenceUpdateHandler,
} from './types.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Deep-clone a plain PresenceState via JSON round-trip. */
function deepClone(state: PresenceState): PresenceState {
  return JSON.parse(JSON.stringify(state)) as PresenceState;
}

// ---------------------------------------------------------------------------
// Internal entry
// ---------------------------------------------------------------------------

interface PresenceEntry {
  connectionId: ConnectionId;
  room: RoomName;
  state: PresenceState;
  joinedAt: Date;
  updatedAt: Date;
}

// ---------------------------------------------------------------------------
// PresenceTracker
// ---------------------------------------------------------------------------

export class PresenceTracker extends EventEmitter {
  /**
   * `${connectionId}:${roomName}` → PresenceEntry
   * A single connection can be present in multiple rooms with different states.
   */
  private readonly _entries = new Map<string, PresenceEntry>();

  /** connectionId → set of room names where this connection is present */
  private readonly _connectionRooms = new Map<ConnectionId, Set<RoomName>>();

  // -------------------------------------------------------------------------
  // Track / Untrack
  // -------------------------------------------------------------------------

  /**
   * Begin tracking a connection's presence in a room with an initial state.
   * If already tracked in that room, the state is updated instead.
   */
  track(connectionId: ConnectionId, room: RoomName, state: PresenceState = {}): void {
    const key = this._key(connectionId, room);

    if (this._entries.has(key)) {
      // Already tracked — treat as an update
      this.update(connectionId, room, state);
      return;
    }

    const entry: PresenceEntry = {
      connectionId,
      room,
      state: deepClone(state),
      joinedAt: new Date(),
      updatedAt: new Date(),
    };

    this._entries.set(key, entry);

    if (!this._connectionRooms.has(connectionId)) {
      this._connectionRooms.set(connectionId, new Set());
    }
    this._connectionRooms.get(connectionId)!.add(room);

    const info = this._toInfo(entry);
    this.emit('join', info);
  }

  /**
   * Remove presence tracking for a connection in a specific room.
   */
  untrack(connectionId: ConnectionId, room: RoomName): boolean {
    const key = this._key(connectionId, room);
    const entry = this._entries.get(key);
    if (!entry) return false;

    this._entries.delete(key);

    const rooms = this._connectionRooms.get(connectionId);
    if (rooms) {
      rooms.delete(room);
      if (rooms.size === 0) {
        this._connectionRooms.delete(connectionId);
      }
    }

    const info = this._toInfo(entry);
    this.emit('leave', info);
    return true;
  }

  /**
   * Remove a connection from all rooms it is tracked in.
   * Typically called when a connection disconnects.
   */
  untrackAll(connectionId: ConnectionId): PresenceInfo[] {
    const rooms = this._connectionRooms.get(connectionId);
    if (!rooms || rooms.size === 0) {
      this._connectionRooms.delete(connectionId);
      return [];
    }

    const left: PresenceInfo[] = [];
    for (const room of [...rooms]) {
      const key = this._key(connectionId, room);
      const entry = this._entries.get(key);
      if (entry) {
        this._entries.delete(key);
        const info = this._toInfo(entry);
        left.push(info);
        this.emit('leave', info);
      }
    }

    this._connectionRooms.delete(connectionId);
    return left;
  }

  // -------------------------------------------------------------------------
  // Update
  // -------------------------------------------------------------------------

  /**
   * Update the presence state for a connection in a room.
   * The new state is merged (shallow) over the existing state.
   */
  update(connectionId: ConnectionId, room: RoomName, state: PresenceState): boolean {
    const key = this._key(connectionId, room);
    const entry = this._entries.get(key);
    if (!entry) return false;

    const prevState = deepClone(entry.state);
    entry.state = deepClone({ ...entry.state, ...state });
    entry.updatedAt = new Date();

    const info = this._toInfo(entry);
    this.emit('update', info, prevState);
    return true;
  }

  /**
   * Replace (not merge) the presence state for a connection in a room.
   */
  replace(connectionId: ConnectionId, room: RoomName, state: PresenceState): boolean {
    const key = this._key(connectionId, room);
    const entry = this._entries.get(key);
    if (!entry) return false;

    const prevState = deepClone(entry.state);
    entry.state = deepClone(state);
    entry.updatedAt = new Date();

    const info = this._toInfo(entry);
    this.emit('update', info, prevState);
    return true;
  }

  // -------------------------------------------------------------------------
  // Queries
  // -------------------------------------------------------------------------

  /**
   * Get the presence info for a specific connection in a specific room.
   */
  get(connectionId: ConnectionId, room: RoomName): PresenceInfo | undefined {
    const entry = this._entries.get(this._key(connectionId, room));
    return entry ? this._toInfo(entry) : undefined;
  }

  /**
   * Get all presence entries for a room.
   */
  getPresence(room: RoomName): PresenceInfo[] {
    const result: PresenceInfo[] = [];
    for (const entry of this._entries.values()) {
      if (entry.room === room) {
        result.push(this._toInfo(entry));
      }
    }
    return result;
  }

  /**
   * Get all rooms a connection is present in.
   */
  getRooms(connectionId: ConnectionId): RoomName[] {
    const rooms = this._connectionRooms.get(connectionId);
    return rooms ? [...rooms] : [];
  }

  /**
   * Check whether a connection is currently tracked in a room.
   */
  isPresent(connectionId: ConnectionId, room: RoomName): boolean {
    return this._entries.has(this._key(connectionId, room));
  }

  /**
   * Total number of presence entries (connection×room pairs).
   */
  get size(): number {
    return this._entries.size;
  }

  // -------------------------------------------------------------------------
  // Event handler registration helpers
  // -------------------------------------------------------------------------

  /**
   * Register a handler called when a connection joins a room.
   */
  onJoin(handler: PresenceJoinHandler): this {
    this.on('join', handler);
    return this;
  }

  /**
   * Register a handler called when a connection leaves a room.
   */
  onLeave(handler: PresenceLeaveHandler): this {
    this.on('leave', handler);
    return this;
  }

  /**
   * Register a handler called when presence state is updated.
   */
  onUpdate(handler: PresenceUpdateHandler): this {
    this.on('update', handler);
    return this;
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  /**
   * Clear all tracked presence data.
   */
  clear(): void {
    this._entries.clear();
    this._connectionRooms.clear();
  }

  // -------------------------------------------------------------------------
  // Internal helpers
  // -------------------------------------------------------------------------

  private _key(connectionId: ConnectionId, room: RoomName): string {
    return `${connectionId}:${room}`;
  }

  private _toInfo(entry: PresenceEntry): PresenceInfo {
    return {
      connectionId: entry.connectionId,
      state: deepClone(entry.state),
      room: entry.room,
      joinedAt: entry.joinedAt,
      updatedAt: entry.updatedAt,
    };
  }
}
