/**
 * @stardust/db - Migration Framework
 *
 * Provides a structured migration runner supporting:
 * - Forward (up) and rollback (down) migrations
 * - Batch tracking for grouped rollbacks
 * - Migration locking to prevent concurrent runs
 * - Status reporting
 */

import type { DatabaseAdapter, MigrationRecord, MigrationStatus } from './types.js';
import { SchemaBuilder } from './schema-builder.js';

// ---------------------------------------------------------------------------
// Migration interface
// ---------------------------------------------------------------------------

export interface Migration {
  /** Run the migration forward. */
  up(adapter: DatabaseAdapter, schema: SchemaBuilder): Promise<void>;

  /** Roll back the migration. */
  down(adapter: DatabaseAdapter, schema: SchemaBuilder): Promise<void>;
}

// ---------------------------------------------------------------------------
// Migration entry (registered migration with metadata)
// ---------------------------------------------------------------------------

export interface MigrationEntry {
  name: string;
  migration: Migration;
}

// ---------------------------------------------------------------------------
// Migration table
// ---------------------------------------------------------------------------

const MIGRATION_TABLE = '_stardust_migrations';
const LOCK_TABLE = '_stardust_migration_lock';

// ---------------------------------------------------------------------------
// MigrationRunner
// ---------------------------------------------------------------------------

export class MigrationRunner {
  private readonly adapter: DatabaseAdapter;
  private readonly schema: SchemaBuilder;
  private migrations: MigrationEntry[] = [];

  constructor(adapter: DatabaseAdapter) {
    this.adapter = adapter;
    this.schema = new SchemaBuilder(adapter);
  }

  /** Register migrations (in order). */
  register(entries: MigrationEntry[]): this {
    this.migrations.push(...entries);
    return this;
  }

  /** Add a single migration. */
  add(name: string, migration: Migration): this {
    this.migrations.push({ name, migration });
    return this;
  }

  // ---------------------------------------------------------------------------
  // migrate – run pending migrations
  // ---------------------------------------------------------------------------

  async migrate(): Promise<{ applied: string[]; skipped: string[] }> {
    await this.ensureTablesExist();
    await this.acquireLock();

    try {
      const applied = await this.getAppliedMigrations();
      const appliedNames = new Set(applied.map(m => m.name));

      const pending = this.migrations.filter(m => !appliedNames.has(m.name));
      if (pending.length === 0) {
        return { applied: [], skipped: [] };
      }

      const batch = await this.getNextBatch();
      const appliedNames_: string[] = [];
      const skippedNames: string[] = [];

      for (const entry of pending) {
        try {
          await this.adapter.beginTransaction();
          await entry.migration.up(this.adapter, this.schema);
          await this.recordMigration(entry.name, batch);
          await this.adapter.commitTransaction();
          appliedNames_.push(entry.name);
        } catch (err) {
          await this.adapter.rollbackTransaction();
          skippedNames.push(entry.name);
          throw new MigrationError(
            `Migration '${entry.name}' failed: ${(err as Error).message}`,
            entry.name,
            err as Error,
          );
        }
      }

      return { applied: appliedNames_, skipped: skippedNames };
    } finally {
      await this.releaseLock();
    }
  }

  // ---------------------------------------------------------------------------
  // rollback – rollback last batch
  // ---------------------------------------------------------------------------

  async rollback(): Promise<{ rolledBack: string[] }> {
    await this.ensureTablesExist();
    await this.acquireLock();

    try {
      const lastBatch = await this.getLastBatch();
      if (lastBatch === 0) {
        return { rolledBack: [] };
      }

      const toRollback = await this.getMigrationsInBatch(lastBatch);
      const rolledBack: string[] = [];

      // Roll back in reverse order
      for (const record of toRollback.reverse()) {
        const entry = this.migrations.find(m => m.name === record.name);
        if (!entry) continue;

        try {
          await this.adapter.beginTransaction();
          await entry.migration.down(this.adapter, this.schema);
          await this.deleteMigrationRecord(record.name);
          await this.adapter.commitTransaction();
          rolledBack.push(record.name);
        } catch (err) {
          await this.adapter.rollbackTransaction();
          throw new MigrationError(
            `Rollback of '${record.name}' failed: ${(err as Error).message}`,
            record.name,
            err as Error,
          );
        }
      }

      return { rolledBack };
    } finally {
      await this.releaseLock();
    }
  }

  // ---------------------------------------------------------------------------
  // rollbackAll – rollback all applied migrations
  // ---------------------------------------------------------------------------

  async rollbackAll(): Promise<{ rolledBack: string[] }> {
    await this.ensureTablesExist();
    await this.acquireLock();

    try {
      const applied = await this.getAppliedMigrations();
      const rolledBack: string[] = [];

      // Roll back in reverse order of application
      for (const record of applied.reverse()) {
        const entry = this.migrations.find(m => m.name === record.name);
        if (!entry) continue;

        try {
          await this.adapter.beginTransaction();
          await entry.migration.down(this.adapter, this.schema);
          await this.deleteMigrationRecord(record.name);
          await this.adapter.commitTransaction();
          rolledBack.push(record.name);
        } catch (err) {
          await this.adapter.rollbackTransaction();
          throw new MigrationError(
            `Rollback of '${record.name}' failed: ${(err as Error).message}`,
            record.name,
            err as Error,
          );
        }
      }

      return { rolledBack };
    } finally {
      await this.releaseLock();
    }
  }

  // ---------------------------------------------------------------------------
  // status – list migration status
  // ---------------------------------------------------------------------------

  async status(): Promise<MigrationStatus[]> {
    await this.ensureTablesExist();

    const applied = await this.getAppliedMigrations();
    const appliedMap = new Map(applied.map(m => [m.name, m]));

    return this.migrations.map(entry => {
      const record = appliedMap.get(entry.name);
      if (record) {
        return {
          name: entry.name,
          status: 'applied' as const,
          batch: record.batch,
          appliedAt: record.appliedAt,
        };
      }
      return {
        name: entry.name,
        status: 'pending' as const,
      };
    });
  }

  // ---------------------------------------------------------------------------
  // Private: table setup
  // ---------------------------------------------------------------------------

  private async ensureTablesExist(): Promise<void> {
    // Migration tracking table
    await this.adapter.execute(`
      CREATE TABLE IF NOT EXISTS ${MIGRATION_TABLE} (
        id INTEGER PRIMARY KEY,
        name VARCHAR(255) NOT NULL UNIQUE,
        batch INTEGER NOT NULL,
        applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Lock table
    await this.adapter.execute(`
      CREATE TABLE IF NOT EXISTS ${LOCK_TABLE} (
        id INTEGER PRIMARY KEY,
        locked INTEGER NOT NULL DEFAULT 0,
        locked_at TIMESTAMP
      )
    `);

    // Ensure single lock row exists
    const result = await this.adapter.query<{ id: number }>(
      `SELECT id FROM ${LOCK_TABLE} WHERE id = 1`,
    );
    if (result.rows.length === 0) {
      await this.adapter.execute(
        `INSERT INTO ${LOCK_TABLE} (id, locked) VALUES (1, 0)`,
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Private: locking
  // ---------------------------------------------------------------------------

  private async acquireLock(): Promise<void> {
    const result = await this.adapter.query<{ locked: number }>(
      `SELECT locked FROM ${LOCK_TABLE} WHERE id = 1`,
    );
    if (result.rows.length > 0 && result.rows[0].locked === 1) {
      throw new Error('Migrations are locked by another process');
    }

    await this.adapter.execute(
      `UPDATE ${LOCK_TABLE} SET locked = 1, locked_at = CURRENT_TIMESTAMP WHERE id = 1`,
    );
  }

  private async releaseLock(): Promise<void> {
    await this.adapter.execute(
      `UPDATE ${LOCK_TABLE} SET locked = 0, locked_at = NULL WHERE id = 1`,
    );
  }

  // ---------------------------------------------------------------------------
  // Private: tracking
  // ---------------------------------------------------------------------------

  private async getAppliedMigrations(): Promise<MigrationRecord[]> {
    const result = await this.adapter.query<{
      id: number;
      name: string;
      batch: number;
      applied_at: string;
    }>(`SELECT id, name, batch, applied_at FROM ${MIGRATION_TABLE} ORDER BY id ASC`);

    return result.rows.map(row => ({
      id: row.id,
      name: row.name,
      batch: row.batch,
      appliedAt: new Date(row.applied_at),
    }));
  }

  private async getNextBatch(): Promise<number> {
    const result = await this.adapter.query<{ max_batch: number | null }>(
      `SELECT MAX(batch) AS max_batch FROM ${MIGRATION_TABLE}`,
    );
    const max = result.rows[0]?.max_batch ?? 0;
    return (max ?? 0) + 1;
  }

  private async getLastBatch(): Promise<number> {
    const result = await this.adapter.query<{ max_batch: number | null }>(
      `SELECT MAX(batch) AS max_batch FROM ${MIGRATION_TABLE}`,
    );
    return result.rows[0]?.max_batch ?? 0;
  }

  private async getMigrationsInBatch(batch: number): Promise<MigrationRecord[]> {
    const result = await this.adapter.query<{
      id: number;
      name: string;
      batch: number;
      applied_at: string;
    }>(`SELECT id, name, batch, applied_at FROM ${MIGRATION_TABLE} WHERE batch = ${batch} ORDER BY id ASC`);

    return result.rows.map(row => ({
      id: row.id,
      name: row.name,
      batch: row.batch,
      appliedAt: new Date(row.applied_at),
    }));
  }

  private async recordMigration(name: string, batch: number): Promise<void> {
    // Use a simple auto-increment id based on count
    const countResult = await this.adapter.query<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM ${MIGRATION_TABLE}`,
    );
    const nextId = (countResult.rows[0]?.cnt ?? 0) + 1;
    await this.adapter.execute(
      `INSERT INTO ${MIGRATION_TABLE} (id, name, batch) VALUES (${nextId}, '${escapeSql(name)}', ${batch})`,
    );
  }

  private async deleteMigrationRecord(name: string): Promise<void> {
    await this.adapter.execute(
      `DELETE FROM ${MIGRATION_TABLE} WHERE name = '${escapeSql(name)}'`,
    );
  }
}

// ---------------------------------------------------------------------------
// MigrationError
// ---------------------------------------------------------------------------

export class MigrationError extends Error {
  readonly migrationName: string;
  readonly cause: Error;

  constructor(message: string, migrationName: string, cause: Error) {
    super(message);
    this.name = 'MigrationError';
    this.migrationName = migrationName;
    this.cause = cause;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function escapeSql(s: string): string {
  return s.replace(/'/g, "''");
}

// ---------------------------------------------------------------------------
// createMigration helper
// ---------------------------------------------------------------------------

/**
 * Create a migration object from up/down functions.
 */
export function createMigration(
  up: (adapter: DatabaseAdapter, schema: SchemaBuilder) => Promise<void>,
  down: (adapter: DatabaseAdapter, schema: SchemaBuilder) => Promise<void>,
): Migration {
  return { up, down };
}
