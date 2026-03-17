/**
 * @stardust/db - In-Memory Adapter
 *
 * A pure-TypeScript in-memory adapter that implements the DatabaseAdapter
 * interface without any native database drivers. Used for unit testing and
 * the @stardust/testing package.
 *
 * Supports: SELECT, INSERT, UPDATE, DELETE, basic WHERE, ORDER BY, LIMIT,
 * OFFSET, JOINs, and simple aggregate functions.
 */

import type {
  DatabaseAdapter,
  DialectType,
  ExecuteResult,
  QueryResult,
} from './types.js';

// ---------------------------------------------------------------------------
// Row type
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;

// ---------------------------------------------------------------------------
// Simple SQL tokenizer / parser helpers
// ---------------------------------------------------------------------------

/** Trim and upper-case the first keyword of a SQL string. */
function statementType(sql: string): string {
  return sql.trimStart().split(/\s+/)[0]?.toUpperCase() ?? '';
}

/** Parse a simple WHERE clause into a predicate function. */
function parseWhere(
  whereClause: string,
  params: unknown[],
  paramOffset: number,
): (row: Row) => boolean {
  // Tokenise individual conditions joined by AND/OR.
  // We support: col = ?, col != ?, col > ?, col < ?, col >= ?, col <= ?,
  // col IS NULL, col IS NOT NULL, col LIKE ?, col IN (?,?,...), col NOT IN (?,?,...)
  // col BETWEEN ? AND ?
  // Multi-condition with AND / OR (left-to-right, no precedence grouping)

  const trimmed = whereClause.trim();
  if (!trimmed) return () => true;

  // Split by AND/OR (simple, case-insensitive) while keeping the connector
  interface CondToken {
    connector: 'AND' | 'OR';
    expr: string;
  }

  const tokens: CondToken[] = [];
  // Regex: split on \bAND\b or \bOR\b
  const parts = trimmed.split(/\b(AND|OR)\b/i);
  let connector: 'AND' | 'OR' = 'AND';
  let localParamIndex = paramOffset;

  for (const part of parts) {
    const upper = part.trim().toUpperCase();
    if (upper === 'AND' || upper === 'OR') {
      connector = upper as 'AND' | 'OR';
    } else if (part.trim()) {
      tokens.push({ connector, expr: part.trim() });
      connector = 'AND'; // reset
    }
  }

  // Build predicate for a single expression
  function buildPred(expr: string): (row: Row) => boolean {
    const up = expr.toUpperCase().trim();

    // IS NULL
    if (/^(\S+)\s+IS\s+NULL$/i.test(expr)) {
      const col = extractColumnName(expr.match(/^(\S+)\s+IS\s+NULL$/i)![1]);
      return (row) => row[col] == null;
    }

    // IS NOT NULL
    if (/^(\S+)\s+IS\s+NOT\s+NULL$/i.test(expr)) {
      const col = extractColumnName(expr.match(/^(\S+)\s+IS\s+NOT\s+NULL$/i)![1]);
      return (row) => row[col] != null;
    }

    // BETWEEN
    const betweenMatch = expr.match(/^(\S+)\s+BETWEEN\s+\?\s+AND\s+\?$/i);
    if (betweenMatch) {
      const col = extractColumnName(betweenMatch[1]);
      const lo = params[localParamIndex++];
      const hi = params[localParamIndex++];
      return (row) => {
        const v = row[col];
        if (v == null) return false;
        return (v as number) >= (lo as number) && (v as number) <= (hi as number);
      };
    }

    // NOT IN
    const notInMatch = expr.match(/^(\S+)\s+NOT\s+IN\s*\(([^)]*)\)$/i);
    if (notInMatch) {
      const col = extractColumnName(notInMatch[1]);
      const placeholders = notInMatch[2].split(',').map(s => s.trim());
      const values = placeholders.map(() => params[localParamIndex++]);
      return (row) => !values.includes(row[col]);
    }

    // IN
    const inMatch = expr.match(/^(\S+)\s+IN\s*\(([^)]*)\)$/i);
    if (inMatch) {
      const col = extractColumnName(inMatch[1]);
      const placeholders = inMatch[2].split(',').map(s => s.trim());
      const values = placeholders.map(() => params[localParamIndex++]);
      return (row) => values.includes(row[col]);
    }

    // LIKE
    const likeMatch = expr.match(/^(\S+)\s+(?:NOT\s+)?LIKE\s+\?$/i);
    if (likeMatch) {
      const notLike = up.includes('NOT LIKE');
      const col = extractColumnName(likeMatch[1]);
      const pattern = params[localParamIndex++] as string;
      const regex = likeToRegex(pattern);
      return (row) => {
        const v = String(row[col] ?? '');
        const matches = regex.test(v);
        return notLike ? !matches : matches;
      };
    }

    // Comparison operators: =, !=, <>, >, <, >=, <=
    const cmpMatch = expr.match(/^(\S+)\s*(=|!=|<>|>=|<=|>|<)\s*\?$/i);
    if (cmpMatch) {
      const col = extractColumnName(cmpMatch[1]);
      const op = cmpMatch[2];
      const val = params[localParamIndex++];
      return (row) => {
        const v = row[col];
        return compareValues(v, op, val);
      };
    }

    // Literal string comparison: col = 'value'
    const litMatch = expr.match(/^(\S+)\s*(=|!=|<>)\s*'([^']*)'$/i);
    if (litMatch) {
      const col = extractColumnName(litMatch[1]);
      const op = litMatch[2];
      const val = litMatch[3];
      return (row) => compareValues(row[col], op, val);
    }

    // Literal numeric comparison: col = 42
    const numLitMatch = expr.match(/^(\S+)\s*(=|!=|<>|>=|<=|>|<)\s*(\d+(?:\.\d+)?)$/i);
    if (numLitMatch) {
      const col = extractColumnName(numLitMatch[1]);
      const op = numLitMatch[2];
      const val = parseFloat(numLitMatch[3]);
      return (row) => compareValues(row[col], op, val);
    }

    // Fallback: always true (unknown expression)
    return () => true;
  }

  function extractColumnName(raw: string): string {
    // Strip quotes and table prefix
    const unquoted = raw.replace(/^["'`]|["'`]$/g, '');
    const parts = unquoted.split('.');
    return parts[parts.length - 1];
  }

  function likeToRegex(pattern: string): RegExp {
    const escaped = pattern
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/%/g, '.*')
      .replace(/_/g, '.');
    return new RegExp(`^${escaped}$`, 'i');
  }

  function compareValues(a: unknown, op: string, b: unknown): boolean {
    if (op === '=' || op === '==') return a == b;
    if (op === '!=' || op === '<>') return a != b;
    if (op === '>') return (a as number) > (b as number);
    if (op === '<') return (a as number) < (b as number);
    if (op === '>=') return (a as number) >= (b as number);
    if (op === '<=') return (a as number) <= (b as number);
    return false;
  }

  // Assign local param indices to each token's predicate
  const predicates: Array<{ connector: 'AND' | 'OR'; pred: (row: Row) => boolean }> = [];
  for (const token of tokens) {
    predicates.push({ connector: token.connector, pred: buildPred(token.expr) });
  }

  return (row: Row) => {
    if (predicates.length === 0) return true;
    let result = predicates[0].pred(row);
    for (let i = 1; i < predicates.length; i++) {
      const { connector, pred } = predicates[i];
      if (connector === 'AND') {
        result = result && pred(row);
      } else {
        result = result || pred(row);
      }
    }
    return result;
  };
}

// ---------------------------------------------------------------------------
// SQL statement parsers
// ---------------------------------------------------------------------------

interface ParsedSelect {
  type: 'SELECT';
  columns: string[];
  from: string;
  joins: Array<{ table: string; on: string; type: string }>;
  where?: string;
  groupBy?: string[];
  having?: string;
  orderBy?: Array<{ col: string; dir: 'ASC' | 'DESC' }>;
  limit?: number;
  offset?: number;
  isDistinct: boolean;
}

interface ParsedInsert {
  type: 'INSERT';
  table: string;
  columns: string[];
  valueRows: number;
}

interface ParsedUpdate {
  type: 'UPDATE';
  table: string;
  setCols: string[];
  where?: string;
}

interface ParsedDelete {
  type: 'DELETE';
  table: string;
  where?: string;
}

interface ParsedDDL {
  type: 'DDL';
  statement: string;
}

type ParsedStatement =
  | ParsedSelect
  | ParsedInsert
  | ParsedUpdate
  | ParsedDelete
  | ParsedDDL;

function normalizeIdentifier(name: string): string {
  return name.replace(/^["'`]|["'`]$/g, '').split('.').pop() ?? name;
}

function parseSQL(sql: string): ParsedStatement {
  const trimmed = sql.trim();
  const upper = trimmed.toUpperCase();
  const stmt = statementType(trimmed);

  if (stmt === 'SELECT') {
    return parseSelect(trimmed);
  } else if (stmt === 'INSERT') {
    return parseInsert(trimmed);
  } else if (stmt === 'UPDATE') {
    return parseUpdate(trimmed);
  } else if (stmt === 'DELETE') {
    return parseDelete(trimmed);
  } else {
    return { type: 'DDL', statement: trimmed };
  }
}

function parseSelect(sql: string): ParsedSelect {
  let rest = sql.replace(/^SELECT\s+/i, '');
  const isDistinct = /^DISTINCT\s+/i.test(rest);
  if (isDistinct) rest = rest.replace(/^DISTINCT\s+/i, '');

  // Extract ORDER BY last (before LIMIT/OFFSET)
  let orderBy: Array<{ col: string; dir: 'ASC' | 'DESC' }> | undefined;
  const orderMatch = rest.match(/\bORDER\s+BY\s+([\s\S]+?)(?:\s+LIMIT|\s+OFFSET|$)/i);
  if (orderMatch) {
    orderBy = orderMatch[1].split(',').map(s => {
      const parts = s.trim().split(/\s+/);
      const col = normalizeIdentifier(parts[0]);
      const dir: 'ASC' | 'DESC' = (parts[1]?.toUpperCase() === 'DESC') ? 'DESC' : 'ASC';
      return { col, dir };
    });
    rest = rest.replace(/\bORDER\s+BY\s+[\s\S]+?(?=\s+LIMIT|\s+OFFSET|$)/i, '');
  }

  // LIMIT
  let limit: number | undefined;
  const limitMatch = rest.match(/\bLIMIT\s+(\d+)/i);
  if (limitMatch) {
    limit = parseInt(limitMatch[1], 10);
    rest = rest.replace(/\bLIMIT\s+\d+/i, '');
  }

  // OFFSET
  let offset: number | undefined;
  const offsetMatch = rest.match(/\bOFFSET\s+(\d+)/i);
  if (offsetMatch) {
    offset = parseInt(offsetMatch[1], 10);
    rest = rest.replace(/\bOFFSET\s+\d+/i, '');
  }

  // HAVING
  let having: string | undefined;
  const havingMatch = rest.match(/\bHAVING\s+([\s\S]+?)(?:\s+ORDER\s+BY|\s+LIMIT|\s+OFFSET|$)/i);
  if (havingMatch) {
    having = havingMatch[1].trim();
    rest = rest.replace(/\bHAVING\s+[\s\S]+?(?=\s+ORDER\s+BY|\s+LIMIT|\s+OFFSET|$)/i, '');
  }

  // GROUP BY
  let groupBy: string[] | undefined;
  const groupMatch = rest.match(/\bGROUP\s+BY\s+([\s\S]+?)(?:\s+HAVING|\s+ORDER\s+BY|\s+LIMIT|\s+OFFSET|$)/i);
  if (groupMatch) {
    groupBy = groupMatch[1].split(',').map(s => normalizeIdentifier(s.trim()));
    rest = rest.replace(/\bGROUP\s+BY\s+[\s\S]+?(?=\s+HAVING|\s+ORDER\s+BY|\s+LIMIT|\s+OFFSET|$)/i, '');
  }

  // WHERE
  let where: string | undefined;
  const whereMatch = rest.match(/\bWHERE\s+([\s\S]+?)(?:\s+GROUP\s+BY|\s+HAVING|\s+ORDER\s+BY|\s+LIMIT|\s+OFFSET|$)/i);
  if (whereMatch) {
    where = whereMatch[1].trim();
    rest = rest.replace(/\bWHERE\s+[\s\S]+?(?=\s+GROUP\s+BY|\s+HAVING|\s+ORDER\s+BY|\s+LIMIT|\s+OFFSET|$)/i, '');
  }

  // JOINs
  const joins: Array<{ table: string; on: string; type: string }> = [];
  const joinRegex = /\b(INNER\s+JOIN|LEFT\s+(?:OUTER\s+)?JOIN|RIGHT\s+(?:OUTER\s+)?JOIN|FULL\s+(?:OUTER\s+)?JOIN|JOIN)\s+(\S+)\s+(?:\w+\s+)?ON\s+([\s\S]+?)(?=\s+(?:INNER|LEFT|RIGHT|FULL|JOIN|WHERE|GROUP|HAVING|ORDER|LIMIT|OFFSET|$))/gi;
  let joinMatch: RegExpExecArray | null;
  while ((joinMatch = joinRegex.exec(rest)) !== null) {
    joins.push({
      type: joinMatch[1].replace(/\s+/g, ' ').toUpperCase(),
      table: normalizeIdentifier(joinMatch[2]),
      on: joinMatch[3].trim(),
    });
  }

  // Remove JOINs from rest
  rest = rest.replace(/\b(?:INNER\s+JOIN|LEFT\s+(?:OUTER\s+)?JOIN|RIGHT\s+(?:OUTER\s+)?JOIN|FULL\s+(?:OUTER\s+)?JOIN|JOIN)\s+[\s\S]+?(?=\s+(?:INNER|LEFT|RIGHT|FULL|JOIN|WHERE|GROUP|HAVING|ORDER|LIMIT|OFFSET)|$)/gi, '');

  // FROM
  let from = '';
  const fromMatch = rest.match(/\bFROM\s+(\S+)/i);
  if (fromMatch) {
    from = normalizeIdentifier(fromMatch[1]);
    rest = rest.replace(/\bFROM\s+\S+/i, '');
  }

  // Columns
  const columnsPart = rest.trim().replace(/\s+/g, ' ');
  const columns = columnsPart === '*' ? ['*'] : columnsPart.split(',').map(s => s.trim()).filter(Boolean);

  return { type: 'SELECT', columns, from, joins, where, groupBy, having, orderBy, limit, offset, isDistinct };
}

function parseInsert(sql: string): ParsedInsert {
  // INSERT INTO table (col1, col2) VALUES (?, ?)
  const match = sql.match(/INSERT\s+INTO\s+(\S+)\s*\(([^)]+)\)\s*VALUES\s*([\s\S]+)/i);
  if (!match) {
    return { type: 'INSERT', table: '', columns: [], valueRows: 0 };
  }
  const table = normalizeIdentifier(match[1]);
  const columns = match[2].split(',').map(s => normalizeIdentifier(s.trim()));
  // Count value rows
  const valuesPart = match[3];
  const rowMatches = valuesPart.match(/\([^)]+\)/g);
  const valueRows = rowMatches ? rowMatches.length : 1;
  return { type: 'INSERT', table, columns, valueRows };
}

function parseUpdate(sql: string): ParsedUpdate {
  // UPDATE table SET col = ?, col2 = ? WHERE ...
  const tableMatch = sql.match(/UPDATE\s+(\S+)\s+SET\s+/i);
  const table = tableMatch ? normalizeIdentifier(tableMatch[1]) : '';

  const setMatch = sql.match(/SET\s+([\s\S]+?)(?:\s+WHERE|$)/i);
  const setCols = setMatch
    ? setMatch[1].split(',').map(s => normalizeIdentifier(s.split('=')[0].trim()))
    : [];

  const whereMatch = sql.match(/WHERE\s+([\s\S]+?)$/i);
  const where = whereMatch ? whereMatch[1].trim() : undefined;

  return { type: 'UPDATE', table, setCols, where };
}

function parseDelete(sql: string): ParsedDelete {
  const tableMatch = sql.match(/DELETE\s+FROM\s+(\S+)/i);
  const table = tableMatch ? normalizeIdentifier(tableMatch[1]) : '';

  const whereMatch = sql.match(/WHERE\s+([\s\S]+?)$/i);
  const where = whereMatch ? whereMatch[1].trim() : undefined;

  return { type: 'DELETE', table, where };
}

// ---------------------------------------------------------------------------
// Column expression evaluator
// ---------------------------------------------------------------------------

function evaluateColumn(expr: string, row: Row, allTables: Map<string, Row[]>): unknown {
  const trimmed = expr.trim();

  // COUNT(*)
  if (/^COUNT\s*\(\s*\*\s*\)$/i.test(trimmed)) return null; // handled at aggregate level

  // COUNT(col)
  const countMatch = trimmed.match(/^COUNT\s*\(\s*(\S+)\s*\)$/i);
  if (countMatch) return row[normalizeIdentifier(countMatch[1])] !== null && row[normalizeIdentifier(countMatch[1])] !== undefined ? 1 : 0;

  // SUM(col)
  const sumMatch = trimmed.match(/^SUM\s*\(\s*(\S+)\s*\)$/i);
  if (sumMatch) return row[normalizeIdentifier(sumMatch[1])];

  // AVG(col)
  const avgMatch = trimmed.match(/^AVG\s*\(\s*(\S+)\s*\)$/i);
  if (avgMatch) return row[normalizeIdentifier(avgMatch[1])];

  // MIN(col)
  const minMatch = trimmed.match(/^MIN\s*\(\s*(\S+)\s*\)$/i);
  if (minMatch) return row[normalizeIdentifier(minMatch[1])];

  // MAX(col)
  const maxMatch = trimmed.match(/^MAX\s*\(\s*(\S+)\s*\)$/i);
  if (maxMatch) return row[normalizeIdentifier(maxMatch[1])];

  // AS alias: take left side
  const asMatch = trimmed.match(/^(.+?)\s+AS\s+\S+$/i);
  if (asMatch) return evaluateColumn(asMatch[1], row, allTables);

  // table.col
  if (trimmed.includes('.')) {
    const parts = trimmed.split('.');
    const col = normalizeIdentifier(parts[parts.length - 1]);
    return row[col];
  }

  // plain col
  return row[normalizeIdentifier(trimmed)];
}

function getColumnAlias(expr: string): string {
  const asMatch = expr.match(/\bAS\s+(\S+)$/i);
  if (asMatch) return normalizeIdentifier(asMatch[1]);
  // aggregate without alias: use raw expr without spaces
  if (/^(COUNT|SUM|AVG|MIN|MAX)\s*\(/i.test(expr.trim())) return expr.trim().toLowerCase().replace(/\s+/g, '');
  return normalizeIdentifier(expr.trim().split('.').pop() ?? expr);
}

// ---------------------------------------------------------------------------
// MemoryAdapter
// ---------------------------------------------------------------------------

export class MemoryAdapter implements DatabaseAdapter {
  readonly dialect: DialectType = 'sqlite';

  private tables: Map<string, Row[]> = new Map();
  private autoIncrements: Map<string, number> = new Map();
  private inTransaction = false;
  private snapshots: Map<string, Row[]> = new Map();
  private _connected = false;

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  async connect(): Promise<void> {
    this._connected = true;
  }

  async disconnect(): Promise<void> {
    this._connected = false;
  }

  async ping(): Promise<boolean> {
    return this._connected;
  }

  // ---------------------------------------------------------------------------
  // Transaction
  // ---------------------------------------------------------------------------

  async beginTransaction(): Promise<void> {
    if (this.inTransaction) throw new Error('Already in transaction');
    this.inTransaction = true;
    // Snapshot current state
    this.snapshots = new Map(
      Array.from(this.tables.entries()).map(([k, v]) => [k, v.map(r => ({ ...r }))]),
    );
  }

  async commitTransaction(): Promise<void> {
    this.inTransaction = false;
    this.snapshots.clear();
  }

  async rollbackTransaction(): Promise<void> {
    if (!this.inTransaction) return;
    this.tables = this.snapshots;
    this.snapshots = new Map();
    this.inTransaction = false;
  }

  // ---------------------------------------------------------------------------
  // Public table management helpers
  // ---------------------------------------------------------------------------

  /** Seed a table with rows (for testing). */
  seedTable(tableName: string, rows: Row[]): void {
    this.tables.set(tableName, rows.map(r => ({ ...r })));
  }

  /** Create an empty table. */
  createTable(tableName: string): void {
    if (!this.tables.has(tableName)) {
      this.tables.set(tableName, []);
    }
  }

  /** Get all rows in a table (for assertions). */
  getTable(tableName: string): Row[] {
    return this.tables.get(tableName) ?? [];
  }

  /** Drop a table. */
  dropTable(tableName: string): void {
    this.tables.delete(tableName);
  }

  /** Reset all tables. */
  reset(): void {
    this.tables.clear();
    this.autoIncrements.clear();
  }

  // ---------------------------------------------------------------------------
  // Query execution
  // ---------------------------------------------------------------------------

  async query<T = Row>(sql: string, params: unknown[] = []): Promise<QueryResult<T>> {
    const start = Date.now();
    const parsed = parseSQL(sql);
    let rows: Row[] = [];

    if (parsed.type === 'SELECT') {
      rows = this.executeSelect(parsed, params);
    } else if (parsed.type === 'INSERT') {
      const result = this.executeInsert(parsed, params, sql);
      rows = result.rows;
    } else if (parsed.type === 'DDL') {
      this.executeDDL(parsed.statement);
      rows = [];
    }

    const duration = Date.now() - start;
    return {
      rows: rows as T[],
      rowCount: rows.length,
      duration,
      sql,
      params,
    };
  }

  async execute(sql: string, params: unknown[] = []): Promise<ExecuteResult> {
    const start = Date.now();
    const parsed = parseSQL(sql);
    let rowCount = 0;
    let lastInsertId: number | undefined;

    if (parsed.type === 'INSERT') {
      const result = this.executeInsert(parsed, params, sql);
      rowCount = result.rowCount;
      lastInsertId = result.lastInsertId;
    } else if (parsed.type === 'UPDATE') {
      rowCount = this.executeUpdate(parsed, params);
    } else if (parsed.type === 'DELETE') {
      rowCount = this.executeDelete(parsed, params);
    } else if (parsed.type === 'DDL') {
      this.executeDDL(parsed.statement);
    }

    const duration = Date.now() - start;
    return { rowCount, lastInsertId, duration, sql, params };
  }

  // ---------------------------------------------------------------------------
  // SELECT
  // ---------------------------------------------------------------------------

  private executeSelect(parsed: ParsedSelect, params: unknown[]): Row[] {
    const table = this.tables.get(parsed.from) ?? [];
    let rows = table.map(r => ({ ...r }));

    // JOINs
    for (const join of parsed.joins) {
      const joinTable = this.tables.get(join.table) ?? [];
      const newRows: Row[] = [];

      for (const left of rows) {
        let matched = false;
        for (const right of joinTable) {
          const merged = { ...left, ...right };
          if (this.evaluateJoinOn(join.on, left, right)) {
            newRows.push(merged);
            matched = true;
          }
        }
        // LEFT JOIN: include unmatched left rows
        if (!matched && join.type.startsWith('LEFT')) {
          newRows.push({ ...left });
        }
      }
      rows = newRows;
    }

    // WHERE
    if (parsed.where) {
      const pred = parseWhere(parsed.where, params, 0);
      rows = rows.filter(pred);
    }

    // GROUP BY + aggregates
    if (parsed.groupBy && parsed.groupBy.length > 0) {
      rows = this.applyGroupBy(rows, parsed.groupBy, parsed.columns, parsed.having, params);
    }

    // ORDER BY
    if (parsed.orderBy) {
      rows = this.applyOrderBy(rows, parsed.orderBy);
    }

    // OFFSET
    if (parsed.offset !== undefined) {
      rows = rows.slice(parsed.offset);
    }

    // LIMIT
    if (parsed.limit !== undefined) {
      rows = rows.slice(0, parsed.limit);
    }

    // DISTINCT
    if (parsed.isDistinct) {
      const seen = new Set<string>();
      rows = rows.filter(row => {
        const key = JSON.stringify(row);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    // Project columns
    if (parsed.columns[0] !== '*') {
      rows = rows.map(row => {
        const projected: Row = {};
        for (const col of parsed.columns) {
          const alias = getColumnAlias(col);
          projected[alias] = evaluateColumn(col, row, this.tables);
        }
        return projected;
      });
    }

    return rows;
  }

  private evaluateJoinOn(on: string, left: Row, right: Row): boolean {
    // Simple: left.col = right.col
    const match = on.match(/^(\S+)\s*=\s*(\S+)$/);
    if (!match) return true;
    const leftCol = normalizeIdentifier(match[1].split('.').pop() ?? match[1]);
    const rightCol = normalizeIdentifier(match[2].split('.').pop() ?? match[2]);
    return left[leftCol] === right[rightCol] || right[leftCol] === left[rightCol];
  }

  private applyGroupBy(
    rows: Row[],
    groupCols: string[],
    selectCols: string[],
    having: string | undefined,
    params: unknown[],
  ): Row[] {
    const groups = new Map<string, Row[]>();

    for (const row of rows) {
      const key = groupCols.map(c => String(row[c] ?? '')).join('|');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(row);
    }

    const result: Row[] = [];
    for (const [, groupRows] of groups) {
      const aggregated: Row = {};

      for (const col of selectCols) {
        const trimmed = col.trim();
        const alias = getColumnAlias(trimmed);

        if (/^COUNT\s*\(\s*\*\s*\)$/i.test(trimmed)) {
          aggregated[alias] = groupRows.length;
        } else if (/^COUNT\s*\(\s*(\S+)\s*\)$/i.test(trimmed)) {
          const m = trimmed.match(/^COUNT\s*\(\s*(\S+)\s*\)$/i)!;
          const c = normalizeIdentifier(m[1]);
          aggregated[alias] = groupRows.filter(r => r[c] != null).length;
        } else if (/^SUM\s*\(\s*(\S+)\s*\)$/i.test(trimmed)) {
          const m = trimmed.match(/^SUM\s*\(\s*(\S+)\s*\)$/i)!;
          const c = normalizeIdentifier(m[1]);
          aggregated[alias] = groupRows.reduce((acc, r) => acc + (Number(r[c]) || 0), 0);
        } else if (/^AVG\s*\(\s*(\S+)\s*\)$/i.test(trimmed)) {
          const m = trimmed.match(/^AVG\s*\(\s*(\S+)\s*\)$/i)!;
          const c = normalizeIdentifier(m[1]);
          const sum = groupRows.reduce((acc, r) => acc + (Number(r[c]) || 0), 0);
          aggregated[alias] = groupRows.length > 0 ? sum / groupRows.length : 0;
        } else if (/^MIN\s*\(\s*(\S+)\s*\)$/i.test(trimmed)) {
          const m = trimmed.match(/^MIN\s*\(\s*(\S+)\s*\)$/i)!;
          const c = normalizeIdentifier(m[1]);
          const vals = groupRows.map(r => r[c]).filter(v => v != null);
          aggregated[alias] = vals.length > 0 ? vals.reduce((a, b) => (a as number) < (b as number) ? a : b) : null;
        } else if (/^MAX\s*\(\s*(\S+)\s*\)$/i.test(trimmed)) {
          const m = trimmed.match(/^MAX\s*\(\s*(\S+)\s*\)$/i)!;
          const c = normalizeIdentifier(m[1]);
          const vals = groupRows.map(r => r[c]).filter(v => v != null);
          aggregated[alias] = vals.length > 0 ? vals.reduce((a, b) => (a as number) > (b as number) ? a : b) : null;
        } else {
          // Regular column: take from first row
          aggregated[alias] = evaluateColumn(trimmed, groupRows[0], this.tables);
        }
      }

      result.push(aggregated);
    }

    // HAVING
    if (having) {
      const pred = parseWhere(having, params, 0);
      return result.filter(pred);
    }

    return result;
  }

  private applyOrderBy(rows: Row[], orderBy: Array<{ col: string; dir: 'ASC' | 'DESC' }>): Row[] {
    return [...rows].sort((a, b) => {
      for (const { col, dir } of orderBy) {
        const av = a[col];
        const bv = b[col];
        let cmp = 0;
        if (av == null && bv == null) cmp = 0;
        else if (av == null) cmp = -1;
        else if (bv == null) cmp = 1;
        else if (typeof av === 'number' && typeof bv === 'number') cmp = av - bv;
        else cmp = String(av).localeCompare(String(bv));
        if (cmp !== 0) return dir === 'ASC' ? cmp : -cmp;
      }
      return 0;
    });
  }

  // ---------------------------------------------------------------------------
  // INSERT
  // ---------------------------------------------------------------------------

  private executeInsert(
    parsed: ParsedInsert,
    params: unknown[],
    _sql: string,
  ): { rows: Row[]; rowCount: number; lastInsertId: number | undefined } {
    if (!this.tables.has(parsed.table)) {
      this.tables.set(parsed.table, []);
    }

    const table = this.tables.get(parsed.table)!;
    const colCount = parsed.columns.length;
    const rowCount = parsed.valueRows;
    const insertedRows: Row[] = [];

    for (let i = 0; i < rowCount; i++) {
      const row: Row = {};
      for (let j = 0; j < colCount; j++) {
        row[parsed.columns[j]] = params[i * colCount + j];
      }

      // Auto-assign id if not provided
      if (!('id' in row) || row['id'] == null) {
        const current = this.autoIncrements.get(parsed.table) ?? 0;
        const next = current + 1;
        this.autoIncrements.set(parsed.table, next);
        row['id'] = next;
      } else {
        const id = Number(row['id']);
        if (!isNaN(id)) {
          const current = this.autoIncrements.get(parsed.table) ?? 0;
          if (id > current) this.autoIncrements.set(parsed.table, id);
        }
      }

      table.push(row);
      insertedRows.push(row);
    }

    const lastId = this.autoIncrements.get(parsed.table);
    return { rows: insertedRows, rowCount, lastInsertId: lastId };
  }

  // ---------------------------------------------------------------------------
  // UPDATE
  // ---------------------------------------------------------------------------

  private executeUpdate(parsed: ParsedUpdate, params: unknown[]): number {
    const table = this.tables.get(parsed.table);
    if (!table) return 0;

    // Params: first N are SET values, rest are WHERE values
    const setCols = parsed.setCols;
    let setParamIndex = 0;
    let whereParamOffset = setCols.length;

    let pred: (row: Row) => boolean = () => true;
    if (parsed.where) {
      pred = parseWhere(parsed.where, params, whereParamOffset);
    }

    let count = 0;
    for (const row of table) {
      if (pred(row)) {
        for (let i = 0; i < setCols.length; i++) {
          row[setCols[i]] = params[i];
        }
        count++;
      }
    }
    return count;
  }

  // ---------------------------------------------------------------------------
  // DELETE
  // ---------------------------------------------------------------------------

  private executeDelete(parsed: ParsedDelete, params: unknown[]): number {
    const table = this.tables.get(parsed.table);
    if (!table) return 0;

    let pred: (row: Row) => boolean = () => true;
    if (parsed.where) {
      pred = parseWhere(parsed.where, params, 0);
    }

    const before = table.length;
    const remaining = table.filter(row => !pred(row));
    this.tables.set(parsed.table, remaining);
    return before - remaining.length;
  }

  // ---------------------------------------------------------------------------
  // DDL
  // ---------------------------------------------------------------------------

  private executeDDL(sql: string): void {
    const upper = sql.trim().toUpperCase();

    if (upper.startsWith('CREATE TABLE')) {
      const match = sql.match(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(\S+)/i);
      if (match) {
        const tbl = normalizeIdentifier(match[1]);
        if (!this.tables.has(tbl)) {
          this.tables.set(tbl, []);
        }
      }
    } else if (upper.startsWith('DROP TABLE')) {
      const match = sql.match(/DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?(\S+)/i);
      if (match) {
        this.tables.delete(normalizeIdentifier(match[1]));
      }
    } else if (upper.startsWith('ALTER TABLE')) {
      // Basic ALTER TABLE support: ADD COLUMN, DROP COLUMN
      const addMatch = sql.match(/ALTER\s+TABLE\s+(\S+)\s+ADD\s+(?:COLUMN\s+)?(\S+)/i);
      if (addMatch) {
        const tbl = normalizeIdentifier(addMatch[1]);
        const col = normalizeIdentifier(addMatch[2]);
        const table = this.tables.get(tbl);
        if (table) {
          for (const row of table) {
            if (!(col in row)) row[col] = null;
          }
        }
      }

      const dropMatch = sql.match(/ALTER\s+TABLE\s+(\S+)\s+DROP\s+(?:COLUMN\s+)?(\S+)/i);
      if (dropMatch) {
        const tbl = normalizeIdentifier(dropMatch[1]);
        const col = normalizeIdentifier(dropMatch[2]);
        const table = this.tables.get(tbl);
        if (table) {
          for (const row of table) {
            delete row[col];
          }
        }
      }
    } else if (upper.startsWith('RENAME TABLE')) {
      const match = sql.match(/RENAME\s+TABLE\s+(\S+)\s+TO\s+(\S+)/i);
      if (match) {
        const from = normalizeIdentifier(match[1]);
        const to = normalizeIdentifier(match[2]);
        const rows = this.tables.get(from);
        if (rows) {
          this.tables.set(to, rows);
          this.tables.delete(from);
        }
      }
    }
    // CREATE INDEX, DROP INDEX: no-op in memory
  }
}
