/**
 * Tests for MigrationRunner
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { MigrationRunner, MigrationError, createMigration } from '../migration.js';
import { MemoryAdapter } from '../memory-adapter.js';
import type { Migration } from '../migration.js';
import type { DatabaseAdapter } from '../types.js';
import { SchemaBuilder } from '../schema-builder.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeMigration(upFn: (a: DatabaseAdapter) => Promise<void>, downFn?: (a: DatabaseAdapter) => Promise<void>): Migration {
  return createMigration(
    async (adapter) => upFn(adapter),
    async (adapter) => { if (downFn) await downFn(adapter); },
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('MigrationRunner', () => {
  let adapter: MemoryAdapter;
  let runner: MigrationRunner;

  beforeEach(async () => {
    adapter = new MemoryAdapter();
    await adapter.connect();
    runner = new MigrationRunner(adapter);
  });

  // ---------------------------------------------------------------------------
  // migrate()
  // ---------------------------------------------------------------------------

  describe('migrate()', () => {
    it('runs pending migrations', async () => {
      runner.add('001_create_users', makeMigration(async (a) => {
        await a.execute('CREATE TABLE users (id INTEGER, name VARCHAR(255))');
      }));

      const result = await runner.migrate();
      expect(result.applied).toContain('001_create_users');
      expect(result.skipped).toEqual([]);
    });

    it('does not re-run already applied migrations', async () => {
      let runCount = 0;
      runner.add('001_create_users', makeMigration(async (a) => {
        runCount++;
        await a.execute('CREATE TABLE users (id INTEGER)');
      }));

      await runner.migrate();
      await runner.migrate();

      expect(runCount).toBe(1);
    });

    it('applies multiple migrations in order', async () => {
      const order: string[] = [];
      runner.add('001_first', makeMigration(async () => { order.push('first'); }));
      runner.add('002_second', makeMigration(async () => { order.push('second'); }));
      runner.add('003_third', makeMigration(async () => { order.push('third'); }));

      await runner.migrate();

      expect(order).toEqual(['first', 'second', 'third']);
    });

    it('returns applied and skipped counts', async () => {
      runner.add('001_a', makeMigration(async () => {}));
      runner.add('002_b', makeMigration(async () => {}));

      const result = await runner.migrate();
      expect(result.applied).toHaveLength(2);
    });

    it('returns empty applied when no pending migrations', async () => {
      runner.add('001_a', makeMigration(async () => {}));
      await runner.migrate();

      const result = await runner.migrate();
      expect(result.applied).toHaveLength(0);
    });

    it('throws MigrationError when migration fails', async () => {
      runner.add('001_bad', makeMigration(async () => {
        throw new Error('Migration intentionally failed');
      }));

      await expect(runner.migrate()).rejects.toThrow(MigrationError);
    });

    it('MigrationError contains migration name', async () => {
      runner.add('001_failing', makeMigration(async () => {
        throw new Error('boom');
      }));

      try {
        await runner.migrate();
      } catch (e) {
        expect(e).toBeInstanceOf(MigrationError);
        expect((e as MigrationError).migrationName).toBe('001_failing');
      }
    });

    it('increments batch number for each migrate() call', async () => {
      runner.add('001_a', makeMigration(async () => {}));
      await runner.migrate();

      runner.add('002_b', makeMigration(async () => {}));
      await runner.migrate();

      const status = await runner.status();
      const a = status.find(s => s.name === '001_a');
      const b = status.find(s => s.name === '002_b');
      expect(a?.batch).toBe(1);
      expect(b?.batch).toBe(2);
    });
  });

  // ---------------------------------------------------------------------------
  // rollback()
  // ---------------------------------------------------------------------------

  describe('rollback()', () => {
    it('rolls back last batch', async () => {
      let tableExists = false;

      runner.add('001_create_table', makeMigration(
        async (a) => {
          tableExists = true;
          await a.execute('CREATE TABLE rollback_test (id INTEGER)');
        },
        async () => { tableExists = false; },
      ));

      await runner.migrate();
      expect(tableExists).toBe(true);

      await runner.rollback();
      expect(tableExists).toBe(false);
    });

    it('only rolls back the last batch', async () => {
      const rolled: string[] = [];

      runner.add('001_a', makeMigration(async () => {}, async () => { rolled.push('001_a'); }));
      await runner.migrate();

      runner.add('002_b', makeMigration(async () => {}, async () => { rolled.push('002_b'); }));
      await runner.migrate();

      await runner.rollback();
      expect(rolled).toContain('002_b');
      expect(rolled).not.toContain('001_a');
    });

    it('returns empty rolledBack when nothing applied', async () => {
      const result = await runner.rollback();
      expect(result.rolledBack).toEqual([]);
    });

    it('rolls back in reverse order within batch', async () => {
      const order: string[] = [];

      runner.add('001_a', makeMigration(async () => {}, async () => { order.push('001_a'); }));
      runner.add('002_b', makeMigration(async () => {}, async () => { order.push('002_b'); }));
      await runner.migrate();

      await runner.rollback();
      expect(order[0]).toBe('002_b');
      expect(order[1]).toBe('001_a');
    });
  });

  // ---------------------------------------------------------------------------
  // rollbackAll()
  // ---------------------------------------------------------------------------

  describe('rollbackAll()', () => {
    it('rolls back all applied migrations', async () => {
      const rolled: string[] = [];

      runner.add('001_a', makeMigration(async () => {}, async () => { rolled.push('001_a'); }));
      runner.add('002_b', makeMigration(async () => {}, async () => { rolled.push('002_b'); }));
      await runner.migrate();

      await runner.rollbackAll();
      expect(rolled).toContain('001_a');
      expect(rolled).toContain('002_b');
    });

    it('returns empty when nothing to rollback', async () => {
      const result = await runner.rollbackAll();
      expect(result.rolledBack).toEqual([]);
    });
  });

  // ---------------------------------------------------------------------------
  // status()
  // ---------------------------------------------------------------------------

  describe('status()', () => {
    it('shows pending migrations', async () => {
      runner.add('001_pending', makeMigration(async () => {}));
      const status = await runner.status();
      expect(status[0]).toMatchObject({ name: '001_pending', status: 'pending' });
    });

    it('shows applied migrations', async () => {
      runner.add('001_applied', makeMigration(async () => {}));
      await runner.migrate();
      const status = await runner.status();
      expect(status[0]).toMatchObject({ name: '001_applied', status: 'applied' });
    });

    it('shows both pending and applied', async () => {
      runner.add('001_a', makeMigration(async () => {}));
      await runner.migrate();
      runner.add('002_b', makeMigration(async () => {}));

      const status = await runner.status();
      expect(status).toHaveLength(2);
      expect(status.find(s => s.name === '001_a')?.status).toBe('applied');
      expect(status.find(s => s.name === '002_b')?.status).toBe('pending');
    });

    it('includes appliedAt for applied migrations', async () => {
      runner.add('001_dated', makeMigration(async () => {}));
      await runner.migrate();
      const status = await runner.status();
      expect(status[0].appliedAt).toBeDefined();
    });

    it('includes batch number for applied migrations', async () => {
      runner.add('001_batch', makeMigration(async () => {}));
      await runner.migrate();
      const status = await runner.status();
      expect(status[0].batch).toBe(1);
    });
  });

  // ---------------------------------------------------------------------------
  // register() and add()
  // ---------------------------------------------------------------------------

  describe('register() / add()', () => {
    it('register() adds multiple entries', async () => {
      runner.register([
        { name: '001_a', migration: makeMigration(async () => {}) },
        { name: '002_b', migration: makeMigration(async () => {}) },
      ]);
      const result = await runner.migrate();
      expect(result.applied).toHaveLength(2);
    });

    it('add() returns the runner for chaining', () => {
      const result = runner.add('001_x', makeMigration(async () => {}));
      expect(result).toBe(runner);
    });
  });

  // ---------------------------------------------------------------------------
  // createMigration helper
  // ---------------------------------------------------------------------------

  describe('createMigration()', () => {
    it('creates a migration with up and down', async () => {
      const m = createMigration(
        async (a) => { await a.execute('CREATE TABLE cm_test (id INTEGER)'); },
        async (a) => { await a.execute('DROP TABLE cm_test'); },
      );
      expect(typeof m.up).toBe('function');
      expect(typeof m.down).toBe('function');
    });
  });
});
