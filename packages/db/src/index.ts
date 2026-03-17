/**
 * @stardust/db - Public API
 *
 * Database toolkit with query builder, migrations, connection pooling,
 * schema builder, ORM, seeding, and an in-memory adapter for testing.
 */

// Types
export * from './types.js';

// Dialect
export { PostgresDialect, MySQLDialect, SQLiteDialect, createDialect } from './dialect.js';
export type { Dialect } from './dialect.js';

// Query Builder
export { QueryBuilder, RawExpression, raw, createQueryBuilder } from './query-builder.js';

// Schema Builder
export { SchemaBuilder, ColumnBuilder, TableBlueprint, AlterBlueprint } from './schema-builder.js';
export type { AlterOperation } from './schema-builder.js';

// Migration
export { MigrationRunner, MigrationError, createMigration } from './migration.js';
export type { Migration, MigrationEntry } from './migration.js';

// Connection Pool
export { ConnectionPool } from './connection-pool.js';

// Model / ORM
export { Model } from './model.js';
export type { ModelStatic, FindOptions } from './model.js';

// Seeder
export { SeederRunner, Factory, createSeeder, createFactory } from './seeder.js';
export type { Seeder } from './seeder.js';

// Memory Adapter
export { MemoryAdapter } from './memory-adapter.js';

// Client
export { DatabaseClient, TransactionClient, createClient } from './client.js';
