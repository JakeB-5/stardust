/**
 * @stardust/db - Schema / DDL Builder
 *
 * Provides a fluent API for generating Data Definition Language (DDL) SQL
 * for creating, altering, and dropping tables and indexes.
 * Dialect-aware: generates correct SQL for PostgreSQL, MySQL, and SQLite.
 */

import type {
  ColumnDefinition,
  ColumnType,
  DatabaseAdapter,
  ExecuteResult,
  ForeignKeyDefinition,
  IndexDefinition,
} from './types.js';
import type { Dialect } from './dialect.js';
import { createDialect } from './dialect.js';

// ---------------------------------------------------------------------------
// ColumnBuilder
// ---------------------------------------------------------------------------

export class ColumnBuilder {
  private _def: ColumnDefinition;

  constructor(name: string, type: ColumnType) {
    this._def = { name, type };
  }

  primary(): this {
    this._def.primary = true;
    return this;
  }

  autoIncrement(): this {
    this._def.autoIncrement = true;
    return this;
  }

  unique(): this {
    this._def.unique = true;
    return this;
  }

  notNull(): this {
    this._def.notNull = true;
    return this;
  }

  nullable(): this {
    this._def.notNull = false;
    return this;
  }

  default(value: unknown): this {
    this._def.defaultValue = value;
    return this;
  }

  references(table: string, column: string, options?: Omit<ForeignKeyDefinition, 'table' | 'column'>): this {
    this._def.references = { table, column, ...options };
    return this;
  }

  index(): this {
    this._def.index = true;
    return this;
  }

  length(n: number): this {
    this._def.length = n;
    return this;
  }

  precision(p: number, s?: number): this {
    this._def.precision = p;
    if (s !== undefined) this._def.scale = s;
    return this;
  }

  comment(text: string): this {
    this._def.comment = text;
    return this;
  }

  build(): ColumnDefinition {
    return { ...this._def };
  }
}

// ---------------------------------------------------------------------------
// TableBlueprint (callback target)
// ---------------------------------------------------------------------------

export class TableBlueprint {
  private _columns: ColumnBuilder[] = [];
  private _indexes: IndexDefinition[] = [];
  readonly tableName: string;

  constructor(tableName: string) {
    this.tableName = tableName;
  }

  // Column types
  string(name: string, length = 255): ColumnBuilder {
    return this._col(name, 'string').length(length);
  }

  integer(name: string): ColumnBuilder {
    return this._col(name, 'integer');
  }

  bigint(name: string): ColumnBuilder {
    return this._col(name, 'bigint');
  }

  float(name: string): ColumnBuilder {
    return this._col(name, 'float');
  }

  decimal(name: string, precision = 10, scale = 2): ColumnBuilder {
    return this._col(name, 'decimal').precision(precision, scale);
  }

  boolean(name: string): ColumnBuilder {
    return this._col(name, 'boolean');
  }

  date(name: string): ColumnBuilder {
    return this._col(name, 'date');
  }

  datetime(name: string): ColumnBuilder {
    return this._col(name, 'datetime');
  }

  timestamp(name: string): ColumnBuilder {
    return this._col(name, 'timestamp');
  }

  json(name: string): ColumnBuilder {
    return this._col(name, 'json');
  }

  text(name: string): ColumnBuilder {
    return this._col(name, 'text');
  }

  blob(name: string): ColumnBuilder {
    return this._col(name, 'blob');
  }

  uuid(name: string): ColumnBuilder {
    return this._col(name, 'uuid');
  }

  enum(name: string, values: string[]): ColumnBuilder {
    const builder = this._col(name, 'enum');
    builder.build(); // triggers internal state
    // Set enumValues on the def directly via the builder reference
    (builder as unknown as { _def: ColumnDefinition })._def.enumValues = values;
    return builder;
  }

  /** Convenience: integer primary key (id) */
  increments(name = 'id'): ColumnBuilder {
    return this._col(name, 'integer').primary().autoIncrement().notNull();
  }

  /** Convenience: bigint primary key */
  bigIncrements(name = 'id'): ColumnBuilder {
    return this._col(name, 'bigint').primary().autoIncrement().notNull();
  }

  /** Convenience: UUID primary key */
  uuidPrimary(name = 'id'): ColumnBuilder {
    return this._col(name, 'uuid').primary().notNull();
  }

  /** Convenience: createdAt + updatedAt timestamps */
  timestamps(): void {
    this._col('created_at', 'timestamp').notNull().default(raw => 'CURRENT_TIMESTAMP');
    this._col('updated_at', 'timestamp').notNull().default(raw => 'CURRENT_TIMESTAMP');
  }

  /** Convenience: deletedAt soft-delete timestamp */
  softDeletes(name = 'deleted_at'): ColumnBuilder {
    return this._col(name, 'timestamp').nullable();
  }

  index(columns: string[], name?: string, unique = false): void {
    this._indexes.push({
      name: name ?? `idx_${this.tableName}_${columns.join('_')}`,
      table: this.tableName,
      columns,
      unique,
    });
  }

  uniqueIndex(columns: string[], name?: string): void {
    this.index(columns, name ?? `uq_${this.tableName}_${columns.join('_')}`, true);
  }

  getColumns(): ColumnDefinition[] {
    return this._columns.map(c => c.build());
  }

  getIndexes(): IndexDefinition[] {
    return [...this._indexes];
  }

  private _col(name: string, type: ColumnType): ColumnBuilder {
    const builder = new ColumnBuilder(name, type);
    this._columns.push(builder);
    return builder;
  }
}

// ---------------------------------------------------------------------------
// AlterBlueprint
// ---------------------------------------------------------------------------

export interface AlterOperation {
  type: 'ADD' | 'DROP' | 'RENAME' | 'MODIFY';
  column?: ColumnDefinition;
  oldName?: string;
  newName?: string;
}

export class AlterBlueprint {
  readonly tableName: string;
  private _operations: AlterOperation[] = [];

  constructor(tableName: string) {
    this.tableName = tableName;
  }

  addColumn(
    name: string,
    type: ColumnType,
    cb?: (col: ColumnBuilder) => void,
  ): this {
    const builder = new ColumnBuilder(name, type);
    if (cb) cb(builder);
    this._operations.push({ type: 'ADD', column: builder.build() });
    return this;
  }

  dropColumn(name: string): this {
    this._operations.push({ type: 'DROP', oldName: name });
    return this;
  }

  renameColumn(oldName: string, newName: string): this {
    this._operations.push({ type: 'RENAME', oldName, newName });
    return this;
  }

  modifyColumn(
    name: string,
    type: ColumnType,
    cb?: (col: ColumnBuilder) => void,
  ): this {
    const builder = new ColumnBuilder(name, type);
    if (cb) cb(builder);
    this._operations.push({ type: 'MODIFY', column: builder.build() });
    return this;
  }

  getOperations(): AlterOperation[] {
    return [...this._operations];
  }
}

// ---------------------------------------------------------------------------
// SchemaBuilder
// ---------------------------------------------------------------------------

export class SchemaBuilder {
  private readonly dialect: Dialect;
  private readonly adapter: DatabaseAdapter | null;

  constructor(dialectOrAdapter?: Dialect | DatabaseAdapter | 'postgres' | 'mysql' | 'sqlite') {
    if (!dialectOrAdapter) {
      this.dialect = createDialect('sqlite');
      this.adapter = null;
    } else if (typeof dialectOrAdapter === 'string') {
      this.dialect = createDialect(dialectOrAdapter);
      this.adapter = null;
    } else if ('name' in dialectOrAdapter && typeof (dialectOrAdapter as Dialect).quoteIdentifier === 'function') {
      this.dialect = dialectOrAdapter as Dialect;
      this.adapter = null;
    } else {
      const adp = dialectOrAdapter as DatabaseAdapter;
      this.dialect = createDialect(adp.dialect);
      this.adapter = adp;
    }
  }

  // ---------------------------------------------------------------------------
  // CREATE TABLE
  // ---------------------------------------------------------------------------

  createTable(name: string, callback: (t: TableBlueprint) => void): { sql: string[]; run: () => Promise<ExecuteResult[]> } {
    const blueprint = new TableBlueprint(name);
    callback(blueprint);

    const columns = blueprint.getColumns();
    const indexes = blueprint.getIndexes();
    const sqls = this._buildCreateTable(name, columns, indexes);

    return {
      sql: sqls,
      run: async () => {
        if (!this.adapter) throw new Error('No adapter provided to SchemaBuilder');
        const results: ExecuteResult[] = [];
        for (const s of sqls) {
          results.push(await this.adapter.execute(s));
        }
        return results;
      },
    };
  }

  createTableIfNotExists(name: string, callback: (t: TableBlueprint) => void): { sql: string[]; run: () => Promise<ExecuteResult[]> } {
    const blueprint = new TableBlueprint(name);
    callback(blueprint);

    const columns = blueprint.getColumns();
    const indexes = blueprint.getIndexes();
    const sqls = this._buildCreateTable(name, columns, indexes, true);

    return {
      sql: sqls,
      run: async () => {
        if (!this.adapter) throw new Error('No adapter provided to SchemaBuilder');
        const results: ExecuteResult[] = [];
        for (const s of sqls) {
          results.push(await this.adapter.execute(s));
        }
        return results;
      },
    };
  }

  // ---------------------------------------------------------------------------
  // ALTER TABLE
  // ---------------------------------------------------------------------------

  alterTable(name: string, callback: (t: AlterBlueprint) => void): { sql: string[]; run: () => Promise<ExecuteResult[]> } {
    const blueprint = new AlterBlueprint(name);
    callback(blueprint);

    const sqls = this._buildAlterTable(name, blueprint.getOperations());

    return {
      sql: sqls,
      run: async () => {
        if (!this.adapter) throw new Error('No adapter provided to SchemaBuilder');
        const results: ExecuteResult[] = [];
        for (const s of sqls) {
          results.push(await this.adapter.execute(s));
        }
        return results;
      },
    };
  }

  // ---------------------------------------------------------------------------
  // DROP TABLE
  // ---------------------------------------------------------------------------

  dropTable(name: string): { sql: string; run: () => Promise<ExecuteResult> } {
    const sql = `DROP TABLE ${this.dialect.quoteIdentifier(name)}`;
    return {
      sql,
      run: async () => {
        if (!this.adapter) throw new Error('No adapter provided to SchemaBuilder');
        return this.adapter.execute(sql);
      },
    };
  }

  dropTableIfExists(name: string): { sql: string; run: () => Promise<ExecuteResult> } {
    const sql = `DROP TABLE IF EXISTS ${this.dialect.quoteIdentifier(name)}`;
    return {
      sql,
      run: async () => {
        if (!this.adapter) throw new Error('No adapter provided to SchemaBuilder');
        return this.adapter.execute(sql);
      },
    };
  }

  renameTable(oldName: string, newName: string): { sql: string; run: () => Promise<ExecuteResult> } {
    let sql: string;
    if (this.dialect.name === 'sqlite') {
      sql = `ALTER TABLE ${this.dialect.quoteIdentifier(oldName)} RENAME TO ${this.dialect.quoteIdentifier(newName)}`;
    } else if (this.dialect.name === 'mysql') {
      sql = `RENAME TABLE ${this.dialect.quoteIdentifier(oldName)} TO ${this.dialect.quoteIdentifier(newName)}`;
    } else {
      sql = `ALTER TABLE ${this.dialect.quoteIdentifier(oldName)} RENAME TO ${this.dialect.quoteIdentifier(newName)}`;
    }

    return {
      sql,
      run: async () => {
        if (!this.adapter) throw new Error('No adapter provided to SchemaBuilder');
        return this.adapter.execute(sql);
      },
    };
  }

  // ---------------------------------------------------------------------------
  // INDEXES
  // ---------------------------------------------------------------------------

  createIndex(
    name: string,
    table: string,
    columns: string[],
    unique = false,
  ): { sql: string; run: () => Promise<ExecuteResult> } {
    const q = this.dialect.quoteIdentifier.bind(this.dialect);
    const keyword = unique ? 'UNIQUE INDEX' : 'INDEX';
    const sql = `CREATE ${keyword} ${q(name)} ON ${q(table)} (${columns.map(q).join(', ')})`;
    return {
      sql,
      run: async () => {
        if (!this.adapter) throw new Error('No adapter provided to SchemaBuilder');
        return this.adapter.execute(sql);
      },
    };
  }

  dropIndex(name: string, table?: string): { sql: string; run: () => Promise<ExecuteResult> } {
    let sql: string;
    if (this.dialect.name === 'mysql' && table) {
      sql = `DROP INDEX ${this.dialect.quoteIdentifier(name)} ON ${this.dialect.quoteIdentifier(table)}`;
    } else {
      sql = `DROP INDEX ${this.dialect.quoteIdentifier(name)}`;
    }
    return {
      sql,
      run: async () => {
        if (!this.adapter) throw new Error('No adapter provided to SchemaBuilder');
        return this.adapter.execute(sql);
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Private build helpers
  // ---------------------------------------------------------------------------

  private _buildCreateTable(
    name: string,
    columns: ColumnDefinition[],
    indexes: IndexDefinition[],
    ifNotExists = false,
  ): string[] {
    const q = this.dialect.quoteIdentifier.bind(this.dialect);
    const d = this.dialect;

    const columnDefs: string[] = [];
    const foreignKeys: string[] = [];
    const primaryKeys: string[] = [];
    const uniqueConstraints: string[] = [];

    for (const col of columns) {
      const parts: string[] = [q(col.name)];

      // Type
      if (col.autoIncrement && (d.name === 'postgres')) {
        // Serial type already includes auto-increment
        parts.push(d.columnType(col));
      } else {
        parts.push(d.columnType(col));
      }

      // NOT NULL
      if (col.notNull) parts.push('NOT NULL');

      // DEFAULT
      if (col.defaultValue !== undefined) {
        if (typeof col.defaultValue === 'string') {
          parts.push(`DEFAULT '${col.defaultValue}'`);
        } else if (col.defaultValue === null) {
          parts.push('DEFAULT NULL');
        } else if (typeof col.defaultValue === 'boolean') {
          if (d.name === 'mysql') {
            parts.push(`DEFAULT ${col.defaultValue ? '1' : '0'}`);
          } else {
            parts.push(`DEFAULT ${col.defaultValue}`);
          }
        } else {
          parts.push(`DEFAULT ${col.defaultValue}`);
        }
      }

      // AUTO_INCREMENT (MySQL/SQLite)
      if (col.autoIncrement && d.name !== 'postgres') {
        parts.push(d.autoIncrementSyntax(col.name, col.type === 'bigint' ? 'bigint' : 'integer'));
      }

      // UNIQUE (inline)
      if (col.unique && !col.primary) {
        parts.push('UNIQUE');
      }

      columnDefs.push(parts.join(' '));

      // Collect PKs
      if (col.primary) {
        primaryKeys.push(q(col.name));
      }

      // Foreign keys (table-level for most dialects)
      if (col.references) {
        const ref = col.references;
        let fk = `FOREIGN KEY (${q(col.name)}) REFERENCES ${q(ref.table)} (${q(ref.column)})`;
        if (ref.onDelete) fk += ` ON DELETE ${ref.onDelete}`;
        if (ref.onUpdate) fk += ` ON UPDATE ${ref.onUpdate}`;
        foreignKeys.push(fk);
      }
    }

    // Primary key constraint (multi-column or single)
    if (primaryKeys.length > 0) {
      columnDefs.push(`PRIMARY KEY (${primaryKeys.join(', ')})`);
    }

    // Foreign key constraints
    columnDefs.push(...foreignKeys);

    const ifNotExistsClause = ifNotExists ? 'IF NOT EXISTS ' : '';
    const createSql = `CREATE TABLE ${ifNotExistsClause}${q(name)} (\n  ${columnDefs.join(',\n  ')}\n)`;

    const sqls: string[] = [createSql];

    // Separate CREATE INDEX statements
    for (const idx of indexes) {
      const keyword = idx.unique ? 'UNIQUE INDEX' : 'INDEX';
      sqls.push(
        `CREATE ${keyword} ${q(idx.name)} ON ${q(idx.table)} (${idx.columns.map(q).join(', ')})`,
      );
    }

    // Inline index columns
    for (const col of columns) {
      if (col.index && !col.primary && !col.unique) {
        const idxName = `idx_${name}_${col.name}`;
        sqls.push(`CREATE INDEX ${q(idxName)} ON ${q(name)} (${q(col.name)})`);
      }
    }

    return sqls;
  }

  private _buildAlterTable(name: string, operations: AlterOperation[]): string[] {
    const q = this.dialect.quoteIdentifier.bind(this.dialect);
    const d = this.dialect;
    const sqls: string[] = [];

    for (const op of operations) {
      if (op.type === 'ADD' && op.column) {
        const col = op.column;
        const colSql = [q(col.name), d.columnType(col)];
        if (col.notNull) colSql.push('NOT NULL');
        if (col.defaultValue !== undefined) {
          if (typeof col.defaultValue === 'string') colSql.push(`DEFAULT '${col.defaultValue}'`);
          else colSql.push(`DEFAULT ${col.defaultValue}`);
        }
        sqls.push(`ALTER TABLE ${q(name)} ADD COLUMN ${colSql.join(' ')}`);
      } else if (op.type === 'DROP' && op.oldName) {
        sqls.push(`ALTER TABLE ${q(name)} DROP COLUMN ${q(op.oldName)}`);
      } else if (op.type === 'RENAME' && op.oldName && op.newName) {
        if (d.name === 'sqlite') {
          sqls.push(`ALTER TABLE ${q(name)} RENAME COLUMN ${q(op.oldName)} TO ${q(op.newName)}`);
        } else if (d.name === 'mysql') {
          sqls.push(`ALTER TABLE ${q(name)} RENAME COLUMN ${q(op.oldName)} TO ${q(op.newName)}`);
        } else {
          sqls.push(`ALTER TABLE ${q(name)} RENAME COLUMN ${q(op.oldName)} TO ${q(op.newName)}`);
        }
      } else if (op.type === 'MODIFY' && op.column) {
        const col = op.column;
        const colSql = [q(col.name), d.columnType(col)];
        if (col.notNull) colSql.push('NOT NULL');
        if (d.name === 'mysql') {
          sqls.push(`ALTER TABLE ${q(name)} MODIFY COLUMN ${colSql.join(' ')}`);
        } else {
          sqls.push(`ALTER TABLE ${q(name)} ALTER COLUMN ${q(col.name)} TYPE ${d.columnType(col)}`);
        }
      }
    }

    return sqls;
  }
}
