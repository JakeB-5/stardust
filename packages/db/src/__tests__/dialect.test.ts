/**
 * Tests for SQL Dialect implementations
 */

import { describe, it, expect } from 'vitest';
import {
  PostgresDialect,
  MySQLDialect,
  SQLiteDialect,
  createDialect,
} from '../dialect.js';
import type { ColumnDefinition } from '../types.js';

describe('Dialect', () => {
  // ---------------------------------------------------------------------------
  // PostgresDialect
  // ---------------------------------------------------------------------------

  describe('PostgresDialect', () => {
    const d = new PostgresDialect();

    it('has name postgres', () => {
      expect(d.name).toBe('postgres');
    });

    it('quotes identifiers with double quotes', () => {
      expect(d.quoteIdentifier('users')).toBe('"users"');
    });

    it('quotes schema.table correctly', () => {
      expect(d.quoteIdentifier('public.users')).toBe('"public"."users"');
    });

    it('escapes double quotes in identifier', () => {
      expect(d.quoteIdentifier('use"rs')).toBe('"use""rs"');
    });

    it('uses $N placeholders', () => {
      expect(d.placeholder(1)).toBe('$1');
      expect(d.placeholder(5)).toBe('$5');
    });

    it('maps string type to VARCHAR', () => {
      const col: ColumnDefinition = { name: 'x', type: 'string', length: 100 };
      expect(d.columnType(col)).toBe('VARCHAR(100)');
    });

    it('maps integer with autoIncrement to SERIAL', () => {
      const col: ColumnDefinition = { name: 'id', type: 'integer', autoIncrement: true };
      expect(d.columnType(col)).toBe('SERIAL');
    });

    it('maps bigint with autoIncrement to BIGSERIAL', () => {
      const col: ColumnDefinition = { name: 'id', type: 'bigint', autoIncrement: true };
      expect(d.columnType(col)).toBe('BIGSERIAL');
    });

    it('maps json to JSONB', () => {
      const col: ColumnDefinition = { name: 'data', type: 'json' };
      expect(d.columnType(col)).toBe('JSONB');
    });

    it('maps blob to BYTEA', () => {
      const col: ColumnDefinition = { name: 'data', type: 'blob' };
      expect(d.columnType(col)).toBe('BYTEA');
    });

    it('maps uuid to UUID', () => {
      const col: ColumnDefinition = { name: 'id', type: 'uuid' };
      expect(d.columnType(col)).toBe('UUID');
    });

    it('maps timestamp to TIMESTAMPTZ', () => {
      const col: ColumnDefinition = { name: 'ts', type: 'timestamp' };
      expect(d.columnType(col)).toBe('TIMESTAMPTZ');
    });

    it('supportsReturning is true', () => {
      expect(d.supportsReturning()).toBe(true);
    });

    it('supportsFullOuterJoin is true', () => {
      expect(d.supportsFullOuterJoin()).toBe(true);
    });

    it('generates LIMIT OFFSET', () => {
      expect(d.limitOffset(10, 20)).toBe('LIMIT 10 OFFSET 20');
    });

    it('generates NOW()', () => {
      expect(d.now()).toBe('NOW()');
    });

    it('generates ON CONFLICT upsert', () => {
      const sql = d.upsert('users', ['id', 'email'], ['email'], ['email']);
      expect(sql).toContain('ON CONFLICT');
      expect(sql).toContain('DO UPDATE SET');
      expect(sql).toContain('EXCLUDED');
    });
  });

  // ---------------------------------------------------------------------------
  // MySQLDialect
  // ---------------------------------------------------------------------------

  describe('MySQLDialect', () => {
    const d = new MySQLDialect();

    it('has name mysql', () => {
      expect(d.name).toBe('mysql');
    });

    it('quotes identifiers with backticks', () => {
      expect(d.quoteIdentifier('users')).toBe('`users`');
    });

    it('uses ? placeholders', () => {
      expect(d.placeholder(1)).toBe('?');
      expect(d.placeholder(99)).toBe('?');
    });

    it('maps integer to INT', () => {
      const col: ColumnDefinition = { name: 'i', type: 'integer' };
      expect(d.columnType(col)).toBe('INT');
    });

    it('maps boolean to TINYINT(1)', () => {
      const col: ColumnDefinition = { name: 'b', type: 'boolean' };
      expect(d.columnType(col)).toBe('TINYINT(1)');
    });

    it('maps float to DOUBLE', () => {
      const col: ColumnDefinition = { name: 'f', type: 'float' };
      expect(d.columnType(col)).toBe('DOUBLE');
    });

    it('maps json to JSON', () => {
      const col: ColumnDefinition = { name: 'j', type: 'json' };
      expect(d.columnType(col)).toBe('JSON');
    });

    it('maps enum with values', () => {
      const col: ColumnDefinition = { name: 's', type: 'enum', enumValues: ['a', 'b'] };
      expect(d.columnType(col)).toContain("ENUM('a', 'b')");
    });

    it('supportsReturning is false', () => {
      expect(d.supportsReturning()).toBe(false);
    });

    it('supportsFullOuterJoin is false', () => {
      expect(d.supportsFullOuterJoin()).toBe(false);
    });

    it('generates ON DUPLICATE KEY UPDATE upsert', () => {
      const sql = d.upsert('users', ['id', 'email'], ['email'], ['email']);
      expect(sql).toContain('ON DUPLICATE KEY UPDATE');
      expect(sql).toContain('VALUES(');
    });

    it('autoIncrementSyntax returns AUTO_INCREMENT', () => {
      expect(d.autoIncrementSyntax('id', 'integer')).toBe('AUTO_INCREMENT');
    });
  });

  // ---------------------------------------------------------------------------
  // SQLiteDialect
  // ---------------------------------------------------------------------------

  describe('SQLiteDialect', () => {
    const d = new SQLiteDialect();

    it('has name sqlite', () => {
      expect(d.name).toBe('sqlite');
    });

    it('quotes identifiers with double quotes', () => {
      expect(d.quoteIdentifier('my_table')).toBe('"my_table"');
    });

    it('uses ? placeholders', () => {
      expect(d.placeholder(1)).toBe('?');
    });

    it('maps bigint to INTEGER (SQLite collapses types)', () => {
      const col: ColumnDefinition = { name: 'id', type: 'bigint' };
      expect(d.columnType(col)).toBe('INTEGER');
    });

    it('supportsReturning is false', () => {
      expect(d.supportsReturning()).toBe(false);
    });

    it('supportsFullOuterJoin is false', () => {
      expect(d.supportsFullOuterJoin()).toBe(false);
    });

    it('generates ON CONFLICT ... DO UPDATE SET upsert', () => {
      const sql = d.upsert('users', ['id', 'email'], ['id'], ['email']);
      expect(sql).toContain('ON CONFLICT');
      expect(sql).toContain('DO UPDATE SET');
      expect(sql).toContain('excluded.');
    });

    it('autoIncrementSyntax returns AUTOINCREMENT', () => {
      expect(d.autoIncrementSyntax('id', 'integer')).toBe('AUTOINCREMENT');
    });

    it('now() returns datetime expression', () => {
      expect(d.now()).toContain('datetime');
    });
  });

  // ---------------------------------------------------------------------------
  // createDialect factory
  // ---------------------------------------------------------------------------

  describe('createDialect()', () => {
    it('creates postgres dialect', () => {
      expect(createDialect('postgres')).toBeInstanceOf(PostgresDialect);
    });

    it('creates mysql dialect', () => {
      expect(createDialect('mysql')).toBeInstanceOf(MySQLDialect);
    });

    it('creates sqlite dialect', () => {
      expect(createDialect('sqlite')).toBeInstanceOf(SQLiteDialect);
    });

    it('throws on unknown dialect', () => {
      expect(() => createDialect('oracle' as never)).toThrow();
    });
  });
});
