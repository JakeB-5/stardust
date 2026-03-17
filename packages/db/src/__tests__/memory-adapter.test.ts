/**
 * Tests for MemoryAdapter
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { MemoryAdapter } from '../memory-adapter.js';

describe('MemoryAdapter', () => {
  let adapter: MemoryAdapter;

  beforeEach(async () => {
    adapter = new MemoryAdapter();
    await adapter.connect();
  });

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  describe('lifecycle', () => {
    it('connects successfully', async () => {
      const a = new MemoryAdapter();
      await a.connect();
      expect(await a.ping()).toBe(true);
    });

    it('disconnects successfully', async () => {
      await adapter.disconnect();
      expect(await adapter.ping()).toBe(false);
    });

    it('ping returns true when connected', async () => {
      expect(await adapter.ping()).toBe(true);
    });

    it('dialect is sqlite', () => {
      expect(adapter.dialect).toBe('sqlite');
    });
  });

  // ---------------------------------------------------------------------------
  // INSERT
  // ---------------------------------------------------------------------------

  describe('INSERT', () => {
    it('inserts a single row', async () => {
      await adapter.execute(
        'INSERT INTO users (name, age) VALUES (?, ?)',
        ['Alice', 30],
      );
      const result = await adapter.query('SELECT * FROM users');
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0]).toMatchObject({ name: 'Alice', age: 30 });
    });

    it('auto-assigns id if not provided', async () => {
      await adapter.execute('INSERT INTO users (name) VALUES (?)', ['Alice']);
      const result = await adapter.query('SELECT * FROM users');
      expect(result.rows[0]).toHaveProperty('id');
      expect(result.rows[0]['id']).toBeGreaterThan(0);
    });

    it('returns lastInsertId', async () => {
      const result = await adapter.execute(
        'INSERT INTO users (name) VALUES (?)',
        ['Alice'],
      );
      expect(result.lastInsertId).toBeDefined();
      expect(result.lastInsertId).toBeGreaterThan(0);
    });

    it('inserts multiple rows sequentially', async () => {
      await adapter.execute('INSERT INTO users (name) VALUES (?)', ['Alice']);
      await adapter.execute('INSERT INTO users (name) VALUES (?)', ['Bob']);
      const result = await adapter.query('SELECT * FROM users');
      expect(result.rows).toHaveLength(2);
    });
  });

  // ---------------------------------------------------------------------------
  // SELECT
  // ---------------------------------------------------------------------------

  describe('SELECT', () => {
    beforeEach(() => {
      adapter.seedTable('products', [
        { id: 1, name: 'Apple', price: 1.5, category: 'fruit', stock: 100 },
        { id: 2, name: 'Banana', price: 0.5, category: 'fruit', stock: 200 },
        { id: 3, name: 'Carrot', price: 0.8, category: 'vegetable', stock: 50 },
        { id: 4, name: 'Daikon', price: 1.2, category: 'vegetable', stock: 75 },
      ]);
    });

    it('selects all rows', async () => {
      const result = await adapter.query('SELECT * FROM products');
      expect(result.rows).toHaveLength(4);
    });

    it('returns rowCount correctly', async () => {
      const result = await adapter.query('SELECT * FROM products');
      expect(result.rowCount).toBe(4);
    });

    it('filters with WHERE =', async () => {
      const result = await adapter.query(
        'SELECT * FROM products WHERE category = ?',
        ['fruit'],
      );
      expect(result.rows).toHaveLength(2);
    });

    it('filters with WHERE >', async () => {
      const result = await adapter.query(
        'SELECT * FROM products WHERE price > ?',
        [1.0],
      );
      expect(result.rows).toHaveLength(2);
    });

    it('filters with WHERE BETWEEN', async () => {
      const result = await adapter.query(
        'SELECT * FROM products WHERE price BETWEEN ? AND ?',
        [0.6, 1.3],
      );
      expect(result.rows.length).toBeGreaterThanOrEqual(2);
    });

    it('filters with WHERE IS NULL', async () => {
      adapter.seedTable('nulltest', [
        { id: 1, val: null },
        { id: 2, val: 'x' },
      ]);
      const result = await adapter.query('SELECT * FROM nulltest WHERE val IS NULL');
      expect(result.rows).toHaveLength(1);
    });

    it('filters with WHERE IS NOT NULL', async () => {
      adapter.seedTable('nulltest', [
        { id: 1, val: null },
        { id: 2, val: 'x' },
      ]);
      const result = await adapter.query('SELECT * FROM nulltest WHERE val IS NOT NULL');
      expect(result.rows).toHaveLength(1);
    });

    it('applies ORDER BY ASC', async () => {
      const result = await adapter.query('SELECT * FROM products ORDER BY price ASC');
      const prices = result.rows.map(r => r['price'] as number);
      expect(prices[0]).toBeLessThanOrEqual(prices[1]);
    });

    it('applies ORDER BY DESC', async () => {
      const result = await adapter.query('SELECT * FROM products ORDER BY price DESC');
      const prices = result.rows.map(r => r['price'] as number);
      expect(prices[0]).toBeGreaterThanOrEqual(prices[1]);
    });

    it('applies LIMIT', async () => {
      const result = await adapter.query('SELECT * FROM products LIMIT 2');
      expect(result.rows).toHaveLength(2);
    });

    it('applies OFFSET', async () => {
      const all = await adapter.query('SELECT * FROM products ORDER BY id ASC');
      const offset = await adapter.query('SELECT * FROM products ORDER BY id ASC OFFSET 2');
      expect(offset.rows[0]).toEqual(all.rows[2]);
    });

    it('applies LIMIT + OFFSET', async () => {
      const result = await adapter.query('SELECT * FROM products ORDER BY id ASC LIMIT 2 OFFSET 1');
      expect(result.rows).toHaveLength(2);
      expect(result.rows[0]['id']).toBe(2);
    });

    it('includes duration in result', async () => {
      const result = await adapter.query('SELECT * FROM products');
      expect(result.duration).toBeGreaterThanOrEqual(0);
    });
  });

  // ---------------------------------------------------------------------------
  // UPDATE
  // ---------------------------------------------------------------------------

  describe('UPDATE', () => {
    beforeEach(() => {
      adapter.seedTable('items', [
        { id: 1, name: 'Alpha', value: 10 },
        { id: 2, name: 'Beta', value: 20 },
      ]);
    });

    it('updates matching rows', async () => {
      await adapter.execute('UPDATE items SET value = ? WHERE id = ?', [99, 1]);
      const result = await adapter.query('SELECT * FROM items WHERE id = ?', [1]);
      expect(result.rows[0]['value']).toBe(99);
    });

    it('returns rowCount of updated rows', async () => {
      const result = await adapter.execute('UPDATE items SET value = ? WHERE value > ?', [0, 5]);
      expect(result.rowCount).toBe(2);
    });

    it('updates multiple rows matching WHERE', async () => {
      adapter.seedTable('items', [
        { id: 1, name: 'A', value: 5 },
        { id: 2, name: 'B', value: 5 },
        { id: 3, name: 'C', value: 10 },
      ]);
      await adapter.execute('UPDATE items SET name = ? WHERE value = ?', ['Updated', 5]);
      const result = await adapter.query('SELECT * FROM items WHERE name = ?', ['Updated']);
      expect(result.rows).toHaveLength(2);
    });
  });

  // ---------------------------------------------------------------------------
  // DELETE
  // ---------------------------------------------------------------------------

  describe('DELETE', () => {
    beforeEach(() => {
      adapter.seedTable('records', [
        { id: 1, type: 'a' },
        { id: 2, type: 'b' },
        { id: 3, type: 'a' },
      ]);
    });

    it('deletes matching rows', async () => {
      await adapter.execute('DELETE FROM records WHERE type = ?', ['a']);
      const result = await adapter.query('SELECT * FROM records');
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0]['type']).toBe('b');
    });

    it('returns rowCount of deleted rows', async () => {
      const result = await adapter.execute('DELETE FROM records WHERE type = ?', ['a']);
      expect(result.rowCount).toBe(2);
    });

    it('deletes all rows when no WHERE', async () => {
      await adapter.execute('DELETE FROM records');
      const result = await adapter.query('SELECT * FROM records');
      expect(result.rows).toHaveLength(0);
    });
  });

  // ---------------------------------------------------------------------------
  // DDL
  // ---------------------------------------------------------------------------

  describe('DDL', () => {
    it('creates a table via CREATE TABLE', async () => {
      await adapter.execute('CREATE TABLE new_table (id INTEGER, name VARCHAR(255))');
      const result = await adapter.query('SELECT * FROM new_table');
      expect(result.rows).toEqual([]);
    });

    it('CREATE TABLE IF NOT EXISTS does not throw if table exists', async () => {
      adapter.createTable('existing');
      await expect(
        adapter.execute('CREATE TABLE IF NOT EXISTS existing (id INTEGER)'),
      ).resolves.not.toThrow();
    });

    it('drops a table via DROP TABLE', async () => {
      adapter.createTable('temp_table');
      await adapter.execute('DROP TABLE temp_table');
      const result = await adapter.query('SELECT * FROM temp_table');
      expect(result.rows).toEqual([]);
    });

    it('renames a table', async () => {
      adapter.seedTable('old_name', [{ id: 1 }]);
      await adapter.execute('RENAME TABLE old_name TO new_name');
      const result = await adapter.query('SELECT * FROM new_name');
      expect(result.rows).toHaveLength(1);
    });
  });

  // ---------------------------------------------------------------------------
  // Transactions
  // ---------------------------------------------------------------------------

  describe('transactions', () => {
    it('commits a transaction', async () => {
      await adapter.beginTransaction();
      await adapter.execute('INSERT INTO tx_test (name) VALUES (?)', ['committed']);
      await adapter.commitTransaction();
      const result = await adapter.query('SELECT * FROM tx_test');
      expect(result.rows).toHaveLength(1);
    });

    it('rolls back a transaction', async () => {
      adapter.seedTable('tx_items', []);
      await adapter.beginTransaction();
      await adapter.execute('INSERT INTO tx_items (name) VALUES (?)', ['will_rollback']);
      await adapter.rollbackTransaction();
      const result = await adapter.query('SELECT * FROM tx_items');
      expect(result.rows).toHaveLength(0);
    });

    it('throws when beginning nested transaction', async () => {
      await adapter.beginTransaction();
      await expect(adapter.beginTransaction()).rejects.toThrow();
      await adapter.rollbackTransaction();
    });
  });

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  describe('helper methods', () => {
    it('seedTable populates rows', () => {
      adapter.seedTable('seeded', [{ id: 1 }, { id: 2 }]);
      expect(adapter.getTable('seeded')).toHaveLength(2);
    });

    it('getTable returns empty array for unknown table', () => {
      expect(adapter.getTable('nonexistent')).toEqual([]);
    });

    it('reset clears all tables', () => {
      adapter.seedTable('a', [{ id: 1 }]);
      adapter.seedTable('b', [{ id: 2 }]);
      adapter.reset();
      expect(adapter.getTable('a')).toEqual([]);
      expect(adapter.getTable('b')).toEqual([]);
    });

    it('dropTable removes a table', () => {
      adapter.createTable('to_drop');
      adapter.dropTable('to_drop');
      expect(adapter.getTable('to_drop')).toEqual([]);
    });
  });
});
