/**
 * Tests for QueryBuilder
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { QueryBuilder, raw, createQueryBuilder } from '../query-builder.js';
import { MemoryAdapter } from '../memory-adapter.js';

describe('QueryBuilder', () => {
  let adapter: MemoryAdapter;

  beforeEach(() => {
    adapter = new MemoryAdapter();
    adapter.connect();
    adapter.seedTable('users', [
      { id: 1, name: 'Alice', age: 30, email: 'alice@example.com', active: true },
      { id: 2, name: 'Bob', age: 25, email: 'bob@example.com', active: false },
      { id: 3, name: 'Carol', age: 35, email: 'carol@example.com', active: true },
    ]);
  });

  // ---------------------------------------------------------------------------
  // SELECT basics
  // ---------------------------------------------------------------------------

  describe('SELECT', () => {
    it('builds SELECT *', () => {
      const { sql, params } = new QueryBuilder().select().from('users').toSQL();
      expect(sql).toBe('SELECT * FROM "users"');
      expect(params).toEqual([]);
    });

    it('builds SELECT with columns', () => {
      const { sql } = new QueryBuilder().select('id', 'name').from('users').toSQL();
      expect(sql).toBe('SELECT "id", "name" FROM "users"');
    });

    it('builds SELECT DISTINCT', () => {
      const { sql } = new QueryBuilder().select('name').from('users').distinct().toSQL();
      expect(sql).toBe('SELECT DISTINCT "name" FROM "users"');
    });

    it('builds SELECT with table alias', () => {
      const { sql } = new QueryBuilder().select().from('users', 'u').toSQL();
      expect(sql).toBe('SELECT * FROM "users" AS "u"');
    });

    it('builds SELECT with raw expression', () => {
      const { sql, params } = new QueryBuilder()
        .select(raw('COUNT(*) AS total'))
        .from('users')
        .toSQL();
      expect(sql).toBe('SELECT COUNT(*) AS total FROM "users"');
      expect(params).toEqual([]);
    });

    it('addSelect appends columns', () => {
      const { sql } = new QueryBuilder()
        .select('id')
        .addSelect('name', 'email')
        .from('users')
        .toSQL();
      expect(sql).toBe('SELECT "id", "name", "email" FROM "users"');
    });
  });

  // ---------------------------------------------------------------------------
  // WHERE
  // ---------------------------------------------------------------------------

  describe('WHERE', () => {
    it('builds WHERE with column + value', () => {
      const { sql, params } = new QueryBuilder()
        .select()
        .from('users')
        .where('age', 30)
        .toSQL();
      expect(sql).toBe('SELECT * FROM "users" WHERE "age" = ?');
      expect(params).toEqual([30]);
    });

    it('builds WHERE with object conditions', () => {
      const { sql, params } = new QueryBuilder()
        .select()
        .from('users')
        .where({ name: 'Alice', active: true })
        .toSQL();
      expect(sql).toContain('"name" = ?');
      expect(sql).toContain('"active" = ?');
      expect(params).toContain('Alice');
      expect(params).toContain(true);
    });

    it('builds OR WHERE', () => {
      const { sql, params } = new QueryBuilder()
        .select()
        .from('users')
        .where('age', 30)
        .orWhere('age', 25)
        .toSQL();
      expect(sql).toContain('OR "age" = ?');
      expect(params).toEqual([30, 25]);
    });

    it('builds AND WHERE', () => {
      const { sql } = new QueryBuilder()
        .select()
        .from('users')
        .where('active', true)
        .andWhere('age', 30)
        .toSQL();
      expect(sql).toContain('AND "age" = ?');
    });

    it('builds WHERE IN', () => {
      const { sql, params } = new QueryBuilder()
        .select()
        .from('users')
        .whereIn('id', [1, 2, 3])
        .toSQL();
      expect(sql).toContain('"id" IN (?, ?, ?)');
      expect(params).toEqual([1, 2, 3]);
    });

    it('WHERE IN with empty array → 1=0', () => {
      const { sql } = new QueryBuilder().select().from('users').whereIn('id', []).toSQL();
      expect(sql).toContain('1 = 0');
    });

    it('builds WHERE NOT IN', () => {
      const { sql, params } = new QueryBuilder()
        .select()
        .from('users')
        .whereNotIn('id', [1, 2])
        .toSQL();
      expect(sql).toContain('"id" NOT IN (?, ?)');
      expect(params).toEqual([1, 2]);
    });

    it('builds WHERE NULL', () => {
      const { sql } = new QueryBuilder().select().from('users').whereNull('deleted_at').toSQL();
      expect(sql).toContain('"deleted_at" IS NULL');
    });

    it('builds WHERE NOT NULL', () => {
      const { sql } = new QueryBuilder().select().from('users').whereNotNull('email').toSQL();
      expect(sql).toContain('"email" IS NOT NULL');
    });

    it('builds WHERE BETWEEN', () => {
      const { sql, params } = new QueryBuilder()
        .select()
        .from('users')
        .whereBetween('age', 20, 35)
        .toSQL();
      expect(sql).toContain('"age" BETWEEN ? AND ?');
      expect(params).toEqual([20, 35]);
    });

    it('builds WHERE NOT BETWEEN', () => {
      const { sql, params } = new QueryBuilder()
        .select()
        .from('users')
        .whereNotBetween('age', 20, 35)
        .toSQL();
      expect(sql).toContain('"age" NOT BETWEEN ? AND ?');
      expect(params).toEqual([20, 35]);
    });

    it('builds WHERE LIKE', () => {
      const { sql, params } = new QueryBuilder()
        .select()
        .from('users')
        .whereLike('name', '%alice%')
        .toSQL();
      expect(sql).toContain('"name" LIKE ?');
      expect(params).toEqual(['%alice%']);
    });

    it('builds WHERE NOT LIKE', () => {
      const { sql, params } = new QueryBuilder()
        .select()
        .from('users')
        .whereNotLike('name', '%test%')
        .toSQL();
      expect(sql).toContain('"name" NOT LIKE ?');
      expect(params).toEqual(['%test%']);
    });

    it('builds WHERE with null value → IS NULL', () => {
      const { sql } = new QueryBuilder().select().from('users').where('deleted_at', null).toSQL();
      expect(sql).toContain('"deleted_at" IS NULL');
    });

    it('builds WHERE RAW', () => {
      const { sql, params } = new QueryBuilder()
        .select()
        .from('users')
        .whereRaw('age > ? AND age < ?', [18, 65])
        .toSQL();
      expect(sql).toContain('age > ? AND age < ?');
      expect(params).toEqual([18, 65]);
    });

    it('builds subquery WHERE IN', () => {
      const sub = new QueryBuilder().select('id').from('admins');
      const { sql } = new QueryBuilder()
        .select()
        .from('users')
        .whereInSubquery('id', sub)
        .toSQL();
      expect(sql).toContain('IN (SELECT "id" FROM "admins")');
    });
  });

  // ---------------------------------------------------------------------------
  // JOINs
  // ---------------------------------------------------------------------------

  describe('JOINs', () => {
    it('builds INNER JOIN', () => {
      const { sql } = new QueryBuilder()
        .select()
        .from('orders')
        .join('users', 'orders.user_id = users.id')
        .toSQL();
      expect(sql).toContain('INNER JOIN "users" ON orders.user_id = users.id');
    });

    it('builds LEFT JOIN', () => {
      const { sql } = new QueryBuilder()
        .select()
        .from('orders')
        .leftJoin('users', 'orders.user_id = users.id')
        .toSQL();
      expect(sql).toContain('LEFT JOIN "users" ON orders.user_id = users.id');
    });

    it('builds RIGHT JOIN', () => {
      const { sql } = new QueryBuilder()
        .select()
        .from('orders')
        .rightJoin('users', 'orders.user_id = users.id')
        .toSQL();
      expect(sql).toContain('RIGHT JOIN "users" ON orders.user_id = users.id');
    });

    it('builds FULL OUTER JOIN', () => {
      const { sql } = new QueryBuilder()
        .select()
        .from('orders')
        .fullJoin('users', 'orders.user_id = users.id')
        .toSQL();
      expect(sql).toContain('FULL OUTER JOIN "users" ON orders.user_id = users.id');
    });

    it('builds multiple JOINs', () => {
      const { sql } = new QueryBuilder()
        .select()
        .from('orders')
        .join('users', 'orders.user_id = users.id')
        .leftJoin('products', 'orders.product_id = products.id')
        .toSQL();
      expect(sql).toContain('INNER JOIN');
      expect(sql).toContain('LEFT JOIN');
    });
  });

  // ---------------------------------------------------------------------------
  // ORDER BY / LIMIT / OFFSET
  // ---------------------------------------------------------------------------

  describe('ORDER BY / LIMIT / OFFSET', () => {
    it('builds ORDER BY ASC', () => {
      const { sql } = new QueryBuilder().select().from('users').orderBy('name').toSQL();
      expect(sql).toContain('ORDER BY "name" ASC');
    });

    it('builds ORDER BY DESC', () => {
      const { sql } = new QueryBuilder().select().from('users').orderBy('age', 'DESC').toSQL();
      expect(sql).toContain('ORDER BY "age" DESC');
    });

    it('builds multiple ORDER BY clauses', () => {
      const { sql } = new QueryBuilder()
        .select()
        .from('users')
        .orderBy('name', 'ASC')
        .orderBy('age', 'DESC')
        .toSQL();
      expect(sql).toContain('"name" ASC, "age" DESC');
    });

    it('builds LIMIT', () => {
      const { sql } = new QueryBuilder().select().from('users').limit(10).toSQL();
      expect(sql).toContain('LIMIT 10');
    });

    it('builds OFFSET', () => {
      const { sql } = new QueryBuilder().select().from('users').offset(5).toSQL();
      expect(sql).toContain('OFFSET 5');
    });

    it('builds LIMIT + OFFSET', () => {
      const { sql } = new QueryBuilder().select().from('users').limit(10).offset(20).toSQL();
      expect(sql).toContain('LIMIT 10 OFFSET 20');
    });
  });

  // ---------------------------------------------------------------------------
  // GROUP BY / HAVING
  // ---------------------------------------------------------------------------

  describe('GROUP BY / HAVING', () => {
    it('builds GROUP BY', () => {
      const { sql } = new QueryBuilder()
        .select('department', raw('COUNT(*) AS cnt'))
        .from('employees')
        .groupBy('department')
        .toSQL();
      expect(sql).toContain('GROUP BY "department"');
    });

    it('builds GROUP BY multiple columns', () => {
      const { sql } = new QueryBuilder()
        .select()
        .from('sales')
        .groupBy('year', 'month')
        .toSQL();
      expect(sql).toContain('GROUP BY "year", "month"');
    });

    it('builds HAVING', () => {
      const { sql, params } = new QueryBuilder()
        .select('department', raw('COUNT(*) AS cnt'))
        .from('employees')
        .groupBy('department')
        .having('COUNT(*) > ?', 5)
        .toSQL();
      expect(sql).toContain('HAVING COUNT(*) > ?');
      expect(params).toContain(5);
    });

    it('builds OR HAVING', () => {
      const { sql } = new QueryBuilder()
        .select()
        .from('sales')
        .groupBy('region')
        .having('SUM(amount) > ?', 1000)
        .orHaving('COUNT(*) > ?', 10)
        .toSQL();
      expect(sql).toContain('OR COUNT(*) > ?');
    });
  });

  // ---------------------------------------------------------------------------
  // Aggregates
  // ---------------------------------------------------------------------------

  describe('Aggregates', () => {
    it('builds COUNT(*)', () => {
      const { sql } = new QueryBuilder().count().from('users').toSQL();
      expect(sql).toContain('COUNT(*)');
    });

    it('builds COUNT with alias', () => {
      const { sql } = new QueryBuilder().count('*', 'total').from('users').toSQL();
      expect(sql).toContain('COUNT(*) AS "total"');
    });

    it('builds SUM', () => {
      const { sql } = new QueryBuilder().sum('price').from('orders').toSQL();
      expect(sql).toContain('SUM("price")');
    });

    it('builds AVG', () => {
      const { sql } = new QueryBuilder().avg('score').from('results').toSQL();
      expect(sql).toContain('AVG("score")');
    });

    it('builds MIN', () => {
      const { sql } = new QueryBuilder().min('age').from('users').toSQL();
      expect(sql).toContain('MIN("age")');
    });

    it('builds MAX', () => {
      const { sql } = new QueryBuilder().max('age').from('users').toSQL();
      expect(sql).toContain('MAX("age")');
    });
  });

  // ---------------------------------------------------------------------------
  // INSERT
  // ---------------------------------------------------------------------------

  describe('INSERT', () => {
    it('builds INSERT single row', () => {
      const { sql, params } = new QueryBuilder()
        .insert('users', { name: 'Dave', age: 28 })
        .toSQL();
      expect(sql).toContain('INSERT INTO "users"');
      expect(sql).toContain('"name"');
      expect(sql).toContain('"age"');
      expect(params).toEqual(['Dave', 28]);
    });

    it('builds INSERT multiple rows', () => {
      const { sql, params } = new QueryBuilder()
        .insert('users', [
          { name: 'Dave', age: 28 },
          { name: 'Eve', age: 22 },
        ])
        .toSQL();
      expect(sql).toContain('VALUES');
      expect(params).toEqual(['Dave', 28, 'Eve', 22]);
    });

    it('builds INSERT with RETURNING', () => {
      const { sql } = new QueryBuilder()
        .insert('users', { name: 'Dave' })
        .returning('id', 'name')
        .toSQL();
      expect(sql).toContain('RETURNING "id", "name"');
    });

    it('throws on empty INSERT', () => {
      const qb = new QueryBuilder();
      qb['_type'] = 'INSERT';
      qb['_table'] = 'users';
      expect(() => qb.toSQL()).toThrow();
    });
  });

  // ---------------------------------------------------------------------------
  // UPDATE
  // ---------------------------------------------------------------------------

  describe('UPDATE', () => {
    it('builds UPDATE', () => {
      const { sql, params } = new QueryBuilder()
        .update('users', { name: 'Alice Updated', age: 31 })
        .where('id', 1)
        .toSQL();
      expect(sql).toContain('UPDATE "users" SET');
      expect(sql).toContain('"name" = ?');
      expect(sql).toContain('"age" = ?');
      expect(sql).toContain('WHERE "id" = ?');
      expect(params).toContain('Alice Updated');
      expect(params).toContain(31);
      expect(params).toContain(1);
    });

    it('builds UPDATE with raw expression', () => {
      const { sql } = new QueryBuilder()
        .update('users', { counter: raw('counter + 1') })
        .where('id', 1)
        .toSQL();
      expect(sql).toContain('"counter" = counter + 1');
    });

    it('builds UPDATE with RETURNING', () => {
      const { sql } = new QueryBuilder()
        .update('users', { name: 'Test' })
        .returning('id')
        .toSQL();
      expect(sql).toContain('RETURNING "id"');
    });

    it('throws on empty UPDATE', () => {
      const qb = new QueryBuilder();
      qb['_type'] = 'UPDATE';
      qb['_table'] = 'users';
      expect(() => qb.toSQL()).toThrow();
    });
  });

  // ---------------------------------------------------------------------------
  // DELETE
  // ---------------------------------------------------------------------------

  describe('DELETE', () => {
    it('builds DELETE without WHERE', () => {
      const { sql } = new QueryBuilder().delete('users').toSQL();
      expect(sql).toBe('DELETE FROM "users"');
    });

    it('builds DELETE with WHERE', () => {
      const { sql, params } = new QueryBuilder()
        .delete('users')
        .where('id', 1)
        .toSQL();
      expect(sql).toBe('DELETE FROM "users" WHERE "id" = ?');
      expect(params).toEqual([1]);
    });

    it('builds DELETE with RETURNING', () => {
      const { sql } = new QueryBuilder().delete('users').where('id', 1).returning('id').toSQL();
      expect(sql).toContain('RETURNING "id"');
    });
  });

  // ---------------------------------------------------------------------------
  // Execute (against MemoryAdapter)
  // ---------------------------------------------------------------------------

  describe('execute()', () => {
    it('executes SELECT and returns rows', async () => {
      await adapter.connect();
      const result = await new QueryBuilder(adapter)
        .select()
        .from('users')
        .execute();
      expect(result.rows).toHaveLength(3);
    });

    it('executes SELECT with WHERE', async () => {
      const result = await new QueryBuilder(adapter)
        .select()
        .from('users')
        .where('age', 30)
        .execute();
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0]).toMatchObject({ name: 'Alice' });
    });

    it('throws without adapter', async () => {
      await expect(new QueryBuilder().select().from('users').execute()).rejects.toThrow();
    });
  });

  // ---------------------------------------------------------------------------
  // Clone / as
  // ---------------------------------------------------------------------------

  describe('clone()', () => {
    it('clones a query builder without shared state', () => {
      const original = new QueryBuilder().select().from('users').where('active', true);
      const clone = original.clone();
      clone.where('age', 30);

      const origSQL = original.toSQL();
      const cloneSQL = clone.toSQL();

      expect(origSQL.params).toHaveLength(1);
      expect(cloneSQL.params).toHaveLength(2);
    });
  });

  describe('as() subquery', () => {
    it('wraps query in parentheses with alias', () => {
      const sub = new QueryBuilder().select('id').from('admins');
      const { sql } = sub.as('admin_ids');
      expect(sql).toMatch(/^\(SELECT/);
      expect(sql).toContain('AS "admin_ids"');
    });
  });

  // ---------------------------------------------------------------------------
  // createQueryBuilder factory
  // ---------------------------------------------------------------------------

  it('createQueryBuilder returns a QueryBuilder', () => {
    const qb = createQueryBuilder();
    expect(qb).toBeInstanceOf(QueryBuilder);
  });
});
