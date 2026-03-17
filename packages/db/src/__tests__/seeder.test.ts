/**
 * Tests for SeederRunner and Factory
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { SeederRunner, Factory, createSeeder, createFactory } from '../seeder.js';
import { MemoryAdapter } from '../memory-adapter.js';
import type { DatabaseAdapter } from '../types.js';

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

let adapter: MemoryAdapter;

beforeEach(async () => {
  adapter = new MemoryAdapter();
  await adapter.connect();
  adapter.seedTable('users', []);
  adapter.seedTable('products', []);
});

// ---------------------------------------------------------------------------
// SeederRunner
// ---------------------------------------------------------------------------

describe('SeederRunner', () => {
  describe('run()', () => {
    it('runs all registered seeders', async () => {
      const runner = new SeederRunner(adapter);
      const ran: string[] = [];

      runner.add('users', createSeeder(async () => { ran.push('users'); }));
      runner.add('products', createSeeder(async () => { ran.push('products'); }));

      const result = await runner.run();
      expect(result.ran).toContain('users');
      expect(result.ran).toContain('products');
      expect(result.errors).toHaveLength(0);
    });

    it('runs seeders in registration order', async () => {
      const runner = new SeederRunner(adapter);
      const order: string[] = [];

      runner.add('first', createSeeder(async () => { order.push('first'); }));
      runner.add('second', createSeeder(async () => { order.push('second'); }));
      runner.add('third', createSeeder(async () => { order.push('third'); }));

      await runner.run();
      expect(order).toEqual(['first', 'second', 'third']);
    });

    it('collects errors without stopping', async () => {
      const runner = new SeederRunner(adapter);

      runner.add('ok', createSeeder(async () => {}));
      runner.add('bad', createSeeder(async () => { throw new Error('seed error'); }));
      runner.add('ok2', createSeeder(async () => {}));

      const result = await runner.run();
      expect(result.ran).toContain('ok');
      expect(result.ran).toContain('ok2');
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].name).toBe('bad');
    });

    it('passes adapter to seeder run()', async () => {
      const runner = new SeederRunner(adapter);
      let receivedAdapter: DatabaseAdapter | null = null;

      runner.add('check', createSeeder(async (a) => { receivedAdapter = a; }));
      await runner.run();

      expect(receivedAdapter).toBe(adapter);
    });
  });

  describe('runOne()', () => {
    it('runs a single seeder by name', async () => {
      const runner = new SeederRunner(adapter);
      let ran = false;

      runner.add('single', createSeeder(async () => { ran = true; }));
      await runner.runOne('single');

      expect(ran).toBe(true);
    });

    it('throws when seeder not found', async () => {
      const runner = new SeederRunner(adapter);
      await expect(runner.runOne('nonexistent')).rejects.toThrow("Seeder 'nonexistent' not found");
    });
  });

  describe('addMany()', () => {
    it('adds multiple seeders at once', async () => {
      const runner = new SeederRunner(adapter);
      const ran: string[] = [];

      runner.addMany([
        { name: 'a', seeder: createSeeder(async () => { ran.push('a'); }) },
        { name: 'b', seeder: createSeeder(async () => { ran.push('b'); }) },
      ]);

      const result = await runner.run();
      expect(result.ran).toHaveLength(2);
    });
  });

  describe('clear()', () => {
    it('clears all seeders', async () => {
      const runner = new SeederRunner(adapter);
      runner.add('x', createSeeder(async () => {}));
      runner.clear();
      const result = await runner.run();
      expect(result.ran).toHaveLength(0);
    });
  });

  describe('real data seeding', () => {
    it('seeds rows into the database', async () => {
      const runner = new SeederRunner(adapter);

      runner.add('users', createSeeder(async (a) => {
        await a.execute('INSERT INTO users (name, email) VALUES (?, ?)', ['Alice', 'alice@test.com']);
        await a.execute('INSERT INTO users (name, email) VALUES (?, ?)', ['Bob', 'bob@test.com']);
      }));

      await runner.run();
      const result = await adapter.query('SELECT * FROM users');
      expect(result.rows).toHaveLength(2);
    });
  });
});

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

describe('Factory', () => {
  describe('define() / build()', () => {
    it('builds a single instance', () => {
      const factory = new Factory<{ name: string; email: string }>('users')
        .define((seq) => ({ name: `User ${seq}`, email: `user${seq}@test.com` }));

      const user = factory.build();
      expect(user.name).toBe('User 1');
      expect(user.email).toBe('user1@test.com');
    });

    it('increments sequence per build', () => {
      const factory = new Factory<{ id: number }>('items')
        .define((seq) => ({ id: seq }));

      const a = factory.build();
      const b = factory.build();
      expect(b.id).toBeGreaterThan(a.id);
    });

    it('applies overrides', () => {
      const factory = new Factory<{ name: string; role: string }>('users')
        .define((seq) => ({ name: `User ${seq}`, role: 'user' }));

      const admin = factory.build({ role: 'admin' });
      expect(admin.role).toBe('admin');
    });

    it('throws if no definition', () => {
      const factory = new Factory('users');
      expect(() => factory.build()).toThrow(/definition/i);
    });
  });

  describe('buildMany()', () => {
    it('builds multiple instances', () => {
      const factory = new Factory<{ id: number; name: string }>('items')
        .define((seq) => ({ id: seq, name: `Item ${seq}` }));

      const items = factory.buildMany(5);
      expect(items).toHaveLength(5);
      expect(items[4].id).toBe(5);
    });
  });

  describe('create()', () => {
    it('inserts and returns a persisted instance', async () => {
      const factory = new Factory<{ name: string; email: string }>('users', adapter)
        .define((seq) => ({ name: `User ${seq}`, email: `u${seq}@test.com` }));

      const user = await factory.create();
      expect(user.name).toBe('User 1');

      const rows = await adapter.query('SELECT * FROM users');
      expect(rows.rows).toHaveLength(1);
    });

    it('throws without adapter', async () => {
      const factory = new Factory<{ name: string }>('users')
        .define((seq) => ({ name: `User ${seq}` }));

      await expect(factory.create()).rejects.toThrow(/adapter/i);
    });

    it('applies overrides on create', async () => {
      const factory = new Factory<{ name: string; role: string }>('users', adapter)
        .define((seq) => ({ name: `User ${seq}`, role: 'user' }));

      const admin = await factory.create({ role: 'admin' });
      expect(admin.role).toBe('admin');
    });

    it('calls afterCreate hook', async () => {
      let hookCalled = false;
      const factory = new Factory<{ name: string }>('users', adapter)
        .define((seq) => ({ name: `User ${seq}` }))
        .afterCreate(async () => { hookCalled = true; });

      await factory.create();
      expect(hookCalled).toBe(true);
    });
  });

  describe('createMany()', () => {
    it('creates multiple persisted instances', async () => {
      const factory = new Factory<{ name: string }>('users', adapter)
        .define((seq) => ({ name: `Bulk User ${seq}` }));

      const users = await factory.createMany(3);
      expect(users).toHaveLength(3);

      const rows = await adapter.query('SELECT * FROM users');
      expect(rows.rows).toHaveLength(3);
    });
  });

  describe('resetSequence()', () => {
    it('resets sequence counter to 0', () => {
      const factory = new Factory<{ id: number }>('items')
        .define((seq) => ({ id: seq }));

      factory.build(); // seq=1
      factory.build(); // seq=2
      factory.resetSequence();
      const item = factory.build(); // seq=1 again
      expect(item.id).toBe(1);
    });
  });

  describe('setAdapter()', () => {
    it('sets adapter for persistence', async () => {
      const factory = new Factory<{ name: string }>('users')
        .define((seq) => ({ name: `User ${seq}` }));

      factory.setAdapter(adapter);
      const user = await factory.create();
      expect(user.name).toBe('User 1');
    });
  });
});

// ---------------------------------------------------------------------------
// createSeeder helper
// ---------------------------------------------------------------------------

describe('createSeeder()', () => {
  it('creates a Seeder with run method', async () => {
    let ran = false;
    const seeder = createSeeder(async () => { ran = true; });
    await seeder.run(adapter);
    expect(ran).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// createFactory helper
// ---------------------------------------------------------------------------

describe('createFactory()', () => {
  it('creates a factory with definition', () => {
    const factory = createFactory<{ name: string; seq: number }>(
      'items',
      (seq) => ({ name: `Item ${seq}`, seq }),
    );

    const item = factory.build();
    expect(item.seq).toBe(1);
    expect(item.name).toBe('Item 1');
  });

  it('creates a factory with adapter', async () => {
    const factory = createFactory<{ name: string }>(
      'users',
      (seq) => ({ name: `Created ${seq}` }),
      adapter,
    );

    await factory.create();
    const rows = await adapter.query('SELECT * FROM users');
    expect(rows.rows).toHaveLength(1);
  });
});
