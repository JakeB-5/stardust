/**
 * @stardust/realtime - Scalability Adapter
 *
 * Abstracts inter-server communication for horizontally scaled deployments.
 * The MemoryAdapter is the default (single-server) implementation.
 * The interface is ready to be backed by Redis Pub/Sub or similar.
 */

import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import type { ChannelName, RemoteMessage } from './types.js';

// ---------------------------------------------------------------------------
// Adapter interface
// ---------------------------------------------------------------------------

export interface Adapter {
  /**
   * Unique identifier for this server instance.
   */
  readonly serverId: string;

  /**
   * Publish a message to a channel on all OTHER server instances.
   * (The local server handles its own subscribers directly.)
   */
  publishToOthers(channel: ChannelName, data: unknown): Promise<void>;

  /**
   * Subscribe to remote messages arriving from other servers.
   * The handler is called whenever another server publishes to a channel.
   */
  subscribeToRemote(handler: RemoteMessageHandler): void;

  /**
   * Unsubscribe a previously registered remote handler.
   */
  unsubscribeFromRemote(handler: RemoteMessageHandler): void;

  /**
   * Clean up resources (e.g. close Redis connections).
   */
  close(): Promise<void>;
}

export type RemoteMessageHandler = (message: RemoteMessage) => void;

// ---------------------------------------------------------------------------
// MemoryAdapter
// ---------------------------------------------------------------------------

/**
 * Single-server in-memory adapter.
 *
 * Since there are no other server instances, publishToOthers() is a no-op
 * and subscribeToRemote() never fires (no remote messages can arrive).
 *
 * This is the default adapter — swap it out with a RedisAdapter for
 * multi-server deployments.
 */
export class MemoryAdapter extends EventEmitter implements Adapter {
  readonly serverId: string;
  private readonly _remoteHandlers = new Set<RemoteMessageHandler>();

  constructor(serverId?: string) {
    super();
    this.serverId = serverId ?? randomUUID();
  }

  /**
   * No-op for single-server deployments.
   */
  async publishToOthers(_channel: ChannelName, _data: unknown): Promise<void> {
    // Single server — no other instances to notify
  }

  /**
   * Register a handler for remote messages.
   * In MemoryAdapter this handler is never called, but it is stored so that
   * swapping to a multi-server adapter requires no client-side code changes.
   */
  subscribeToRemote(handler: RemoteMessageHandler): void {
    this._remoteHandlers.add(handler);
  }

  /**
   * Remove a previously registered remote handler.
   */
  unsubscribeFromRemote(handler: RemoteMessageHandler): void {
    this._remoteHandlers.delete(handler);
  }

  /**
   * Simulate receiving a remote message (useful for testing).
   */
  simulateRemoteMessage(message: RemoteMessage): void {
    for (const handler of this._remoteHandlers) {
      handler(message);
    }
  }

  async close(): Promise<void> {
    this._remoteHandlers.clear();
  }
}

// ---------------------------------------------------------------------------
// Adapter factory helper
// ---------------------------------------------------------------------------

/**
 * Create the default (memory) adapter.
 */
export function createMemoryAdapter(serverId?: string): MemoryAdapter {
  return new MemoryAdapter(serverId);
}

// ---------------------------------------------------------------------------
// Stub: RedisAdapter interface hint
// ---------------------------------------------------------------------------

/**
 * Placeholder type describing the extra options a Redis adapter would need.
 * Implement RedisAdapter by implementing the Adapter interface and using
 * ioredis or node-redis underneath.
 */
export interface RedisAdapterOptions {
  host: string;
  port: number;
  password?: string;
  db?: number;
  keyPrefix?: string;
}
