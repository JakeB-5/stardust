/**
 * @stardust/db - DatabaseClient
 *
 * The main entry point for the @stardust/db package.
 * Wraps a DatabaseAdapter with:
 * - Query and execute methods
 * - Transaction support
 * - Event emission (query, error, slow-query)
 * - Connection lifecycle (connect, disconnect, ping)
 * - Query builder factory
 * - Schema builder factory
 */

import type {
  DatabaseAdapter,
  DatabaseConfig,
  ErrorEvent,
  ExecuteResult,
  QueryEvent,
  QueryResult,
} from './types.js';
import { QueryBuilder } from './query-builder.js';
import { SchemaBuilder } from './schema-builder.js';
import { MemoryAdapter } from './memory-adapter.js';

// ---------------------------------------------------------------------------
// Event system (minimal EventEmitter-like)
// ---------------------------------------------------------------------------

type EventListener<T> = (event: T) => void | Promise<void>;

class EventEmitter<Events extends Record<string, unknown>> {
  private listeners = new Map<keyof Events, Set<EventListener<unknown>>>();

  on<K extends keyof Events>(event: K, listener: EventListener<Events[K]>): this {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(listener as EventListener<unknown>);
    return this;
  }

  off<K extends keyof Events>(event: K, listener: EventListener<Events[K]>): this {
    this.listeners.get(event)?.delete(listener as EventListener<unknown>);
    return this;
  }

  once<K extends keyof Events>(event: K, listener: EventListener<Events[K]>): this {
    const wrapped: EventListener<unknown> = (e) => {
      void listener(e as Events[K]);
      this.off(event, wrapped as EventListener<Events[K]>);
    };
    this.on(event, wrapped as EventListener<Events[K]>);
    return this;
  }

  emit<K extends keyof Events>(event: K, data: Events[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const listener of set) {
      void (listener as EventListener<Events[K]>)(data);
    }
  }

  removeAllListeners(event?: keyof Events): this {
    if (event) {
      this.listeners.delete(event);
    } else {
      this.listeners.clear();
    }
    return this;
  }
}

// ---------------------------------------------------------------------------
// Client event map
// ---------------------------------------------------------------------------

interface DatabaseClientEvents {
  query: QueryEvent;
  'slow-query': QueryEvent;
  error: ErrorEvent;
  connect: { timestamp: Date };
  disconnect: { timestamp: Date };
}

// ---------------------------------------------------------------------------
// DatabaseClient
// ---------------------------------------------------------------------------

export class DatabaseClient extends EventEmitter<DatabaseClientEvents> {
  private readonly adapter: DatabaseAdapter;
  private readonly slowQueryThresholdMs: number;
  private _connected = false;

  constructor(adapterOrConfig: DatabaseAdapter | DatabaseConfig) {
    super();

    if (isAdapter(adapterOrConfig)) {
      this.adapter = adapterOrConfig;
      this.slowQueryThresholdMs = 1000;
    } else {
      const config = adapterOrConfig;
      this.slowQueryThresholdMs = config.slowQueryThresholdMs ?? 1000;
      // Default to MemoryAdapter when no real driver available
      this.adapter = new MemoryAdapter();
    }
  }

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  async connect(): Promise<void> {
    await this.adapter.connect();
    this._connected = true;
    this.emit('connect', { timestamp: new Date() });
  }

  async disconnect(): Promise<void> {
    await this.adapter.disconnect();
    this._connected = false;
    this.emit('disconnect', { timestamp: new Date() });
  }

  async ping(): Promise<boolean> {
    return this.adapter.ping();
  }

  get connected(): boolean {
    return this._connected;
  }

  // ---------------------------------------------------------------------------
  // Query
  // ---------------------------------------------------------------------------

  async query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<QueryResult<T>> {
    const start = Date.now();
    try {
      const result = await this.adapter.query<T>(sql, params ?? []);
      const duration = Date.now() - start;
      const event: QueryEvent = { sql, params: params ?? [], duration, slow: duration >= this.slowQueryThresholdMs };

      this.emit('query', event);
      if (event.slow) this.emit('slow-query', event);

      return result;
    } catch (err) {
      this.emit('error', { error: err as Error, sql, params: params ?? [] });
      throw err;
    }
  }

  // ---------------------------------------------------------------------------
  // Execute
  // ---------------------------------------------------------------------------

  async execute(sql: string, params?: unknown[]): Promise<ExecuteResult> {
    const start = Date.now();
    try {
      const result = await this.adapter.execute(sql, params ?? []);
      const duration = Date.now() - start;
      const event: QueryEvent = { sql, params: params ?? [], duration, slow: duration >= this.slowQueryThresholdMs };

      this.emit('query', event);
      if (event.slow) this.emit('slow-query', event);

      return result;
    } catch (err) {
      this.emit('error', { error: err as Error, sql, params: params ?? [] });
      throw err;
    }
  }

  // ---------------------------------------------------------------------------
  // Transaction
  // ---------------------------------------------------------------------------

  async transaction<T>(fn: (client: TransactionClient) => Promise<T>): Promise<T> {
    await this.adapter.beginTransaction();
    const txClient = new TransactionClient(this.adapter, this.slowQueryThresholdMs, this);

    try {
      const result = await fn(txClient);
      await this.adapter.commitTransaction();
      return result;
    } catch (err) {
      await this.adapter.rollbackTransaction();
      throw err;
    }
  }

  // ---------------------------------------------------------------------------
  // Query builder factory
  // ---------------------------------------------------------------------------

  qb(): QueryBuilder {
    return new QueryBuilder(this.adapter);
  }

  from(table: string): QueryBuilder {
    return new QueryBuilder(this.adapter).select().from(table);
  }

  // ---------------------------------------------------------------------------
  // Schema builder factory
  // ---------------------------------------------------------------------------

  schema(): SchemaBuilder {
    return new SchemaBuilder(this.adapter);
  }

  // ---------------------------------------------------------------------------
  // Adapter access
  // ---------------------------------------------------------------------------

  getAdapter(): DatabaseAdapter {
    return this.adapter;
  }

  get dialect() {
    return this.adapter.dialect;
  }
}

// ---------------------------------------------------------------------------
// TransactionClient
// ---------------------------------------------------------------------------

export class TransactionClient {
  private readonly adapter: DatabaseAdapter;
  private readonly slowQueryThresholdMs: number;
  private readonly parent: DatabaseClient;

  constructor(adapter: DatabaseAdapter, slowQueryThresholdMs: number, parent: DatabaseClient) {
    this.adapter = adapter;
    this.slowQueryThresholdMs = slowQueryThresholdMs;
    this.parent = parent;
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<QueryResult<T>> {
    const start = Date.now();
    try {
      const result = await this.adapter.query<T>(sql, params ?? []);
      const duration = Date.now() - start;
      const event: QueryEvent = {
        sql,
        params: params ?? [],
        duration,
        slow: duration >= this.slowQueryThresholdMs,
      };
      this.parent.emit('query', event);
      if (event.slow) this.parent.emit('slow-query', event);
      return result;
    } catch (err) {
      this.parent.emit('error', { error: err as Error, sql, params: params ?? [] });
      throw err;
    }
  }

  async execute(sql: string, params?: unknown[]): Promise<ExecuteResult> {
    const start = Date.now();
    try {
      const result = await this.adapter.execute(sql, params ?? []);
      const duration = Date.now() - start;
      const event: QueryEvent = {
        sql,
        params: params ?? [],
        duration,
        slow: duration >= this.slowQueryThresholdMs,
      };
      this.parent.emit('query', event);
      if (event.slow) this.parent.emit('slow-query', event);
      return result;
    } catch (err) {
      this.parent.emit('error', { error: err as Error, sql, params: params ?? [] });
      throw err;
    }
  }

  qb(): QueryBuilder {
    return new QueryBuilder(this.adapter);
  }

  from(table: string): QueryBuilder {
    return new QueryBuilder(this.adapter).select().from(table);
  }
}

// ---------------------------------------------------------------------------
// Type guard
// ---------------------------------------------------------------------------

function isAdapter(val: DatabaseAdapter | DatabaseConfig): val is DatabaseAdapter {
  return (
    typeof (val as DatabaseAdapter).connect === 'function' &&
    typeof (val as DatabaseAdapter).query === 'function'
  );
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export function createClient(adapterOrConfig: DatabaseAdapter | DatabaseConfig): DatabaseClient {
  return new DatabaseClient(adapterOrConfig);
}
