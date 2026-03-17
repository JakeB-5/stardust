/**
 * @stardust/realtime - ChannelManager
 *
 * Pub/sub channel system with:
 *  - Exact and pattern-based (glob) subscriptions
 *  - Per-channel authorization hooks
 *  - Publish that fans out to all matching subscribers
 */

import { EventEmitter } from 'node:events';
import type { Connection } from './connection.js';
import type {
  ConnectionId,
  ChannelName,
  ChannelAuthHandler,
  ChannelAuthContext,
  ConnectionMetadata,
} from './types.js';

// ---------------------------------------------------------------------------
// Internal types
// ---------------------------------------------------------------------------

interface SubscriptionEntry {
  connectionId: ConnectionId;
  channel: ChannelName;
  /** Compiled regex if this is a pattern subscription */
  pattern: RegExp | null;
  subscribedAt: Date;
}

// ---------------------------------------------------------------------------
// Pattern helpers
// ---------------------------------------------------------------------------

/**
 * Convert a glob-style pattern to a RegExp.
 *
 * Supported wildcards:
 *  `*`  — matches any sequence of characters except '.'
 *  `**` — matches any sequence of characters including '.'
 *
 * Examples:
 *  `chat.*`   → matches `chat.room1`, `chat.lobby`
 *  `chat.**`  → matches `chat.room.sub`
 */
export function patternToRegex(pattern: ChannelName): RegExp {
  // Escape all regex metacharacters except our wildcards
  const escaped = pattern.replace(/[-[\]{}()+?.,\\^$|#\s]/g, '\\$&');

  // Replace ** first (order matters), then *
  const regexStr = escaped
    .replace(/\*\*/g, '__DOUBLE_STAR__')
    .replace(/\*/g, '[^.]+')
    .replace(/__DOUBLE_STAR__/g, '.+');

  return new RegExp(`^${regexStr}$`);
}

/**
 * Returns true if the channel name contains glob wildcards.
 */
export function isPattern(channel: ChannelName): boolean {
  return channel.includes('*');
}

// ---------------------------------------------------------------------------
// ChannelManager
// ---------------------------------------------------------------------------

export class ChannelManager extends EventEmitter {
  /** Flat list of all subscription entries */
  private readonly _subscriptions: SubscriptionEntry[] = [];

  /** connectionId → set of channel names (exact subscriptions only) */
  private readonly _connectionChannels = new Map<ConnectionId, Set<ChannelName>>();

  /** channel → authorization handler */
  private readonly _authHandlers = new Map<ChannelName, ChannelAuthHandler>();

  /** Global authorization handler (fallback) */
  private _defaultAuthHandler: ChannelAuthHandler | null = null;

  /** Connection lookup injected from WebSocketServer */
  private _connectionLookup: ((id: ConnectionId) => Connection | undefined) | null = null;

  // -------------------------------------------------------------------------
  // Dependency injection
  // -------------------------------------------------------------------------

  setConnectionLookup(fn: (id: ConnectionId) => Connection | undefined): void {
    this._connectionLookup = fn;
  }

  // -------------------------------------------------------------------------
  // Authorization
  // -------------------------------------------------------------------------

  /**
   * Register an authorization handler for a specific channel name or pattern.
   * The handler is called before subscribe() completes.
   */
  authorize(channel: ChannelName, handler: ChannelAuthHandler): this {
    this._authHandlers.set(channel, handler);
    return this;
  }

  /**
   * Set a default (fallback) authorization handler for all channels.
   */
  setDefaultAuthHandler(handler: ChannelAuthHandler): this {
    this._defaultAuthHandler = handler;
    return this;
  }

  private async _checkAuth(
    connectionId: ConnectionId,
    channel: ChannelName,
    metadata: ConnectionMetadata,
  ): Promise<boolean> {
    const ctx: ChannelAuthContext = { connectionId, channel, metadata };

    // Exact match handler
    const exactHandler = this._authHandlers.get(channel);
    if (exactHandler) {
      return exactHandler(ctx);
    }

    // Pattern match handler
    for (const [pattern, handler] of this._authHandlers) {
      if (isPattern(pattern)) {
        const regex = patternToRegex(pattern);
        if (regex.test(channel)) {
          return handler(ctx);
        }
      }
    }

    // Fallback
    if (this._defaultAuthHandler) {
      return this._defaultAuthHandler(ctx);
    }

    // No handler — allow by default
    return true;
  }

  // -------------------------------------------------------------------------
  // Subscribe / Unsubscribe
  // -------------------------------------------------------------------------

  /**
   * Subscribe a connection to a channel (exact name or glob pattern).
   *
   * @returns 'ok' | 'already_subscribed' | 'unauthorized'
   */
  async subscribe(
    connectionId: ConnectionId,
    channel: ChannelName,
    metadata: ConnectionMetadata = {},
  ): Promise<'ok' | 'already_subscribed' | 'unauthorized'> {
    // Authorization check
    const allowed = await this._checkAuth(connectionId, channel, metadata);
    if (!allowed) return 'unauthorized';

    // Idempotency check
    const existing = this._subscriptions.find(
      (s) => s.connectionId === connectionId && s.channel === channel,
    );
    if (existing) return 'already_subscribed';

    const entry: SubscriptionEntry = {
      connectionId,
      channel,
      pattern: isPattern(channel) ? patternToRegex(channel) : null,
      subscribedAt: new Date(),
    };

    this._subscriptions.push(entry);

    // Track exact subscriptions for fast lookup
    if (!isPattern(channel)) {
      if (!this._connectionChannels.has(connectionId)) {
        this._connectionChannels.set(connectionId, new Set());
      }
      this._connectionChannels.get(connectionId)!.add(channel);
    }

    this.emit('subscribe', connectionId, channel);
    return 'ok';
  }

  /**
   * Unsubscribe a connection from a channel.
   */
  unsubscribe(connectionId: ConnectionId, channel: ChannelName): boolean {
    const idx = this._subscriptions.findIndex(
      (s) => s.connectionId === connectionId && s.channel === channel,
    );

    if (idx === -1) return false;

    this._subscriptions.splice(idx, 1);

    if (!isPattern(channel)) {
      this._connectionChannels.get(connectionId)?.delete(channel);
    }

    this.emit('unsubscribe', connectionId, channel);
    return true;
  }

  /**
   * Unsubscribe a connection from all channels.
   * Called on disconnect.
   */
  unsubscribeAll(connectionId: ConnectionId): ChannelName[] {
    const removed: ChannelName[] = [];
    let i = this._subscriptions.length - 1;

    while (i >= 0) {
      const sub = this._subscriptions[i]!;
      if (sub.connectionId === connectionId) {
        removed.push(sub.channel);
        this._subscriptions.splice(i, 1);
        this.emit('unsubscribe', connectionId, sub.channel);
      }
      i--;
    }

    this._connectionChannels.delete(connectionId);
    return removed;
  }

  // -------------------------------------------------------------------------
  // Publish
  // -------------------------------------------------------------------------

  /**
   * Publish data to a channel.
   * All connections with an exact or pattern subscription matching the channel
   * will receive the message.
   *
   * @returns Number of connections the message was delivered to.
   */
  publish(channel: ChannelName, data: string | Buffer): number {
    let delivered = 0;
    const seen = new Set<ConnectionId>();

    for (const sub of this._subscriptions) {
      if (seen.has(sub.connectionId)) continue;

      const matches = sub.pattern
        ? sub.pattern.test(channel)           // pattern subscription
        : sub.channel === channel;             // exact subscription

      if (!matches) continue;

      const conn = this._connectionLookup?.(sub.connectionId);
      if (conn?.isOpen) {
        conn.send(data);
        delivered++;
        seen.add(sub.connectionId);
      }
    }

    this.emit('publish', channel, data, delivered);
    return delivered;
  }

  // -------------------------------------------------------------------------
  // Queries
  // -------------------------------------------------------------------------

  /**
   * List all channel names a connection is subscribed to.
   */
  getSubscriptions(connectionId: ConnectionId): ChannelName[] {
    return this._subscriptions
      .filter((s) => s.connectionId === connectionId)
      .map((s) => s.channel);
  }

  /**
   * List all connection IDs subscribed to a channel (exact match only).
   */
  getSubscribers(channel: ChannelName): ConnectionId[] {
    const result: ConnectionId[] = [];
    const seen = new Set<ConnectionId>();

    for (const sub of this._subscriptions) {
      if (seen.has(sub.connectionId)) continue;

      const matches = sub.pattern
        ? sub.pattern.test(channel)
        : sub.channel === channel;

      if (matches) {
        result.push(sub.connectionId);
        seen.add(sub.connectionId);
      }
    }

    return result;
  }

  /**
   * Check if a connection is subscribed to a channel.
   */
  isSubscribed(connectionId: ConnectionId, channel: ChannelName): boolean {
    return this._subscriptions.some(
      (s) => s.connectionId === connectionId && s.channel === channel,
    );
  }

  /**
   * Total number of subscriptions across all connections.
   */
  get subscriptionCount(): number {
    return this._subscriptions.length;
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  clear(): void {
    this._subscriptions.length = 0;
    this._connectionChannels.clear();
  }
}
