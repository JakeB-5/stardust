/**
 * @stardust/db - SQL Dialect Abstraction
 *
 * Provides dialect-specific SQL generation for PostgreSQL, MySQL, and SQLite.
 * Each dialect handles quoting, type mapping, placeholder format, and feature flags.
 */

import type { ColumnDefinition, ColumnType, DialectType } from './types.js';

// ---------------------------------------------------------------------------
// Dialect Interface
// ---------------------------------------------------------------------------

export interface Dialect {
  readonly name: DialectType;

  /** Quote an identifier (table name, column name). */
  quoteIdentifier(name: string): string;

  /** Format a positional placeholder for a bound parameter. */
  placeholder(index: number): string;

  /** Map a logical column type to the dialect's native SQL type. */
  columnType(col: ColumnDefinition): string;

  /** Whether the dialect supports RETURNING clause. */
  supportsReturning(): boolean;

  /** Whether the dialect supports FULL OUTER JOIN. */
  supportsFullOuterJoin(): boolean;

  /** Whether the dialect supports ON CONFLICT / UPSERT syntax. */
  supportsUpsert(): boolean;

  /** Generate an UPSERT statement. */
  upsert(table: string, data: string[], conflictColumns: string[], updateColumns: string[]): string;

  /** Generate AUTO INCREMENT / SERIAL syntax for a column. */
  autoIncrementSyntax(colName: string, type: 'integer' | 'bigint'): string;

  /** Limit / offset clause. */
  limitOffset(limit?: number, offset?: number): string;

  /** Current timestamp expression. */
  now(): string;
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function baseColumnType(col: ColumnDefinition, varchar: string, intType: string, bigintType: string): string {
  const type: ColumnType = col.type;
  switch (type) {
    case 'string':
      return `${varchar}(${col.length ?? 255})`;
    case 'integer':
      return intType;
    case 'bigint':
      return bigintType;
    case 'float':
      return 'FLOAT';
    case 'decimal':
      return `DECIMAL(${col.precision ?? 10}, ${col.scale ?? 2})`;
    case 'boolean':
      return 'BOOLEAN';
    case 'date':
      return 'DATE';
    case 'datetime':
      return 'DATETIME';
    case 'timestamp':
      return 'TIMESTAMP';
    case 'json':
      return 'TEXT';
    case 'text':
      return 'TEXT';
    case 'blob':
      return 'BLOB';
    case 'uuid':
      return `${varchar}(36)`;
    case 'enum':
      if (col.enumValues && col.enumValues.length > 0) {
        return `ENUM(${col.enumValues.map(v => `'${v}'`).join(', ')})`;
      }
      return 'TEXT';
    default: {
      const _: never = type;
      return 'TEXT';
    }
  }
}

// ---------------------------------------------------------------------------
// PostgreSQL Dialect
// ---------------------------------------------------------------------------

export class PostgresDialect implements Dialect {
  readonly name: DialectType = 'postgres';

  quoteIdentifier(name: string): string {
    // Handle schema.table notation
    return name
      .split('.')
      .map(part => `"${part.replace(/"/g, '""')}"`)
      .join('.');
  }

  placeholder(index: number): string {
    return `$${index}`;
  }

  columnType(col: ColumnDefinition): string {
    switch (col.type) {
      case 'string':
        return `VARCHAR(${col.length ?? 255})`;
      case 'integer':
        return col.autoIncrement ? 'SERIAL' : 'INTEGER';
      case 'bigint':
        return col.autoIncrement ? 'BIGSERIAL' : 'BIGINT';
      case 'float':
        return 'DOUBLE PRECISION';
      case 'decimal':
        return `NUMERIC(${col.precision ?? 10}, ${col.scale ?? 2})`;
      case 'boolean':
        return 'BOOLEAN';
      case 'date':
        return 'DATE';
      case 'datetime':
        return 'TIMESTAMP';
      case 'timestamp':
        return 'TIMESTAMPTZ';
      case 'json':
        return 'JSONB';
      case 'text':
        return 'TEXT';
      case 'blob':
        return 'BYTEA';
      case 'uuid':
        return 'UUID';
      case 'enum':
        // Postgres supports native ENUM, but use TEXT for portability
        if (col.enumValues && col.enumValues.length > 0) {
          return `VARCHAR(${Math.max(...col.enumValues.map(v => v.length))})`;
        }
        return 'TEXT';
      default: {
        const _: never = col.type;
        return 'TEXT';
      }
    }
  }

  supportsReturning(): boolean {
    return true;
  }

  supportsFullOuterJoin(): boolean {
    return true;
  }

  supportsUpsert(): boolean {
    return true;
  }

  upsert(table: string, dataCols: string[], conflictColumns: string[], updateColumns: string[]): string {
    const quotedTable = this.quoteIdentifier(table);
    const quotedData = dataCols.map(c => this.quoteIdentifier(c));
    const quotedConflict = conflictColumns.map(c => this.quoteIdentifier(c));
    const updates = updateColumns.map(c => `${this.quoteIdentifier(c)} = EXCLUDED.${this.quoteIdentifier(c)}`);
    const placeholders = dataCols.map((_, i) => this.placeholder(i + 1));

    return (
      `INSERT INTO ${quotedTable} (${quotedData.join(', ')}) ` +
      `VALUES (${placeholders.join(', ')}) ` +
      `ON CONFLICT (${quotedConflict.join(', ')}) ` +
      `DO UPDATE SET ${updates.join(', ')}`
    );
  }

  autoIncrementSyntax(colName: string, type: 'integer' | 'bigint'): string {
    return type === 'bigint' ? 'BIGSERIAL' : 'SERIAL';
  }

  limitOffset(limit?: number, offset?: number): string {
    const parts: string[] = [];
    if (limit !== undefined) parts.push(`LIMIT ${limit}`);
    if (offset !== undefined) parts.push(`OFFSET ${offset}`);
    return parts.join(' ');
  }

  now(): string {
    return 'NOW()';
  }
}

// ---------------------------------------------------------------------------
// MySQL Dialect
// ---------------------------------------------------------------------------

export class MySQLDialect implements Dialect {
  readonly name: DialectType = 'mysql';

  quoteIdentifier(name: string): string {
    return name
      .split('.')
      .map(part => `\`${part.replace(/`/g, '``')}\``)
      .join('.');
  }

  placeholder(_index: number): string {
    return '?';
  }

  columnType(col: ColumnDefinition): string {
    switch (col.type) {
      case 'string':
        return `VARCHAR(${col.length ?? 255})`;
      case 'integer':
        return 'INT';
      case 'bigint':
        return 'BIGINT';
      case 'float':
        return 'DOUBLE';
      case 'decimal':
        return `DECIMAL(${col.precision ?? 10}, ${col.scale ?? 2})`;
      case 'boolean':
        return 'TINYINT(1)';
      case 'date':
        return 'DATE';
      case 'datetime':
        return 'DATETIME';
      case 'timestamp':
        return 'TIMESTAMP';
      case 'json':
        return 'JSON';
      case 'text':
        return 'TEXT';
      case 'blob':
        return 'BLOB';
      case 'uuid':
        return 'VARCHAR(36)';
      case 'enum':
        if (col.enumValues && col.enumValues.length > 0) {
          return `ENUM(${col.enumValues.map(v => `'${v}'`).join(', ')})`;
        }
        return 'TEXT';
      default: {
        const _: never = col.type;
        return 'TEXT';
      }
    }
  }

  supportsReturning(): boolean {
    return false;
  }

  supportsFullOuterJoin(): boolean {
    return false;
  }

  supportsUpsert(): boolean {
    return true;
  }

  upsert(table: string, dataCols: string[], _conflictColumns: string[], updateColumns: string[]): string {
    const quotedTable = this.quoteIdentifier(table);
    const quotedData = dataCols.map(c => this.quoteIdentifier(c));
    const updates = updateColumns.map(c => {
      const q = this.quoteIdentifier(c);
      return `${q} = VALUES(${q})`;
    });
    const placeholders = dataCols.map(() => '?');

    return (
      `INSERT INTO ${quotedTable} (${quotedData.join(', ')}) ` +
      `VALUES (${placeholders.join(', ')}) ` +
      `ON DUPLICATE KEY UPDATE ${updates.join(', ')}`
    );
  }

  autoIncrementSyntax(_colName: string, _type: 'integer' | 'bigint'): string {
    return 'AUTO_INCREMENT';
  }

  limitOffset(limit?: number, offset?: number): string {
    const parts: string[] = [];
    if (limit !== undefined) parts.push(`LIMIT ${limit}`);
    if (offset !== undefined) parts.push(`OFFSET ${offset}`);
    return parts.join(' ');
  }

  now(): string {
    return 'NOW()';
  }
}

// ---------------------------------------------------------------------------
// SQLite Dialect
// ---------------------------------------------------------------------------

export class SQLiteDialect implements Dialect {
  readonly name: DialectType = 'sqlite';

  quoteIdentifier(name: string): string {
    return name
      .split('.')
      .map(part => `"${part.replace(/"/g, '""')}"`)
      .join('.');
  }

  placeholder(_index: number): string {
    return '?';
  }

  columnType(col: ColumnDefinition): string {
    return baseColumnType(col, 'VARCHAR', 'INTEGER', 'INTEGER');
  }

  supportsReturning(): boolean {
    // SQLite >= 3.35.0 supports RETURNING, but we keep it conservative
    return false;
  }

  supportsFullOuterJoin(): boolean {
    // SQLite >= 3.39.0 supports FULL OUTER JOIN
    return false;
  }

  supportsUpsert(): boolean {
    return true;
  }

  upsert(table: string, dataCols: string[], conflictColumns: string[], updateColumns: string[]): string {
    const quotedTable = this.quoteIdentifier(table);
    const quotedData = dataCols.map(c => this.quoteIdentifier(c));
    const quotedConflict = conflictColumns.map(c => this.quoteIdentifier(c));
    const updates = updateColumns.map(c => {
      const q = this.quoteIdentifier(c);
      return `${q} = excluded.${q}`;
    });
    const placeholders = dataCols.map(() => '?');

    return (
      `INSERT INTO ${quotedTable} (${quotedData.join(', ')}) ` +
      `VALUES (${placeholders.join(', ')}) ` +
      `ON CONFLICT(${quotedConflict.join(', ')}) ` +
      `DO UPDATE SET ${updates.join(', ')}`
    );
  }

  autoIncrementSyntax(_colName: string, _type: 'integer' | 'bigint'): string {
    return 'AUTOINCREMENT';
  }

  limitOffset(limit?: number, offset?: number): string {
    const parts: string[] = [];
    if (limit !== undefined) parts.push(`LIMIT ${limit}`);
    if (offset !== undefined) parts.push(`OFFSET ${offset}`);
    return parts.join(' ');
  }

  now(): string {
    return "datetime('now')";
  }
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export function createDialect(type: DialectType): Dialect {
  switch (type) {
    case 'postgres':
      return new PostgresDialect();
    case 'mysql':
      return new MySQLDialect();
    case 'sqlite':
      return new SQLiteDialect();
    default: {
      const _: never = type;
      throw new Error(`Unknown dialect: ${String(type)}`);
    }
  }
}
