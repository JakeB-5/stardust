/**
 * @stardust/db - Type Definitions
 *
 * Core types and interfaces used throughout the database toolkit.
 */

// ---------------------------------------------------------------------------
// Dialect
// ---------------------------------------------------------------------------

export type DialectType = 'postgres' | 'mysql' | 'sqlite';

// ---------------------------------------------------------------------------
// Connection / Pool Configuration
// ---------------------------------------------------------------------------

export interface ConnectionConfig {
  host?: string;
  port?: number;
  database: string;
  username?: string;
  password?: string;
  ssl?: boolean | SslConfig;
  connectTimeout?: number;
  /** Optional dialect hint when using a generic adapter */
  dialect?: DialectType;
}

export interface SslConfig {
  rejectUnauthorized?: boolean;
  ca?: string;
  cert?: string;
  key?: string;
}

export interface PoolConfig {
  min?: number;
  max?: number;
  idleTimeoutMs?: number;
  acquireTimeoutMs?: number;
  reapIntervalMs?: number;
  pingIntervalMs?: number;
}

export interface DatabaseConfig {
  connection: ConnectionConfig;
  pool?: PoolConfig;
  dialect?: DialectType;
  slowQueryThresholdMs?: number;
  /** Logger name to use (defaults to 'db') */
  loggerName?: string;
}

// ---------------------------------------------------------------------------
// Query Results
// ---------------------------------------------------------------------------

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
  /** Wall-clock time of the query in milliseconds */
  duration: number;
  /** The SQL that was actually executed */
  sql: string;
  /** The bound parameters */
  params: unknown[];
}

export interface ExecuteResult {
  rowCount: number;
  /** Last inserted row id (SQLite / MySQL) */
  lastInsertId?: number | bigint;
  duration: number;
  sql: string;
  params: unknown[];
}

// ---------------------------------------------------------------------------
// Schema / DDL
// ---------------------------------------------------------------------------

export type ColumnType =
  | 'string'
  | 'integer'
  | 'bigint'
  | 'float'
  | 'decimal'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'timestamp'
  | 'json'
  | 'text'
  | 'blob'
  | 'uuid'
  | 'enum';

export interface ColumnDefinition {
  name: string;
  type: ColumnType;
  /** For VARCHAR-like types */
  length?: number;
  /** For DECIMAL */
  precision?: number;
  scale?: number;
  /** Enum values */
  enumValues?: string[];
  primary?: boolean;
  autoIncrement?: boolean;
  unique?: boolean;
  notNull?: boolean;
  defaultValue?: unknown;
  references?: ForeignKeyDefinition;
  index?: boolean;
  comment?: string;
}

export interface ForeignKeyDefinition {
  table: string;
  column: string;
  onDelete?: 'CASCADE' | 'SET NULL' | 'RESTRICT' | 'NO ACTION' | 'SET DEFAULT';
  onUpdate?: 'CASCADE' | 'SET NULL' | 'RESTRICT' | 'NO ACTION' | 'SET DEFAULT';
}

export interface IndexDefinition {
  name: string;
  table: string;
  columns: string[];
  unique?: boolean;
}

export interface TableDefinition {
  name: string;
  columns: ColumnDefinition[];
  indexes?: IndexDefinition[];
  comment?: string;
}

// ---------------------------------------------------------------------------
// Migrations
// ---------------------------------------------------------------------------

export type MigrationStatusType = 'pending' | 'applied' | 'failed';

export interface MigrationRecord {
  id: number;
  name: string;
  batch: number;
  appliedAt: Date;
}

export interface MigrationStatus {
  name: string;
  status: MigrationStatusType;
  batch?: number;
  appliedAt?: Date;
}

// ---------------------------------------------------------------------------
// Adapters (internal contract)
// ---------------------------------------------------------------------------

export interface DatabaseAdapter {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  ping(): Promise<boolean>;
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
  execute(sql: string, params?: unknown[]): Promise<ExecuteResult>;
  beginTransaction(): Promise<void>;
  commitTransaction(): Promise<void>;
  rollbackTransaction(): Promise<void>;
  readonly dialect: DialectType;
}

// ---------------------------------------------------------------------------
// Query Builder internal types
// ---------------------------------------------------------------------------

export type OrderDirection = 'ASC' | 'DESC';
export type JoinType = 'INNER' | 'LEFT' | 'RIGHT' | 'FULL';

export interface JoinClause {
  type: JoinType;
  table: string;
  on: string;
}

export interface OrderClause {
  column: string;
  direction: OrderDirection;
}

export interface WhereClause {
  /** 'AND' or 'OR' connector before this clause */
  connector: 'AND' | 'OR';
  sql: string;
  params: unknown[];
}

export interface CompiledQuery {
  sql: string;
  params: unknown[];
}

// ---------------------------------------------------------------------------
// ORM / Model
// ---------------------------------------------------------------------------

export type ModelAttributes = Record<string, unknown>;

export interface ModelHooks<T> {
  beforeCreate?: (data: Partial<T>) => Promise<Partial<T>> | Partial<T>;
  afterCreate?: (instance: T) => Promise<void> | void;
  beforeUpdate?: (data: Partial<T>) => Promise<Partial<T>> | Partial<T>;
  afterUpdate?: (instance: T) => Promise<void> | void;
  beforeDelete?: (instance: T) => Promise<void> | void;
  afterDelete?: (instance: T) => Promise<void> | void;
}

export interface RelationDefinition {
  type: 'hasOne' | 'hasMany' | 'belongsTo' | 'belongsToMany';
  model: string;
  foreignKey: string;
  localKey?: string;
  through?: string;
  throughForeignKey?: string;
  throughLocalKey?: string;
}

// ---------------------------------------------------------------------------
// Pool Statistics
// ---------------------------------------------------------------------------

export interface PoolStats {
  total: number;
  active: number;
  idle: number;
  waiting: number;
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

export interface QueryEvent {
  sql: string;
  params: unknown[];
  duration: number;
  slow: boolean;
}

export interface ErrorEvent {
  error: Error;
  sql?: string;
  params?: unknown[];
}
