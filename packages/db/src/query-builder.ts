/**
 * @stardust/db - SQL Query Builder
 *
 * Chainable query builder supporting SELECT, INSERT, UPDATE, DELETE with
 * full parameterized binding to prevent SQL injection.
 */

import type {
  CompiledQuery,
  DatabaseAdapter,
  JoinClause,
  JoinType,
  OrderClause,
  OrderDirection,
  QueryResult,
  WhereClause,
} from './types.js';

// ---------------------------------------------------------------------------
// Raw expression
// ---------------------------------------------------------------------------

export class RawExpression {
  constructor(
    public readonly sql: string,
    public readonly params: unknown[] = [],
  ) {}
}

/** Create a raw SQL expression (bypass parameterization). */
export function raw(sql: string, ...params: unknown[]): RawExpression {
  return new RawExpression(sql, params);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function quoteIdentifier(name: string): string {
  if (name === '*') return '*';
  // If already quoted or contains spaces, return as-is
  if (name.startsWith('"') || name.startsWith('`')) return name;
  // schema.table or table.column — quote each part
  return name
    .split('.')
    .map(p => (p === '*' ? '*' : `"${p.replace(/"/g, '""')}"`))
    .join('.');
}

function isRaw(v: unknown): v is RawExpression {
  return v instanceof RawExpression;
}

// ---------------------------------------------------------------------------
// QueryBuilder
// ---------------------------------------------------------------------------

export class QueryBuilder {
  private _type: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE' = 'SELECT';
  private _table = '';
  private _alias = '';
  private _columns: Array<string | RawExpression> = [];
  private _joins: JoinClause[] = [];
  private _wheres: WhereClause[] = [];
  private _havings: WhereClause[] = [];
  private _orderBys: OrderClause[] = [];
  private _groupBys: string[] = [];
  private _limit: number | undefined;
  private _offset: number | undefined;
  private _distinct = false;
  private _insertData: Record<string, unknown>[] = [];
  private _updateData: Record<string, unknown> = {};
  private _returning: string[] = [];
  private _params: unknown[] = [];
  private _subqueries: Map<string, QueryBuilder> = new Map();

  private _adapter: DatabaseAdapter | null = null;

  constructor(adapter?: DatabaseAdapter) {
    this._adapter = adapter ?? null;
  }

  // ---------------------------------------------------------------------------
  // FROM / SELECT
  // ---------------------------------------------------------------------------

  from(table: string, alias?: string): this {
    this._table = table;
    if (alias) this._alias = alias;
    return this;
  }

  select(...columns: Array<string | RawExpression>): this {
    this._type = 'SELECT';
    if (columns.length === 0) {
      this._columns = ['*'];
    } else {
      this._columns = columns;
    }
    return this;
  }

  addSelect(...columns: Array<string | RawExpression>): this {
    this._columns.push(...columns);
    return this;
  }

  distinct(): this {
    this._distinct = true;
    return this;
  }

  // ---------------------------------------------------------------------------
  // Aggregates
  // ---------------------------------------------------------------------------

  count(column = '*', alias?: string): this {
    const expr = `COUNT(${column === '*' ? '*' : quoteIdentifier(column)})`;
    this._columns = [alias ? raw(`${expr} AS ${quoteIdentifier(alias)}`) : raw(expr)];
    return this;
  }

  sum(column: string, alias?: string): this {
    const expr = `SUM(${quoteIdentifier(column)})`;
    this._columns = [alias ? raw(`${expr} AS ${quoteIdentifier(alias)}`) : raw(expr)];
    return this;
  }

  avg(column: string, alias?: string): this {
    const expr = `AVG(${quoteIdentifier(column)})`;
    this._columns = [alias ? raw(`${expr} AS ${quoteIdentifier(alias)}`) : raw(expr)];
    return this;
  }

  min(column: string, alias?: string): this {
    const expr = `MIN(${quoteIdentifier(column)})`;
    this._columns = [alias ? raw(`${expr} AS ${quoteIdentifier(alias)}`) : raw(expr)];
    return this;
  }

  max(column: string, alias?: string): this {
    const expr = `MAX(${quoteIdentifier(column)})`;
    this._columns = [alias ? raw(`${expr} AS ${quoteIdentifier(alias)}`) : raw(expr)];
    return this;
  }

  // ---------------------------------------------------------------------------
  // JOINs
  // ---------------------------------------------------------------------------

  join(table: string, condition: string): this {
    return this._addJoin('INNER', table, condition);
  }

  leftJoin(table: string, condition: string): this {
    return this._addJoin('LEFT', table, condition);
  }

  rightJoin(table: string, condition: string): this {
    return this._addJoin('RIGHT', table, condition);
  }

  fullJoin(table: string, condition: string): this {
    return this._addJoin('FULL', table, condition);
  }

  private _addJoin(type: JoinType, table: string, on: string): this {
    this._joins.push({ type, table, on });
    return this;
  }

  // ---------------------------------------------------------------------------
  // WHERE
  // ---------------------------------------------------------------------------

  where(conditionOrColumn: string | Record<string, unknown>, value?: unknown): this {
    return this._addWhere('AND', conditionOrColumn, value);
  }

  orWhere(conditionOrColumn: string | Record<string, unknown>, value?: unknown): this {
    return this._addWhere('OR', conditionOrColumn, value);
  }

  andWhere(conditionOrColumn: string | Record<string, unknown>, value?: unknown): this {
    return this._addWhere('AND', conditionOrColumn, value);
  }

  whereRaw(sql: string, params: unknown[] = []): this {
    this._wheres.push({ connector: 'AND', sql, params });
    return this;
  }

  orWhereRaw(sql: string, params: unknown[] = []): this {
    this._wheres.push({ connector: 'OR', sql, params });
    return this;
  }

  whereIn(column: string, values: unknown[]): this {
    if (values.length === 0) {
      // WHERE 1=0 — always false
      this._wheres.push({ connector: 'AND', sql: '1 = 0', params: [] });
      return this;
    }
    const placeholders = values.map(() => '?').join(', ');
    this._wheres.push({
      connector: 'AND',
      sql: `${quoteIdentifier(column)} IN (${placeholders})`,
      params: values,
    });
    return this;
  }

  whereNotIn(column: string, values: unknown[]): this {
    if (values.length === 0) {
      // WHERE 1=1 — always true (nothing to exclude)
      this._wheres.push({ connector: 'AND', sql: '1 = 1', params: [] });
      return this;
    }
    const placeholders = values.map(() => '?').join(', ');
    this._wheres.push({
      connector: 'AND',
      sql: `${quoteIdentifier(column)} NOT IN (${placeholders})`,
      params: values,
    });
    return this;
  }

  whereNull(column: string): this {
    this._wheres.push({
      connector: 'AND',
      sql: `${quoteIdentifier(column)} IS NULL`,
      params: [],
    });
    return this;
  }

  whereNotNull(column: string): this {
    this._wheres.push({
      connector: 'AND',
      sql: `${quoteIdentifier(column)} IS NOT NULL`,
      params: [],
    });
    return this;
  }

  whereBetween(column: string, min: unknown, max: unknown): this {
    this._wheres.push({
      connector: 'AND',
      sql: `${quoteIdentifier(column)} BETWEEN ? AND ?`,
      params: [min, max],
    });
    return this;
  }

  whereNotBetween(column: string, min: unknown, max: unknown): this {
    this._wheres.push({
      connector: 'AND',
      sql: `${quoteIdentifier(column)} NOT BETWEEN ? AND ?`,
      params: [min, max],
    });
    return this;
  }

  whereLike(column: string, pattern: string): this {
    this._wheres.push({
      connector: 'AND',
      sql: `${quoteIdentifier(column)} LIKE ?`,
      params: [pattern],
    });
    return this;
  }

  whereNotLike(column: string, pattern: string): this {
    this._wheres.push({
      connector: 'AND',
      sql: `${quoteIdentifier(column)} NOT LIKE ?`,
      params: [pattern],
    });
    return this;
  }

  /** WHERE with a subquery: WHERE column IN (SELECT ...) */
  whereInSubquery(column: string, subquery: QueryBuilder): this {
    const compiled = subquery.toSQL();
    this._wheres.push({
      connector: 'AND',
      sql: `${quoteIdentifier(column)} IN (${compiled.sql})`,
      params: compiled.params,
    });
    return this;
  }

  private _addWhere(
    connector: 'AND' | 'OR',
    conditionOrColumn: string | Record<string, unknown>,
    value?: unknown,
  ): this {
    if (typeof conditionOrColumn === 'object' && conditionOrColumn !== null) {
      // Object form: { col: value, col2: value2 }
      for (const [col, val] of Object.entries(conditionOrColumn)) {
        if (val === null || val === undefined) {
          this._wheres.push({ connector, sql: `${quoteIdentifier(col)} IS NULL`, params: [] });
        } else {
          this._wheres.push({ connector, sql: `${quoteIdentifier(col)} = ?`, params: [val] });
        }
      }
    } else if (value !== undefined) {
      // Column + value form: .where('id', 42)
      if (value === null) {
        this._wheres.push({ connector, sql: `${quoteIdentifier(conditionOrColumn)} IS NULL`, params: [] });
      } else {
        this._wheres.push({ connector, sql: `${quoteIdentifier(conditionOrColumn)} = ?`, params: [value] });
      }
    } else {
      // Raw condition string: .where('age > ?')  — user supplies params via whereRaw
      this._wheres.push({ connector, sql: conditionOrColumn, params: [] });
    }
    return this;
  }

  // ---------------------------------------------------------------------------
  // GROUP BY / HAVING
  // ---------------------------------------------------------------------------

  groupBy(...columns: string[]): this {
    this._groupBys.push(...columns.map(quoteIdentifier));
    return this;
  }

  having(condition: string, ...params: unknown[]): this {
    this._havings.push({ connector: 'AND', sql: condition, params });
    return this;
  }

  orHaving(condition: string, ...params: unknown[]): this {
    this._havings.push({ connector: 'OR', sql: condition, params });
    return this;
  }

  // ---------------------------------------------------------------------------
  // ORDER BY / LIMIT / OFFSET
  // ---------------------------------------------------------------------------

  orderBy(column: string, direction: OrderDirection = 'ASC'): this {
    this._orderBys.push({ column: quoteIdentifier(column), direction });
    return this;
  }

  orderByRaw(sql: string): this {
    this._orderBys.push({ column: sql, direction: 'ASC' });
    // Mark as raw so toSQL skips the direction
    (this._orderBys[this._orderBys.length - 1] as OrderClause & { _raw?: boolean })._raw = true;
    return this;
  }

  limit(n: number): this {
    this._limit = n;
    return this;
  }

  offset(n: number): this {
    this._offset = n;
    return this;
  }

  // ---------------------------------------------------------------------------
  // INSERT
  // ---------------------------------------------------------------------------

  insert(table: string, data: Record<string, unknown> | Record<string, unknown>[]): this {
    this._type = 'INSERT';
    this._table = table;
    this._insertData = Array.isArray(data) ? data : [data];
    return this;
  }

  returning(...columns: string[]): this {
    this._returning = columns;
    return this;
  }

  // ---------------------------------------------------------------------------
  // UPDATE
  // ---------------------------------------------------------------------------

  update(table: string, data: Record<string, unknown>): this {
    this._type = 'UPDATE';
    this._table = table;
    this._updateData = data;
    return this;
  }

  // ---------------------------------------------------------------------------
  // DELETE
  // ---------------------------------------------------------------------------

  delete(table?: string): this {
    this._type = 'DELETE';
    if (table) this._table = table;
    return this;
  }

  // ---------------------------------------------------------------------------
  // Compile
  // ---------------------------------------------------------------------------

  toSQL(): CompiledQuery {
    switch (this._type) {
      case 'SELECT':
        return this._buildSelect();
      case 'INSERT':
        return this._buildInsert();
      case 'UPDATE':
        return this._buildUpdate();
      case 'DELETE':
        return this._buildDelete();
    }
  }

  private _buildSelect(): CompiledQuery {
    const params: unknown[] = [];

    // SELECT [DISTINCT] columns
    const cols = this._columns.length > 0 ? this._columns : ['*'];
    const colParts = cols.map(c => {
      if (isRaw(c)) {
        params.push(...c.params);
        return c.sql;
      }
      return quoteIdentifier(c);
    });
    let sql = `SELECT${this._distinct ? ' DISTINCT' : ''} ${colParts.join(', ')}`;

    // FROM
    if (this._table) {
      const tableRef = this._alias
        ? `${quoteIdentifier(this._table)} AS ${quoteIdentifier(this._alias)}`
        : quoteIdentifier(this._table);
      sql += ` FROM ${tableRef}`;
    }

    // JOINs
    for (const j of this._joins) {
      const joinType = j.type === 'INNER' ? 'INNER JOIN'
        : j.type === 'LEFT' ? 'LEFT JOIN'
        : j.type === 'RIGHT' ? 'RIGHT JOIN'
        : 'FULL OUTER JOIN';
      sql += ` ${joinType} ${quoteIdentifier(j.table)} ON ${j.on}`;
    }

    // WHERE
    const { sql: whereSql, params: whereParams } = this._buildWhere(this._wheres);
    if (whereSql) {
      sql += ` WHERE ${whereSql}`;
      params.push(...whereParams);
    }

    // GROUP BY
    if (this._groupBys.length > 0) {
      sql += ` GROUP BY ${this._groupBys.join(', ')}`;
    }

    // HAVING
    const { sql: havingSql, params: havingParams } = this._buildWhere(this._havings);
    if (havingSql) {
      sql += ` HAVING ${havingSql}`;
      params.push(...havingParams);
    }

    // ORDER BY
    if (this._orderBys.length > 0) {
      const orders = this._orderBys.map(o => {
        if ((o as OrderClause & { _raw?: boolean })._raw) return o.column;
        return `${o.column} ${o.direction}`;
      });
      sql += ` ORDER BY ${orders.join(', ')}`;
    }

    // LIMIT / OFFSET
    if (this._limit !== undefined) sql += ` LIMIT ${this._limit}`;
    if (this._offset !== undefined) sql += ` OFFSET ${this._offset}`;

    return { sql, params };
  }

  private _buildInsert(): CompiledQuery {
    if (this._insertData.length === 0) {
      throw new Error('INSERT requires at least one row of data');
    }

    const params: unknown[] = [];
    const columns = Object.keys(this._insertData[0]);
    const quotedCols = columns.map(quoteIdentifier);
    const table = quoteIdentifier(this._table);

    const valueSets = this._insertData.map(row => {
      const placeholders = columns.map(col => {
        const val = row[col];
        if (isRaw(val)) {
          params.push(...(val as RawExpression).params);
          return (val as RawExpression).sql;
        }
        params.push(val);
        return '?';
      });
      return `(${placeholders.join(', ')})`;
    });

    let sql = `INSERT INTO ${table} (${quotedCols.join(', ')}) VALUES ${valueSets.join(', ')}`;

    if (this._returning.length > 0) {
      sql += ` RETURNING ${this._returning.map(quoteIdentifier).join(', ')}`;
    }

    return { sql, params };
  }

  private _buildUpdate(): CompiledQuery {
    if (Object.keys(this._updateData).length === 0) {
      throw new Error('UPDATE requires at least one column to set');
    }

    const params: unknown[] = [];
    const table = quoteIdentifier(this._table);

    const setClauses = Object.entries(this._updateData).map(([col, val]) => {
      if (isRaw(val)) {
        params.push(...(val as RawExpression).params);
        return `${quoteIdentifier(col)} = ${(val as RawExpression).sql}`;
      }
      params.push(val);
      return `${quoteIdentifier(col)} = ?`;
    });

    let sql = `UPDATE ${table} SET ${setClauses.join(', ')}`;

    const { sql: whereSql, params: whereParams } = this._buildWhere(this._wheres);
    if (whereSql) {
      sql += ` WHERE ${whereSql}`;
      params.push(...whereParams);
    }

    if (this._returning.length > 0) {
      sql += ` RETURNING ${this._returning.map(quoteIdentifier).join(', ')}`;
    }

    return { sql, params };
  }

  private _buildDelete(): CompiledQuery {
    const params: unknown[] = [];
    const table = quoteIdentifier(this._table);
    let sql = `DELETE FROM ${table}`;

    const { sql: whereSql, params: whereParams } = this._buildWhere(this._wheres);
    if (whereSql) {
      sql += ` WHERE ${whereSql}`;
      params.push(...whereParams);
    }

    if (this._returning.length > 0) {
      sql += ` RETURNING ${this._returning.map(quoteIdentifier).join(', ')}`;
    }

    return { sql, params };
  }

  private _buildWhere(clauses: WhereClause[]): { sql: string; params: unknown[] } {
    if (clauses.length === 0) return { sql: '', params: [] };

    const params: unknown[] = [];
    let sql = '';

    clauses.forEach((clause, i) => {
      if (i > 0) sql += ` ${clause.connector} `;
      sql += clause.sql;
      params.push(...clause.params);
    });

    return { sql, params };
  }

  // ---------------------------------------------------------------------------
  // Execute
  // ---------------------------------------------------------------------------

  async execute<T = Record<string, unknown>>(): Promise<QueryResult<T>> {
    if (!this._adapter) {
      throw new Error('No adapter attached to QueryBuilder. Use db.query() or pass adapter to constructor.');
    }
    const { sql, params } = this.toSQL();
    return this._adapter.query<T>(sql, params);
  }

  // ---------------------------------------------------------------------------
  // Clone
  // ---------------------------------------------------------------------------

  clone(): QueryBuilder {
    const copy = new QueryBuilder(this._adapter ?? undefined);
    copy._type = this._type;
    copy._table = this._table;
    copy._alias = this._alias;
    copy._columns = [...this._columns];
    copy._joins = [...this._joins];
    copy._wheres = [...this._wheres];
    copy._havings = [...this._havings];
    copy._orderBys = [...this._orderBys];
    copy._groupBys = [...this._groupBys];
    copy._limit = this._limit;
    copy._offset = this._offset;
    copy._distinct = this._distinct;
    copy._insertData = this._insertData.map(r => ({ ...r }));
    copy._updateData = { ...this._updateData };
    copy._returning = [...this._returning];
    return copy;
  }

  // ---------------------------------------------------------------------------
  // Subquery helper
  // ---------------------------------------------------------------------------

  /** Use this query builder as a subquery with an alias. */
  as(alias: string): { sql: string; params: unknown[] } {
    const compiled = this.toSQL();
    return {
      sql: `(${compiled.sql}) AS ${quoteIdentifier(alias)}`,
      params: compiled.params,
    };
  }
}

// ---------------------------------------------------------------------------
// Factory function
// ---------------------------------------------------------------------------

export function createQueryBuilder(adapter?: DatabaseAdapter): QueryBuilder {
  return new QueryBuilder(adapter);
}
