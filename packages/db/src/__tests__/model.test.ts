/**
 * Tests for Model (ORM / Active Record)
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { Model } from '../model.js';
import { MemoryAdapter } from '../memory-adapter.js';
import type { ModelAttributes } from '../types.js';

// ---------------------------------------------------------------------------
// Test models
// ---------------------------------------------------------------------------

class User extends Model {
  static tableName = 'users';
  static primaryKey = 'id';
  static timestamps = true;
  static softDelete = false;
  static relations = {
    posts: Model.hasMany('Post', 'user_id', 'id'),
    profile: Model.hasOne('Profile', 'user_id', 'id'),
  };

  get name(): string { return this.get('name') as string; }
  get email(): string { return this.get('email') as string; }
  get age(): number { return this.get('age') as number; }
}

class Post extends Model {
  static tableName = 'posts';
  static primaryKey = 'id';
  static timestamps = true;
  static softDelete = false;
  static relations = {
    author: Model.belongsTo('User', 'user_id', 'id'),
  };

  get title(): string { return this.get('title') as string; }
}

class Profile extends Model {
  static tableName = 'profiles';
  static primaryKey = 'id';
  static timestamps = false;
  static softDelete = false;

  get bio(): string { return this.get('bio') as string; }
}

class SoftItem extends Model {
  static tableName = 'soft_items';
  static primaryKey = 'id';
  static timestamps = false;
  static softDelete = true;
  static deletedAtColumn = 'deleted_at';
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

let adapter: MemoryAdapter;

function setupAdapter() {
  adapter = new MemoryAdapter();
  adapter.connect();

  adapter.seedTable('users', []);
  adapter.seedTable('posts', []);
  adapter.seedTable('profiles', []);
  adapter.seedTable('soft_items', []);

  User.configure(adapter);
  Post.configure(adapter);
  Profile.configure(adapter);
  SoftItem.configure(adapter);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Model', () => {
  beforeEach(() => {
    setupAdapter();
  });

  // ---------------------------------------------------------------------------
  // Instance basics
  // ---------------------------------------------------------------------------

  describe('instance', () => {
    it('constructs with attributes', () => {
      const user = new User({ name: 'Alice', age: 30 });
      expect(user.get('name')).toBe('Alice');
      expect(user.get('age')).toBe(30);
    });

    it('set() updates attribute', () => {
      const user = new User({ name: 'Alice' });
      user.set('name', 'Bob');
      expect(user.get('name')).toBe('Bob');
    });

    it('toJSON() returns plain object', () => {
      const user = new User({ name: 'Alice', age: 30 });
      const json = user.toJSON();
      expect(json).toEqual({ name: 'Alice', age: 30 });
    });

    it('isDirty() returns false for new instance', () => {
      const user = new User({ name: 'Alice' });
      expect(user.isDirty()).toBe(false);
    });

    it('isDirty() returns true after set()', () => {
      const user = new User({ name: 'Alice' });
      // Mark as not new to simulate loaded record
      (user as unknown as { _isNew: boolean })._isNew = false;
      (user as unknown as { _original: ModelAttributes })._original = { name: 'Alice' };
      user.set('name', 'Bob');
      expect(user.isDirty('name')).toBe(true);
    });
  });

  // ---------------------------------------------------------------------------
  // create()
  // ---------------------------------------------------------------------------

  describe('create()', () => {
    it('inserts a record and returns instance', async () => {
      const user = await User.create({ name: 'Alice', email: 'alice@test.com', age: 30 });
      expect(user).toBeInstanceOf(User);
      expect(user.get('name')).toBe('Alice');
    });

    it('auto-assigns primary key', async () => {
      const user = await User.create({ name: 'Alice' });
      expect(user.getPrimaryKey()).toBeDefined();
    });

    it('adds timestamps when enabled', async () => {
      const user = await User.create({ name: 'Alice' });
      expect(user.get('created_at')).toBeDefined();
      expect(user.get('updated_at')).toBeDefined();
    });

    it('calls beforeCreate hook', async () => {
      let hookCalled = false;
      User.hooks.beforeCreate = async (data) => {
        hookCalled = true;
        return data;
      };
      await User.create({ name: 'HookTest' });
      expect(hookCalled).toBe(true);
      User.hooks.beforeCreate = undefined;
    });

    it('calls afterCreate hook', async () => {
      let hookCalled = false;
      User.hooks.afterCreate = async () => { hookCalled = true; };
      await User.create({ name: 'HookTest' });
      expect(hookCalled).toBe(true);
      User.hooks.afterCreate = undefined;
    });
  });

  // ---------------------------------------------------------------------------
  // find()
  // ---------------------------------------------------------------------------

  describe('find()', () => {
    it('finds a record by id', async () => {
      adapter.seedTable('users', [{ id: 1, name: 'Alice', created_at: null, updated_at: null }]);
      const user = await User.find(1);
      expect(user).not.toBeNull();
      expect(user!.get('name')).toBe('Alice');
    });

    it('returns null when record not found', async () => {
      const user = await User.find(999);
      expect(user).toBeNull();
    });

    it('findOrFail throws when not found', async () => {
      await expect(User.findOrFail(999)).rejects.toThrow();
    });
  });

  // ---------------------------------------------------------------------------
  // findBy()
  // ---------------------------------------------------------------------------

  describe('findBy()', () => {
    it('finds by conditions', async () => {
      adapter.seedTable('users', [
        { id: 1, name: 'Alice', email: 'alice@test.com', created_at: null, updated_at: null },
        { id: 2, name: 'Bob', email: 'bob@test.com', created_at: null, updated_at: null },
      ]);

      const user = await User.findBy({ name: 'Bob' });
      expect(user).not.toBeNull();
      expect(user!.get('email')).toBe('bob@test.com');
    });

    it('returns null when no match', async () => {
      const user = await User.findBy({ name: 'Nonexistent' });
      expect(user).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // findAll()
  // ---------------------------------------------------------------------------

  describe('findAll()', () => {
    it('returns all records', async () => {
      adapter.seedTable('users', [
        { id: 1, name: 'Alice', created_at: null, updated_at: null },
        { id: 2, name: 'Bob', created_at: null, updated_at: null },
      ]);

      const users = await User.findAll();
      expect(users).toHaveLength(2);
    });

    it('filters by conditions', async () => {
      adapter.seedTable('users', [
        { id: 1, name: 'Alice', role: 'admin', created_at: null, updated_at: null },
        { id: 2, name: 'Bob', role: 'user', created_at: null, updated_at: null },
      ]);

      const admins = await User.findAll({ role: 'admin' });
      expect(admins).toHaveLength(1);
      expect(admins[0].get('name')).toBe('Alice');
    });

    it('applies limit', async () => {
      adapter.seedTable('users', [
        { id: 1, name: 'A', created_at: null, updated_at: null },
        { id: 2, name: 'B', created_at: null, updated_at: null },
        { id: 3, name: 'C', created_at: null, updated_at: null },
      ]);

      const users = await User.findAll({}, { limit: 2 });
      expect(users).toHaveLength(2);
    });
  });

  // ---------------------------------------------------------------------------
  // count() / exists()
  // ---------------------------------------------------------------------------

  describe('count() / exists()', () => {
    it('counts records', async () => {
      adapter.seedTable('users', [
        { id: 1, name: 'A', created_at: null, updated_at: null },
        { id: 2, name: 'B', created_at: null, updated_at: null },
      ]);
      expect(await User.count()).toBe(2);
    });

    it('exists() returns true when record found', async () => {
      adapter.seedTable('users', [{ id: 1, name: 'Alice', created_at: null, updated_at: null }]);
      expect(await User.exists({ name: 'Alice' })).toBe(true);
    });

    it('exists() returns false when not found', async () => {
      expect(await User.exists({ name: 'Ghost' })).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // update()
  // ---------------------------------------------------------------------------

  describe('update()', () => {
    it('updates a record', async () => {
      adapter.seedTable('users', [{ id: 1, name: 'Alice', age: 30, created_at: null, updated_at: null }]);
      const user = await User.find(1);
      await user!.update({ age: 31 });
      const updated = await User.find(1);
      expect(updated!.get('age')).toBe(31);
    });

    it('calls beforeUpdate hook', async () => {
      adapter.seedTable('users', [{ id: 1, name: 'Alice', created_at: null, updated_at: null }]);
      let called = false;
      User.hooks.beforeUpdate = async (data) => { called = true; return data; };
      const user = await User.find(1);
      await user!.update({ name: 'Alicia' });
      expect(called).toBe(true);
      User.hooks.beforeUpdate = undefined;
    });
  });

  // ---------------------------------------------------------------------------
  // delete()
  // ---------------------------------------------------------------------------

  describe('delete()', () => {
    it('hard deletes a record', async () => {
      adapter.seedTable('users', [{ id: 1, name: 'Alice', created_at: null, updated_at: null }]);
      const user = await User.find(1);
      await user!.delete();
      const found = await User.find(1);
      expect(found).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // save()
  // ---------------------------------------------------------------------------

  describe('save()', () => {
    it('inserts a new record on save()', async () => {
      const user = new User({ name: 'NewUser' });
      await user.save();
      const found = await User.findBy({ name: 'NewUser' });
      expect(found).not.toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // Soft delete
  // ---------------------------------------------------------------------------

  describe('soft delete', () => {
    it('soft deletes by setting deleted_at', async () => {
      adapter.seedTable('soft_items', [{ id: 1, name: 'Widget', deleted_at: null }]);
      const item = await SoftItem.find(1);
      await item!.delete();

      // Should not appear in regular findAll
      const found = await SoftItem.findAll();
      expect(found).toHaveLength(0);
    });

    it('withTrashed() returns soft-deleted records', async () => {
      adapter.seedTable('soft_items', [
        { id: 1, name: 'Widget', deleted_at: '2024-01-01' },
        { id: 2, name: 'Gadget', deleted_at: null },
      ]);

      const all = await SoftItem.withTrashed();
      expect(all).toHaveLength(2);
    });

    it('onlyTrashed() returns only soft-deleted records', async () => {
      adapter.seedTable('soft_items', [
        { id: 1, name: 'Widget', deleted_at: '2024-01-01' },
        { id: 2, name: 'Gadget', deleted_at: null },
      ]);

      const trashed = await SoftItem.onlyTrashed();
      expect(trashed).toHaveLength(1);
      expect(trashed[0].get('name')).toBe('Widget');
    });

    it('restore() clears deleted_at', async () => {
      adapter.seedTable('soft_items', [{ id: 1, name: 'Widget', deleted_at: '2024-01-01' }]);
      const item = (await SoftItem.withTrashed())[0];
      await item!.restore();
      expect(item!.get('deleted_at')).toBeNull();
    });
  });

  // ---------------------------------------------------------------------------
  // configure()
  // ---------------------------------------------------------------------------

  describe('configure()', () => {
    it('throws when no adapter configured', () => {
      class Orphan extends Model {
        static tableName = 'orphans';
      }
      expect(() => Orphan.getAdapter()).toThrow();
    });
  });
});
