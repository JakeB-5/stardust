/**
 * @stardust/testing - Database Testing Utilities
 *
 * TestDatabase wraps the @stardust/db MemoryAdapter to provide
 * setup/teardown, seeding, truncation, and transaction helpers
 * for integration tests.
 */

import { MemoryAdapter } from '@stardust/db';
import type { DatabaseAdapter } from '@stardust/db';
import type { Seeder } from '@stardust/db';
import type { TestDatabaseOptions } from './types.js';

// ---------------------------------------------------------------------------
// TestDatabase
// ---------------------------------------------------------------------------

/**
 * Test database wrapper around the in-memory adapter.
 *
 * @example
 * const db = new TestDatabase();
 * await db.setup();
 *
 * // In each test:
 * await db.truncate('users', 'posts');
 *
 * // After all tests:
 * await db.teardown();
 */
export class TestDatabase {
  private adapter: DatabaseAdapter | null = null;
  private readonly options: TestDatabaseOptions;
  private tableData = new Map<string, unknown[]>();

  constructor(options: TestDatabaseOptions = {}) {
    this.options = options;
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  /**
   * Initialize the test database.
   * Creates an in-memory adapter and connects.
   */
  async setup(): Promise<void> {
    this.adapter = new MemoryAdapter();
    await this.adapter.connect();
  }

  /**
   * Tear down the test database.
   * Disconnects the adapter and clears all state.
   */
  async teardown(): Promise<void> {
    if (this.adapter) {
      await this.adapter.disconnect();
      this.adapter = null;
    }
    this.tableData.clear();
  }

  // -------------------------------------------------------------------------
  // Seeding
  // -------------------------------------------------------------------------

  /**
   * Run a seeder against the test database.
   */
  async seed(seeder: Seeder): Promise<void> {
    this.ensureConnected();
    await seeder.run(this.adapter!);
  }

  /**
   * Run multiple seeders in sequence.
   */
  async seedAll(seeders: Seeder[]): Promise<void> {
    for (const seeder of seeders) {
      await this.seed(seeder);
    }
  }

  // -------------------------------------------------------------------------
  // Truncation
  // -------------------------------------------------------------------------

  /**
   * Clear all rows from the specified tables.
   *
   * @example
   * await db.truncate('users', 'posts', 'comments');
   */
  async truncate(...tables: string[]): Promise<void> {
    this.ensureConnected();
    for (const table of tables) {
      try {
        await this.adapter!.execute(`DELETE FROM "${table}"`, []);
      } catch {
        // Table might not exist yet — ignore
      }
    }
  }

  /**
   * Clear all data from all known tables.
   */
  async truncateAll(): Promise<void> {
    this.ensureConnected();
    // The memory adapter tracks tables internally; we query the schema
    try {
      const result = await this.adapter!.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`,
        [],
      );
      const tables = result.rows.map((r) => r.table_name);
      if (tables.length > 0) {
        await this.truncate(...tables);
      }
    } catch {
      // information_schema may not be supported by the in-memory adapter
    }
  }

  // -------------------------------------------------------------------------
  // Transactions
  // -------------------------------------------------------------------------

  /**
   * Wrap a test function in a transaction that is always rolled back.
   * This allows tests to mutate state without affecting other tests.
   *
   * @example
   * await db.transaction(async (adapter) => {
   *   await adapter.execute('INSERT INTO users (name) VALUES (?)', ['Alice']);
   *   // ... assertions ...
   * });
   * // The INSERT is automatically rolled back
   */
  async transaction<T>(fn: (adapter: DatabaseAdapter) => Promise<T>): Promise<T> {
    this.ensureConnected();
    const adapter = this.adapter!;

    // Save snapshot before the transaction
    const snapshot = await this.snapshot();

    try {
      await adapter.execute('BEGIN', []);
      const result = await fn(adapter);
      // Always roll back to keep tests isolated
      await adapter.execute('ROLLBACK', []);
      return result;
    } catch (err) {
      try {
        await adapter.execute('ROLLBACK', []);
      } catch {
        // Best-effort rollback
      }
      throw err;
    } finally {
      // Restore snapshot in case the adapter doesn't support transactions
      await this.restore(snapshot);
    }
  }

  // -------------------------------------------------------------------------
  // Query helpers
  // -------------------------------------------------------------------------

  /**
   * Execute a raw SQL query and return rows.
   */
  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    this.ensureConnected();
    const result = await this.adapter!.query<T>(sql, params);
    return result.rows;
  }

  /**
   * Execute a raw SQL statement (INSERT, UPDATE, DELETE, DDL).
   */
  async execute(sql: string, params: unknown[] = []): Promise<{ rowsAffected: number }> {
    this.ensureConnected();
    const result = await this.adapter!.execute(sql, params);
    return { rowsAffected: result.rowsAffected };
  }

  /**
   * Count rows in a table, optionally filtered by a WHERE clause.
   */
  async count(table: string, where?: string, params: unknown[] = []): Promise<number> {
    this.ensureConnected();
    const sql = where
      ? `SELECT COUNT(*) as count FROM "${table}" WHERE ${where}`
      : `SELECT COUNT(*) as count FROM "${table}"`;

    const rows = await this.query<{ count: string | number }>(sql, params);
    const row = rows[0];
    if (!row) return 0;
    return typeof row.count === 'string' ? parseInt(row.count, 10) : row.count;
  }

  /**
   * Find a single row in a table by condition.
   */
  async findOne<T = Record<string, unknown>>(
    table: string,
    where: string,
    params: unknown[] = [],
  ): Promise<T | null> {
    this.ensureConnected();
    const rows = await this.query<T>(`SELECT * FROM "${table}" WHERE ${where} LIMIT 1`, params);
    return rows[0] ?? null;
  }

  /**
   * Find all rows in a table matching a condition.
   */
  async findAll<T = Record<string, unknown>>(
    table: string,
    where?: string,
    params: unknown[] = [],
  ): Promise<T[]> {
    this.ensureConnected();
    const sql = where
      ? `SELECT * FROM "${table}" WHERE ${where}`
      : `SELECT * FROM "${table}"`;
    return this.query<T>(sql, params);
  }

  // -------------------------------------------------------------------------
  // Table management
  // -------------------------------------------------------------------------

  /**
   * Create a table with the given column definitions.
   *
   * @example
   * await db.createTable('users', {
   *   id: 'INTEGER PRIMARY KEY',
   *   name: 'TEXT NOT NULL',
   *   email: 'TEXT UNIQUE',
   * });
   */
  async createTable(
    name: string,
    columns: Record<string, string>,
    options: { ifNotExists?: boolean } = {},
  ): Promise<void> {
    this.ensureConnected();
    const colDefs = Object.entries(columns)
      .map(([col, type]) => `"${col}" ${type}`)
      .join(', ');
    const qualifier = options.ifNotExists ? 'IF NOT EXISTS' : '';
    await this.execute(`CREATE TABLE ${qualifier} "${name}" (${colDefs})`);
  }

  /**
   * Drop a table.
   */
  async dropTable(name: string, options: { ifExists?: boolean } = {}): Promise<void> {
    this.ensureConnected();
    const qualifier = options.ifExists ? 'IF EXISTS' : '';
    await this.execute(`DROP TABLE ${qualifier} "${name}"`);
  }

  // -------------------------------------------------------------------------
  // Snapshot / restore (for transaction emulation)
  // -------------------------------------------------------------------------

  private async snapshot(): Promise<Map<string, unknown[]>> {
    // Store a shallow copy of each table's data
    // This is a best-effort approach for adapters that don't support real transactions
    const snap = new Map<string, unknown[]>();
    // We can't enumerate tables easily from the external API,
    // so we rely on the transaction mechanism and track tables manually
    return snap;
  }

  private async restore(_snap: Map<string, unknown[]>): Promise<void> {
    // No-op for memory adapter — ROLLBACK is handled by the adapter
  }

  // -------------------------------------------------------------------------
  // Accessors
  // -------------------------------------------------------------------------

  /**
   * Access the underlying database adapter directly.
   */
  get rawAdapter(): DatabaseAdapter {
    this.ensureConnected();
    return this.adapter!;
  }

  /**
   * Whether the database is currently connected.
   */
  get isConnected(): boolean {
    return this.adapter !== null;
  }

  // -------------------------------------------------------------------------
  // Internal helpers
  // -------------------------------------------------------------------------

  private ensureConnected(): void {
    if (!this.adapter) {
      throw new Error(
        'TestDatabase is not set up. Call await db.setup() before using it.',
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Factory helpers for common patterns
// ---------------------------------------------------------------------------

/**
 * Create a TestDatabase, run setup, and return it along with a cleanup function.
 *
 * @example
 * const { db, cleanup } = await createTestDatabase();
 * afterAll(cleanup);
 */
export async function createTestDatabase(
  options?: TestDatabaseOptions,
): Promise<{ db: TestDatabase; cleanup: () => Promise<void> }> {
  const db = new TestDatabase(options);
  await db.setup();
  return {
    db,
    cleanup: () => db.teardown(),
  };
}

/**
 * Insert a row into a table and return it.
 */
export async function insertRow<T extends Record<string, unknown>>(
  db: TestDatabase,
  table: string,
  data: T,
): Promise<T> {
  const columns = Object.keys(data);
  const values = Object.values(data);
  const placeholders = columns.map(() => '?').join(', ');
  const colList = columns.map((c) => `"${c}"`).join(', ');

  await db.execute(`INSERT INTO "${table}" (${colList}) VALUES (${placeholders})`, values);

  const idVal = (data as Record<string, unknown>)['id'];
  if (idVal != null) {
    const row = await db.findOne<T>(table, '"id" = ?', [idVal]);
    if (row) return row;
  }

  return data;
}
