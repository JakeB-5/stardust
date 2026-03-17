/**
 * @stardust/db - Database Seeder
 *
 * Provides a seeding framework with:
 * - Seeder interface for individual seeders
 * - SeederRunner to execute seeders in order
 * - Factory<T> for generating test data with define/create/createMany
 */

import type { DatabaseAdapter } from './types.js';

// ---------------------------------------------------------------------------
// Seeder interface
// ---------------------------------------------------------------------------

export interface Seeder {
  run(adapter: DatabaseAdapter): Promise<void>;
}

// ---------------------------------------------------------------------------
// SeederRunner
// ---------------------------------------------------------------------------

export class SeederRunner {
  private readonly adapter: DatabaseAdapter;
  private seeders: Array<{ name: string; seeder: Seeder }> = [];

  constructor(adapter: DatabaseAdapter) {
    this.adapter = adapter;
  }

  /** Register a seeder. */
  add(name: string, seeder: Seeder): this {
    this.seeders.push({ name, seeder });
    return this;
  }

  /** Register multiple seeders. */
  addMany(seeders: Array<{ name: string; seeder: Seeder }>): this {
    this.seeders.push(...seeders);
    return this;
  }

  /** Run all registered seeders in order. */
  async run(): Promise<{ ran: string[]; errors: Array<{ name: string; error: Error }> }> {
    const ran: string[] = [];
    const errors: Array<{ name: string; error: Error }> = [];

    for (const { name, seeder } of this.seeders) {
      try {
        await seeder.run(this.adapter);
        ran.push(name);
      } catch (err) {
        errors.push({ name, error: err as Error });
        // Continue running other seeders
      }
    }

    return { ran, errors };
  }

  /** Run a single seeder by name. */
  async runOne(name: string): Promise<void> {
    const entry = this.seeders.find(s => s.name === name);
    if (!entry) throw new Error(`Seeder '${name}' not found`);
    await entry.seeder.run(this.adapter);
  }

  /** Clear all registered seeders. */
  clear(): this {
    this.seeders = [];
    return this;
  }
}

// ---------------------------------------------------------------------------
// Factory<T>
// ---------------------------------------------------------------------------

export type FactoryOverrides<T> = Partial<T>;
export type FactoryDefinition<T> = (sequence: number, overrides: FactoryOverrides<T>) => T;
export type AfterCreateHook<T> = (instance: T, adapter: DatabaseAdapter) => Promise<void> | void;

export class Factory<T extends Record<string, unknown>> {
  private definition: FactoryDefinition<T> | null = null;
  private sequence = 0;
  private afterCreateHooks: AfterCreateHook<T>[] = [];
  private readonly tableName: string;
  private adapter: DatabaseAdapter | null = null;

  constructor(tableName: string, adapter?: DatabaseAdapter) {
    this.tableName = tableName;
    this.adapter = adapter ?? null;
  }

  /** Set the factory definition function. */
  define(fn: FactoryDefinition<T>): this {
    this.definition = fn;
    return this;
  }

  /** Register an after-create hook. */
  afterCreate(hook: AfterCreateHook<T>): this {
    this.afterCreateHooks.push(hook);
    return this;
  }

  /** Set or update the adapter. */
  setAdapter(adapter: DatabaseAdapter): this {
    this.adapter = adapter;
    return this;
  }

  /** Build an instance (without persisting). */
  build(overrides: FactoryOverrides<T> = {}): T {
    if (!this.definition) throw new Error('Factory has no definition. Call .define() first.');
    this.sequence++;
    const instance = this.definition(this.sequence, overrides);
    return { ...instance, ...overrides };
  }

  /** Build multiple instances without persisting. */
  buildMany(count: number, overrides: FactoryOverrides<T> = {}): T[] {
    return Array.from({ length: count }, () => this.build(overrides));
  }

  /** Create and persist a single instance. */
  async create(overrides: FactoryOverrides<T> = {}): Promise<T> {
    if (!this.adapter) throw new Error('Factory has no adapter. Call .setAdapter() first.');

    const data = this.build(overrides);
    const inserted = await this.insertRow(data);

    for (const hook of this.afterCreateHooks) {
      await hook(inserted, this.adapter);
    }

    return inserted;
  }

  /** Create and persist multiple instances. */
  async createMany(count: number, overrides: FactoryOverrides<T> = {}): Promise<T[]> {
    const results: T[] = [];
    for (let i = 0; i < count; i++) {
      results.push(await this.create(overrides));
    }
    return results;
  }

  /** Reset the sequence counter. */
  resetSequence(): this {
    this.sequence = 0;
    return this;
  }

  private async insertRow(data: T): Promise<T> {
    const adapter = this.adapter!;
    const columns = Object.keys(data);
    const values = Object.values(data);
    const placeholders = columns.map(() => '?').join(', ');
    const colList = columns.map(c => `"${c}"`).join(', ');

    const result = await adapter.execute(
      `INSERT INTO "${this.tableName}" (${colList}) VALUES (${placeholders})`,
      values,
    );

    // Fetch the inserted row
    const pkValue = (data as Record<string, unknown>)['id'] ?? result.lastInsertId;
    if (pkValue != null) {
      const rows = await adapter.query<T>(
        `SELECT * FROM "${this.tableName}" WHERE "id" = ?`,
        [pkValue],
      );
      if (rows.rows.length > 0) return rows.rows[0];
    }

    return data;
  }
}

// ---------------------------------------------------------------------------
// createSeeder helper
// ---------------------------------------------------------------------------

/**
 * Create a Seeder from a plain function.
 */
export function createSeeder(fn: (adapter: DatabaseAdapter) => Promise<void>): Seeder {
  return { run: fn };
}

// ---------------------------------------------------------------------------
// createFactory helper
// ---------------------------------------------------------------------------

/**
 * Create a Factory with a definition in one call.
 */
export function createFactory<T extends Record<string, unknown>>(
  tableName: string,
  definition: FactoryDefinition<T>,
  adapter?: DatabaseAdapter,
): Factory<T> {
  return new Factory<T>(tableName, adapter).define(definition);
}
