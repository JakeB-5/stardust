/**
 * Tests for SchemaBuilder
 */

import { describe, it, expect } from 'vitest';
import { SchemaBuilder } from '../schema-builder.js';
import { MemoryAdapter } from '../memory-adapter.js';

describe('SchemaBuilder', () => {
  // ---------------------------------------------------------------------------
  // CREATE TABLE
  // ---------------------------------------------------------------------------

  describe('createTable()', () => {
    it('generates basic CREATE TABLE SQL', () => {
      const schema = new SchemaBuilder('sqlite');
      const { sql } = schema.createTable('users', t => {
        t.increments('id');
        t.string('name');
        t.integer('age');
      });
      expect(sql[0]).toContain('CREATE TABLE');
      expect(sql[0]).toContain('"users"');
      expect(sql[0]).toContain('"id"');
      expect(sql[0]).toContain('"name"');
      expect(sql[0]).toContain('"age"');
    });

    it('generates PRIMARY KEY constraint', () => {
      const schema = new SchemaBuilder('sqlite');
      const { sql } = schema.createTable('items', t => {
        t.increments('id');
        t.string('title');
      });
      expect(sql[0]).toContain('PRIMARY KEY');
    });

    it('generates NOT NULL', () => {
      const schema = new SchemaBuilder('sqlite');
      const { sql } = schema.createTable('users', t => {
        t.string('email').notNull();
      });
      expect(sql[0]).toContain('NOT NULL');
    });

    it('generates UNIQUE constraint', () => {
      const schema = new SchemaBuilder('sqlite');
      const { sql } = schema.createTable('users', t => {
        t.string('email').unique();
      });
      expect(sql[0]).toContain('UNIQUE');
    });

    it('generates DEFAULT value', () => {
      const schema = new SchemaBuilder('sqlite');
      const { sql } = schema.createTable('settings', t => {
        t.boolean('enabled').default(true);
      });
      expect(sql[0]).toContain('DEFAULT');
    });

    it('generates FOREIGN KEY', () => {
      const schema = new SchemaBuilder('sqlite');
      const { sql } = schema.createTable('orders', t => {
        t.increments('id');
        t.integer('user_id').references('users', 'id', { onDelete: 'CASCADE' });
      });
      expect(sql[0]).toContain('FOREIGN KEY');
      expect(sql[0]).toContain('REFERENCES');
      expect(sql[0]).toContain('ON DELETE CASCADE');
    });

    it('generates separate CREATE INDEX statements', () => {
      const schema = new SchemaBuilder('sqlite');
      const { sql } = schema.createTable('products', t => {
        t.increments('id');
        t.string('sku').index();
      });
      expect(sql.length).toBeGreaterThan(1);
      const indexSql = sql.slice(1).join(' ');
      expect(indexSql).toContain('CREATE INDEX');
    });

    it('generates CREATE TABLE IF NOT EXISTS', () => {
      const schema = new SchemaBuilder('sqlite');
      const { sql } = schema.createTableIfNotExists('users', t => {
        t.increments('id');
      });
      expect(sql[0]).toContain('IF NOT EXISTS');
    });

    it('generates all column types', () => {
      const schema = new SchemaBuilder('sqlite');
      const { sql } = schema.createTable('all_types', t => {
        t.string('s');
        t.integer('i');
        t.bigint('b');
        t.float('f');
        t.decimal('d', 10, 2);
        t.boolean('bool');
        t.date('dt');
        t.datetime('dtt');
        t.timestamp('ts');
        t.json('j');
        t.text('tx');
        t.blob('bl');
        t.uuid('uid');
        t.enum('status', ['active', 'inactive']);
      });
      expect(sql[0]).toContain('VARCHAR');
      expect(sql[0]).toContain('INTEGER');
      expect(sql[0]).toContain('FLOAT');
      expect(sql[0]).toContain('DECIMAL');
      expect(sql[0]).toContain('BOOLEAN');
      expect(sql[0]).toContain('DATE');
      expect(sql[0]).toContain('TEXT');
      expect(sql[0]).toContain('BLOB');
    });

    it('generates enum type with values', () => {
      const schema = new SchemaBuilder('mysql');
      const { sql } = schema.createTable('posts', t => {
        t.enum('status', ['draft', 'published', 'archived']);
      });
      expect(sql[0]).toContain('draft');
      expect(sql[0]).toContain('published');
    });

    it('generates timestamps helper', () => {
      const schema = new SchemaBuilder('sqlite');
      const { sql } = schema.createTable('posts', t => {
        t.increments('id');
        t.timestamps();
      });
      expect(sql[0]).toContain('created_at');
      expect(sql[0]).toContain('updated_at');
    });

    it('generates AUTOINCREMENT for SQLite', () => {
      const schema = new SchemaBuilder('sqlite');
      const { sql } = schema.createTable('items', t => {
        t.increments('id');
      });
      expect(sql[0]).toContain('AUTOINCREMENT');
    });

    it('generates SERIAL for PostgreSQL', () => {
      const schema = new SchemaBuilder('postgres');
      const { sql } = schema.createTable('items', t => {
        t.increments('id');
      });
      expect(sql[0]).toContain('SERIAL');
    });

    it('generates AUTO_INCREMENT for MySQL', () => {
      const schema = new SchemaBuilder('mysql');
      const { sql } = schema.createTable('items', t => {
        t.increments('id');
      });
      expect(sql[0]).toContain('AUTO_INCREMENT');
    });
  });

  // ---------------------------------------------------------------------------
  // ALTER TABLE
  // ---------------------------------------------------------------------------

  describe('alterTable()', () => {
    it('generates ADD COLUMN', () => {
      const schema = new SchemaBuilder('sqlite');
      const { sql } = schema.alterTable('users', t => {
        t.addColumn('phone', 'string');
      });
      expect(sql[0]).toContain('ALTER TABLE');
      expect(sql[0]).toContain('ADD COLUMN');
      expect(sql[0]).toContain('"phone"');
    });

    it('generates DROP COLUMN', () => {
      const schema = new SchemaBuilder('sqlite');
      const { sql } = schema.alterTable('users', t => {
        t.dropColumn('old_field');
      });
      expect(sql[0]).toContain('DROP COLUMN');
      expect(sql[0]).toContain('"old_field"');
    });

    it('generates RENAME COLUMN', () => {
      const schema = new SchemaBuilder('postgres');
      const { sql } = schema.alterTable('users', t => {
        t.renameColumn('old_name', 'new_name');
      });
      expect(sql[0]).toContain('RENAME COLUMN');
      expect(sql[0]).toContain('"old_name"');
      expect(sql[0]).toContain('"new_name"');
    });

    it('generates multiple alter operations', () => {
      const schema = new SchemaBuilder('postgres');
      const { sql } = schema.alterTable('users', t => {
        t.addColumn('score', 'integer');
        t.dropColumn('temp_field');
      });
      expect(sql).toHaveLength(2);
    });
  });

  // ---------------------------------------------------------------------------
  // DROP TABLE
  // ---------------------------------------------------------------------------

  describe('dropTable()', () => {
    it('generates DROP TABLE', () => {
      const schema = new SchemaBuilder('sqlite');
      const { sql } = schema.dropTable('old_table');
      expect(sql).toContain('DROP TABLE');
      expect(sql).toContain('"old_table"');
    });

    it('generates DROP TABLE IF EXISTS', () => {
      const schema = new SchemaBuilder('sqlite');
      const { sql } = schema.dropTableIfExists('old_table');
      expect(sql).toContain('IF EXISTS');
    });
  });

  // ---------------------------------------------------------------------------
  // RENAME TABLE
  // ---------------------------------------------------------------------------

  describe('renameTable()', () => {
    it('generates RENAME TABLE (SQLite)', () => {
      const schema = new SchemaBuilder('sqlite');
      const { sql } = schema.renameTable('old', 'new');
      expect(sql).toContain('ALTER TABLE');
      expect(sql).toContain('RENAME TO');
    });

    it('generates RENAME TABLE (MySQL)', () => {
      const schema = new SchemaBuilder('mysql');
      const { sql } = schema.renameTable('old', 'new');
      expect(sql).toContain('RENAME TABLE');
    });

    it('generates RENAME TABLE (PostgreSQL)', () => {
      const schema = new SchemaBuilder('postgres');
      const { sql } = schema.renameTable('old', 'new');
      expect(sql).toContain('RENAME TO');
    });
  });

  // ---------------------------------------------------------------------------
  // Indexes
  // ---------------------------------------------------------------------------

  describe('createIndex()', () => {
    it('generates CREATE INDEX', () => {
      const schema = new SchemaBuilder('sqlite');
      const { sql } = schema.createIndex('idx_users_email', 'users', ['email']);
      expect(sql).toContain('CREATE INDEX');
      expect(sql).toContain('"idx_users_email"');
      expect(sql).toContain('"users"');
      expect(sql).toContain('"email"');
    });

    it('generates CREATE UNIQUE INDEX', () => {
      const schema = new SchemaBuilder('sqlite');
      const { sql } = schema.createIndex('uq_users_email', 'users', ['email'], true);
      expect(sql).toContain('UNIQUE INDEX');
    });

    it('generates composite index', () => {
      const schema = new SchemaBuilder('sqlite');
      const { sql } = schema.createIndex('idx_compound', 'orders', ['user_id', 'created_at']);
      expect(sql).toContain('"user_id"');
      expect(sql).toContain('"created_at"');
    });
  });

  describe('dropIndex()', () => {
    it('generates DROP INDEX (SQLite/Postgres)', () => {
      const schema = new SchemaBuilder('sqlite');
      const { sql } = schema.dropIndex('idx_users_email');
      expect(sql).toContain('DROP INDEX');
      expect(sql).toContain('"idx_users_email"');
    });

    it('generates DROP INDEX ON table (MySQL)', () => {
      const schema = new SchemaBuilder('mysql');
      const { sql } = schema.dropIndex('idx_email', 'users');
      expect(sql).toContain('ON');
      expect(sql).toContain('`users`');
    });
  });

  // ---------------------------------------------------------------------------
  // run() against MemoryAdapter
  // ---------------------------------------------------------------------------

  describe('run()', () => {
    it('executes CREATE TABLE against MemoryAdapter', async () => {
      const adapter = new MemoryAdapter();
      await adapter.connect();
      const schema = new SchemaBuilder(adapter);
      await schema.createTable('test_run', t => {
        t.increments('id');
        t.string('title');
      }).run();
      // Verify table exists
      const result = await adapter.query('SELECT * FROM test_run');
      expect(result.rows).toEqual([]);
    });

    it('executes DROP TABLE against MemoryAdapter', async () => {
      const adapter = new MemoryAdapter();
      await adapter.connect();
      adapter.createTable('to_drop');
      const schema = new SchemaBuilder(adapter);
      await schema.dropTable('to_drop').run();
      const result = await adapter.query('SELECT * FROM to_drop');
      expect(result.rows).toEqual([]);
    });
  });
});
