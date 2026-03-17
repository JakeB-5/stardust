import { describe, it, expect, beforeEach } from 'vitest';
import {
  RBAC,
  RBACError,
  RoleNotFoundError,
  CircularRoleInheritanceError,
  MemoryRBACStore,
} from '../rbac.js';

describe('MemoryRBACStore', () => {
  let store: MemoryRBACStore;

  beforeEach(() => {
    store = new MemoryRBACStore();
  });

  it('assigns and retrieves roles', async () => {
    await store.assignRole('user-1', 'admin');
    const roles = await store.getUserRoles('user-1');
    expect(roles).toContain('admin');
  });

  it('removes a role', async () => {
    await store.assignRole('user-1', 'editor');
    await store.removeRole('user-1', 'editor');
    expect(await store.getUserRoles('user-1')).not.toContain('editor');
  });

  it('clears all roles for a user', async () => {
    await store.assignRole('user-1', 'admin');
    await store.assignRole('user-1', 'viewer');
    await store.clearRoles('user-1');
    expect(await store.getUserRoles('user-1')).toHaveLength(0);
  });

  it('returns empty array for user with no roles', async () => {
    expect(await store.getUserRoles('unknown')).toHaveLength(0);
  });
});

describe('RBAC', () => {
  let rbac: RBAC;

  beforeEach(() => {
    rbac = new RBAC();
    rbac.defineRole('viewer', ['posts.read', 'users.read']);
    rbac.defineRole('editor', ['posts.write', 'posts.delete'], ['viewer']);
    rbac.defineRole('admin', ['*'], ['editor']);
  });

  // -------------------------------------------------------------------------
  // defineRole
  // -------------------------------------------------------------------------

  describe('defineRole', () => {
    it('registers a role', () => {
      rbac.defineRole('moderator', ['comments.*']);
      expect(rbac.getRoleNames()).toContain('moderator');
    });

    it('allows redefining a role', () => {
      rbac.defineRole('viewer', ['new.permission']);
      // Cache should be cleared
      expect(rbac.getRoleNames()).toContain('viewer');
    });

    it('returns this for chaining', () => {
      const result = rbac.defineRole('temp', []);
      expect(result).toBe(rbac);
    });
  });

  // -------------------------------------------------------------------------
  // assignRole / removeRole
  // -------------------------------------------------------------------------

  describe('assignRole', () => {
    it('assigns a role to a user', async () => {
      await rbac.assignRole('user-1', 'viewer');
      const roles = await rbac.getUserRoles('user-1');
      expect(roles).toContain('viewer');
    });

    it('throws RoleNotFoundError for undefined role', async () => {
      await expect(rbac.assignRole('user-1', 'nonexistent')).rejects.toThrow(RoleNotFoundError);
    });
  });

  describe('removeRole', () => {
    it('removes an assigned role', async () => {
      await rbac.assignRole('user-1', 'viewer');
      await rbac.removeRole('user-1', 'viewer');
      expect(await rbac.getUserRoles('user-1')).not.toContain('viewer');
    });
  });

  // -------------------------------------------------------------------------
  // hasRole
  // -------------------------------------------------------------------------

  describe('hasRole', () => {
    it('returns true for directly assigned role', async () => {
      await rbac.assignRole('user-1', 'editor');
      expect(await rbac.hasRole('user-1', 'editor')).toBe(true);
    });

    it('returns false for unassigned role', async () => {
      await rbac.assignRole('user-1', 'viewer');
      expect(await rbac.hasRole('user-1', 'admin')).toBe(false);
    });

    it('returns true for inherited role', async () => {
      // editor inherits from viewer
      await rbac.assignRole('user-1', 'editor');
      expect(await rbac.hasRole('user-1', 'viewer')).toBe(true);
    });

    it('admin inherits editor which inherits viewer', async () => {
      await rbac.assignRole('user-1', 'admin');
      expect(await rbac.hasRole('user-1', 'viewer')).toBe(true);
      expect(await rbac.hasRole('user-1', 'editor')).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // hasPermission
  // -------------------------------------------------------------------------

  describe('hasPermission', () => {
    it('viewer can read posts', async () => {
      await rbac.assignRole('user-1', 'viewer');
      expect(await rbac.hasPermission('user-1', 'posts.read')).toBe(true);
    });

    it('viewer cannot write posts', async () => {
      await rbac.assignRole('user-1', 'viewer');
      expect(await rbac.hasPermission('user-1', 'posts.write')).toBe(false);
    });

    it('editor can write posts (direct)', async () => {
      await rbac.assignRole('user-1', 'editor');
      expect(await rbac.hasPermission('user-1', 'posts.write')).toBe(true);
    });

    it('editor inherits viewer read permission', async () => {
      await rbac.assignRole('user-1', 'editor');
      expect(await rbac.hasPermission('user-1', 'posts.read')).toBe(true);
    });

    it('admin wildcard grants all permissions', async () => {
      await rbac.assignRole('user-1', 'admin');
      expect(await rbac.hasPermission('user-1', 'anything.at.all')).toBe(true);
    });

    it('resource wildcard matches resource actions', async () => {
      rbac.defineRole('postmaster', ['posts.*']);
      await rbac.assignRole('user-2', 'postmaster');
      expect(await rbac.hasPermission('user-2', 'posts.read')).toBe(true);
      expect(await rbac.hasPermission('user-2', 'posts.write')).toBe(true);
      expect(await rbac.hasPermission('user-2', 'users.read')).toBe(false);
    });

    it('returns false for user with no roles', async () => {
      expect(await rbac.hasPermission('no-roles', 'posts.read')).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // hasAllPermissions / hasAnyPermission
  // -------------------------------------------------------------------------

  describe('hasAllPermissions', () => {
    it('returns true when user has all permissions', async () => {
      await rbac.assignRole('user-1', 'editor');
      expect(await rbac.hasAllPermissions('user-1', ['posts.read', 'posts.write'])).toBe(true);
    });

    it('returns false when user is missing one permission', async () => {
      await rbac.assignRole('user-1', 'viewer');
      expect(await rbac.hasAllPermissions('user-1', ['posts.read', 'posts.write'])).toBe(false);
    });
  });

  describe('hasAnyPermission', () => {
    it('returns true when user has at least one permission', async () => {
      await rbac.assignRole('user-1', 'viewer');
      expect(await rbac.hasAnyPermission('user-1', ['posts.write', 'posts.read'])).toBe(true);
    });

    it('returns false when user has none of the permissions', async () => {
      await rbac.assignRole('user-1', 'viewer');
      expect(await rbac.hasAnyPermission('user-1', ['posts.write', 'system.admin'])).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // getUserPermissions
  // -------------------------------------------------------------------------

  describe('getUserPermissions', () => {
    it('returns all effective permissions for a user', async () => {
      await rbac.assignRole('user-1', 'editor');
      const perms = await rbac.getUserPermissions('user-1');
      expect(perms).toContain('posts.read');
      expect(perms).toContain('posts.write');
      expect(perms).toContain('users.read');
    });
  });

  // -------------------------------------------------------------------------
  // validateHierarchy
  // -------------------------------------------------------------------------

  describe('validateHierarchy', () => {
    it('does not throw for valid hierarchy', () => {
      expect(() => rbac.validateHierarchy()).not.toThrow();
    });

    it('throws CircularRoleInheritanceError for circular hierarchy', () => {
      const badRbac = new RBAC();
      badRbac.defineRole('a', [], ['b']);
      badRbac.defineRole('b', [], ['a']);
      expect(() => badRbac.validateHierarchy()).toThrow(CircularRoleInheritanceError);
    });
  });

  // -------------------------------------------------------------------------
  // guard middleware factories
  // -------------------------------------------------------------------------

  describe('guard middleware', () => {
    const makeCtx = (userId?: string) => ({
      state: userId ? { user: { id: userId } } : {},
      throw: (code: number, msg: string) => {
        const err = Object.assign(new Error(msg), { statusCode: code });
        throw err;
      },
    });

    it('guard allows user with permission', async () => {
      await rbac.assignRole('user-1', 'viewer');
      const mw = rbac.guard('posts.read');
      const ctx = makeCtx('user-1');
      let nextCalled = false;
      await mw(ctx as never, async () => { nextCalled = true; });
      expect(nextCalled).toBe(true);
    });

    it('guard throws 403 for user without permission', async () => {
      await rbac.assignRole('user-1', 'viewer');
      const mw = rbac.guard('posts.write');
      const ctx = makeCtx('user-1');
      await expect(mw(ctx as never, async () => {})).rejects.toThrow();
    });

    it('guard throws 401 for unauthenticated user', async () => {
      const mw = rbac.guard('posts.read');
      const ctx = makeCtx(); // no user
      await expect(mw(ctx as never, async () => {})).rejects.toThrow();
    });
  });
});
