import { describe, it, expect, beforeEach } from 'vitest';
import {
  SessionManager,
  MemorySessionStore,
  SessionNotFoundError,
  SessionExpiredError,
} from '../session.js';

describe('MemorySessionStore', () => {
  let store: MemorySessionStore;

  beforeEach(() => {
    store = new MemorySessionStore();
  });

  it('stores and retrieves a session', async () => {
    const session = {
      id: 'sess-1',
      userId: 'user-1',
      data: { ip: '1.2.3.4' },
      createdAt: Date.now(),
      lastAccessedAt: Date.now(),
    };
    await store.set(session);
    const retrieved = await store.get('sess-1');
    expect(retrieved).not.toBeNull();
    expect(retrieved!.userId).toBe('user-1');
  });

  it('returns null for non-existent session', async () => {
    expect(await store.get('missing')).toBeNull();
  });

  it('deletes a session', async () => {
    await store.set({ id: 's1', userId: 'u1', data: {}, createdAt: Date.now(), lastAccessedAt: Date.now() });
    await store.delete('s1');
    expect(await store.get('s1')).toBeNull();
  });

  it('deletes all sessions for a user', async () => {
    await store.set({ id: 's1', userId: 'u1', data: {}, createdAt: Date.now(), lastAccessedAt: Date.now() });
    await store.set({ id: 's2', userId: 'u1', data: {}, createdAt: Date.now(), lastAccessedAt: Date.now() });
    await store.set({ id: 's3', userId: 'u2', data: {}, createdAt: Date.now(), lastAccessedAt: Date.now() });
    await store.deleteByUserId('u1');
    expect(await store.get('s1')).toBeNull();
    expect(await store.get('s2')).toBeNull();
    expect(await store.get('s3')).not.toBeNull();
  });

  it('auto-returns null for expired session on get', async () => {
    await store.set({
      id: 'exp-1',
      userId: 'u1',
      data: {},
      createdAt: Date.now() - 10000,
      lastAccessedAt: Date.now() - 10000,
      expiresAt: Date.now() - 1,
    });
    expect(await store.get('exp-1')).toBeNull();
  });

  it('touch updates lastAccessedAt and expiresAt', async () => {
    const now = Date.now();
    await store.set({ id: 's1', userId: 'u1', data: {}, createdAt: now, lastAccessedAt: now });
    const newExpiry = now + 60000;
    await store.touch('s1', newExpiry);
    const s = await store.get('s1');
    expect(s!.expiresAt).toBe(newExpiry);
  });

  it('prune removes expired sessions', async () => {
    await store.set({
      id: 'e1', userId: 'u1', data: {}, createdAt: Date.now(),
      lastAccessedAt: Date.now(), expiresAt: Date.now() - 1,
    });
    await store.set({
      id: 'v1', userId: 'u1', data: {}, createdAt: Date.now(),
      lastAccessedAt: Date.now(), expiresAt: Date.now() + 60000,
    });
    store.prune();
    expect(store.size).toBe(1);
  });
});

describe('SessionManager', () => {
  let manager: SessionManager;

  beforeEach(() => {
    manager = new SessionManager({ ttl: 3600 });
  });

  // -------------------------------------------------------------------------
  // create
  // -------------------------------------------------------------------------

  describe('create', () => {
    it('creates a session with correct userId', async () => {
      const session = await manager.create('user-1');
      expect(session.userId).toBe('user-1');
    });

    it('generates a non-empty session id', async () => {
      const session = await manager.create('user-1');
      expect(session.id.length).toBeGreaterThan(10);
    });

    it('stores initial data', async () => {
      const session = await manager.create('user-1', { plan: 'pro' });
      expect(session.data['plan']).toBe('pro');
    });

    it('sets expiresAt based on ttl', async () => {
      const before = Date.now();
      const session = await manager.create('user-1');
      const after = Date.now();
      const minExp = before + 3600 * 1000;
      const maxExp = after + 3600 * 1000;
      expect(session.expiresAt).toBeGreaterThanOrEqual(minExp);
      expect(session.expiresAt).toBeLessThanOrEqual(maxExp);
    });

    it('creates unique ids for multiple sessions', async () => {
      const s1 = await manager.create('user-1');
      const s2 = await manager.create('user-1');
      expect(s1.id).not.toBe(s2.id);
    });
  });

  // -------------------------------------------------------------------------
  // get
  // -------------------------------------------------------------------------

  describe('get', () => {
    it('retrieves an existing session', async () => {
      const created = await manager.create('user-1');
      const found = await manager.get(created.id);
      expect(found).not.toBeNull();
      expect(found!.id).toBe(created.id);
    });

    it('returns null for missing session', async () => {
      expect(await manager.get('nonexistent')).toBeNull();
    });

    it('getOrThrow throws SessionNotFoundError for missing session', async () => {
      await expect(manager.getOrThrow('missing')).rejects.toThrow(SessionNotFoundError);
    });
  });

  // -------------------------------------------------------------------------
  // update
  // -------------------------------------------------------------------------

  describe('update', () => {
    it('merges new data into session', async () => {
      const session = await manager.create('user-1', { foo: 'bar' });
      const updated = await manager.update(session.id, { baz: 'qux' });
      expect(updated.data['foo']).toBe('bar');
      expect(updated.data['baz']).toBe('qux');
    });

    it('overwrites existing keys', async () => {
      const session = await manager.create('user-1', { count: 1 });
      const updated = await manager.update(session.id, { count: 2 });
      expect(updated.data['count']).toBe(2);
    });

    it('throws SessionNotFoundError for missing session', async () => {
      await expect(manager.update('bad-id', { x: 1 })).rejects.toThrow(SessionNotFoundError);
    });
  });

  // -------------------------------------------------------------------------
  // replace
  // -------------------------------------------------------------------------

  describe('replace', () => {
    it('replaces data entirely', async () => {
      const session = await manager.create('user-1', { foo: 'bar', baz: 'qux' });
      const replaced = await manager.replace(session.id, { newKey: 'newVal' });
      expect(replaced.data['foo']).toBeUndefined();
      expect(replaced.data['newKey']).toBe('newVal');
    });
  });

  // -------------------------------------------------------------------------
  // destroy
  // -------------------------------------------------------------------------

  describe('destroy', () => {
    it('removes a session', async () => {
      const session = await manager.create('user-1');
      await manager.destroy(session.id);
      expect(await manager.get(session.id)).toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // destroyAll
  // -------------------------------------------------------------------------

  describe('destroyAll', () => {
    it('removes all sessions for a user', async () => {
      const s1 = await manager.create('user-1');
      const s2 = await manager.create('user-1');
      const s3 = await manager.create('user-2');
      await manager.destroyAll('user-1');
      expect(await manager.get(s1.id)).toBeNull();
      expect(await manager.get(s2.id)).toBeNull();
      expect(await manager.get(s3.id)).not.toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // exists
  // -------------------------------------------------------------------------

  describe('exists', () => {
    it('returns true for active session', async () => {
      const s = await manager.create('u1');
      expect(await manager.exists(s.id)).toBe(true);
    });

    it('returns false for missing session', async () => {
      expect(await manager.exists('no-such-id')).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // rolling
  // -------------------------------------------------------------------------

  describe('rolling sessions', () => {
    it('extends expiry on get when rolling=true', async () => {
      const mgr = new SessionManager({ ttl: 3600, rolling: true });
      const session = await mgr.create('u1');
      const firstExpiry = session.expiresAt;
      await new Promise((r) => setTimeout(r, 50));
      const refreshed = await mgr.get(session.id);
      expect(refreshed!.expiresAt).toBeGreaterThan(firstExpiry ?? 0);
    });
  });
});
