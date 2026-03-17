/**
 * @stardust/auth - Role-Based Access Control (RBAC)
 *
 * Supports role definitions, role hierarchy (inheritance), permission wildcards,
 * and middleware factories for route-level authorization.
 */

import type { RoleDefinition, UserRoleAssignment, RBACStore } from './types.js';
import type { Middleware } from '@stardust/http';

export type { RoleDefinition, RBACStore };

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class RBACError extends Error {
  readonly code: string;

  constructor(message: string, code = 'RBAC_ERROR') {
    super(message);
    this.name = 'RBACError';
    this.code = code;
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

export class RoleNotFoundError extends RBACError {
  constructor(role: string) {
    super(`Role '${role}' is not defined`, 'ROLE_NOT_FOUND');
    this.name = 'RoleNotFoundError';
  }
}

export class CircularRoleInheritanceError extends RBACError {
  constructor(chain: string[]) {
    super(`Circular role inheritance detected: ${chain.join(' -> ')}`, 'CIRCULAR_ROLE');
    this.name = 'CircularRoleInheritanceError';
  }
}

// ---------------------------------------------------------------------------
// In-Memory RBAC Store
// ---------------------------------------------------------------------------

export class MemoryRBACStore implements RBACStore {
  private readonly _assignments = new Map<string, Set<string>>();

  async getUserRoles(userId: string): Promise<string[]> {
    return [...(this._assignments.get(userId) ?? [])];
  }

  async assignRole(userId: string, role: string): Promise<void> {
    if (!this._assignments.has(userId)) {
      this._assignments.set(userId, new Set());
    }
    this._assignments.get(userId)!.add(role);
  }

  async removeRole(userId: string, role: string): Promise<void> {
    this._assignments.get(userId)?.delete(role);
  }

  async clearRoles(userId: string): Promise<void> {
    this._assignments.delete(userId);
  }

  /** Return all user IDs with a given role. */
  getUsersWithRole(role: string): string[] {
    const result: string[] = [];
    for (const [userId, roles] of this._assignments.entries()) {
      if (roles.has(role)) result.push(userId);
    }
    return result;
  }

  clear(): void {
    this._assignments.clear();
  }
}

// ---------------------------------------------------------------------------
// Permission matching helpers
// ---------------------------------------------------------------------------

/**
 * Check whether a permission string matches a pattern.
 * Supports wildcards: '*' matches everything; 'resource.*' matches any action on resource.
 *
 * Examples:
 *   matchPermission('*', 'users.read')           => true
 *   matchPermission('users.*', 'users.read')      => true
 *   matchPermission('users.*', 'posts.read')      => false
 *   matchPermission('users.read', 'users.read')   => true
 *   matchPermission('users.read', 'users.write')  => false
 */
function matchPermission(pattern: string, permission: string): boolean {
  if (pattern === '*') return true;
  if (pattern === permission) return true;

  // Handle 'resource.*' wildcard
  if (pattern.endsWith('.*')) {
    const prefix = pattern.slice(0, -2); // strip '.*'
    return permission === prefix || permission.startsWith(`${prefix}.`);
  }

  return false;
}

/**
 * Check whether a set of permissions (from role definitions) satisfies
 * the required permission, supporting wildcards.
 */
function hasPermissionInSet(grantedPermissions: string[], required: string): boolean {
  return grantedPermissions.some((p) => matchPermission(p, required));
}

// ---------------------------------------------------------------------------
// RBAC
// ---------------------------------------------------------------------------

/**
 * Role-Based Access Control manager.
 *
 * @example
 * ```ts
 * const rbac = new RBAC();
 *
 * rbac.defineRole('viewer', ['posts.read', 'users.read']);
 * rbac.defineRole('editor', ['posts.*'], ['viewer']);
 * rbac.defineRole('admin', ['*'], ['editor']);
 *
 * await rbac.assignRole('user-1', 'editor');
 * const can = await rbac.hasPermission('user-1', 'posts.write'); // true
 * ```
 */
export class RBAC {
  private readonly _roles = new Map<string, RoleDefinition>();
  private readonly _store: RBACStore;
  // Cache of expanded permissions per role (invalidated on defineRole)
  private readonly _permCache = new Map<string, Set<string>>();

  constructor(store: RBACStore = new MemoryRBACStore()) {
    this._store = store;
  }

  // -------------------------------------------------------------------------
  // defineRole
  // -------------------------------------------------------------------------

  /**
   * Define or redefine a role with its permissions and optional parent roles.
   *
   * @param name        - Unique role name.
   * @param permissions - Array of permission strings; supports '*' and 'resource.*'.
   * @param inherits    - Parent roles this role inherits from.
   */
  defineRole(name: string, permissions: string[], inherits: string[] = []): this {
    this._roles.set(name, { name, permissions, inherits });
    // Invalidate permission cache
    this._permCache.clear();
    return this;
  }

  /**
   * Remove a role definition.
   */
  undefineRole(name: string): boolean {
    const removed = this._roles.delete(name);
    if (removed) this._permCache.clear();
    return removed;
  }

  /**
   * Check whether a role is defined.
   */
  hasRole_definition(name: string): boolean {
    return this._roles.has(name);
  }

  /**
   * Get all defined role names.
   */
  getRoleNames(): string[] {
    return [...this._roles.keys()];
  }

  // -------------------------------------------------------------------------
  // assignRole / removeRole
  // -------------------------------------------------------------------------

  /**
   * Assign a role to a user.
   *
   * @throws {RoleNotFoundError} if the role is not defined.
   */
  async assignRole(userId: string, role: string): Promise<void> {
    if (!this._roles.has(role)) {
      throw new RoleNotFoundError(role);
    }
    await this._store.assignRole(userId, role);
  }

  /**
   * Remove a role from a user.
   */
  async removeRole(userId: string, role: string): Promise<void> {
    await this._store.removeRole(userId, role);
  }

  /**
   * Remove all roles from a user.
   */
  async clearRoles(userId: string): Promise<void> {
    await this._store.clearRoles(userId);
  }

  // -------------------------------------------------------------------------
  // hasRole
  // -------------------------------------------------------------------------

  /**
   * Check whether a user has a specific role (direct or inherited).
   */
  async hasRole(userId: string, role: string): Promise<boolean> {
    const userRoles = await this._store.getUserRoles(userId);
    // Check direct assignment
    if (userRoles.includes(role)) return true;
    // Check if any assigned role inherits the target role
    for (const assignedRole of userRoles) {
      if (this._roleInherits(assignedRole, role)) return true;
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // hasPermission
  // -------------------------------------------------------------------------

  /**
   * Check whether a user has a specific permission via their roles.
   */
  async hasPermission(userId: string, permission: string): Promise<boolean> {
    const userRoles = await this._store.getUserRoles(userId);
    for (const role of userRoles) {
      const permissions = this._getEffectivePermissions(role);
      if (hasPermissionInSet([...permissions], permission)) return true;
    }
    return false;
  }

  /**
   * Check whether a user has ALL of the given permissions.
   */
  async hasAllPermissions(userId: string, permissions: string[]): Promise<boolean> {
    for (const perm of permissions) {
      if (!(await this.hasPermission(userId, perm))) return false;
    }
    return true;
  }

  /**
   * Check whether a user has ANY of the given permissions.
   */
  async hasAnyPermission(userId: string, permissions: string[]): Promise<boolean> {
    for (const perm of permissions) {
      if (await this.hasPermission(userId, perm)) return true;
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // getUserRoles / getUserPermissions
  // -------------------------------------------------------------------------

  /**
   * Get all roles assigned to a user.
   */
  async getUserRoles(userId: string): Promise<string[]> {
    return this._store.getUserRoles(userId);
  }

  /**
   * Get the effective (expanded) set of permissions for a user
   * across all their assigned roles.
   */
  async getUserPermissions(userId: string): Promise<string[]> {
    const userRoles = await this._store.getUserRoles(userId);
    const permissions = new Set<string>();
    for (const role of userRoles) {
      for (const perm of this._getEffectivePermissions(role)) {
        permissions.add(perm);
      }
    }
    return [...permissions];
  }

  // -------------------------------------------------------------------------
  // guard — middleware factory
  // -------------------------------------------------------------------------

  /**
   * Create a middleware that requires the authenticated user to have
   * the given permission. Expects `ctx.state.user` to be set by authenticate().
   *
   * @param permission - Required permission string (supports wildcards).
   */
  guard(permission: string): Middleware {
    return async (ctx, next) => {
      const user = ctx.state['user'] as { id?: string } | undefined;
      if (!user?.id) {
        ctx.throw(401, 'Authentication required');
        return;
      }

      const allowed = await this.hasPermission(user.id, permission);
      if (!allowed) {
        ctx.throw(403, `Permission denied: '${permission}' required`);
        return;
      }

      await next();
    };
  }

  /**
   * Create a middleware that requires the user to have ALL given permissions.
   */
  guardAll(permissions: string[]): Middleware {
    return async (ctx, next) => {
      const user = ctx.state['user'] as { id?: string } | undefined;
      if (!user?.id) {
        ctx.throw(401, 'Authentication required');
        return;
      }

      const allowed = await this.hasAllPermissions(user.id, permissions);
      if (!allowed) {
        ctx.throw(403, `Permission denied: all of [${permissions.join(', ')}] required`);
        return;
      }

      await next();
    };
  }

  /**
   * Create a middleware that requires the user to have ANY of the given permissions.
   */
  guardAny(permissions: string[]): Middleware {
    return async (ctx, next) => {
      const user = ctx.state['user'] as { id?: string } | undefined;
      if (!user?.id) {
        ctx.throw(401, 'Authentication required');
        return;
      }

      const allowed = await this.hasAnyPermission(user.id, permissions);
      if (!allowed) {
        ctx.throw(403, `Permission denied: one of [${permissions.join(', ')}] required`);
        return;
      }

      await next();
    };
  }

  /**
   * Create a middleware that requires the user to have the given role.
   */
  guardRole(role: string): Middleware {
    return async (ctx, next) => {
      const user = ctx.state['user'] as { id?: string } | undefined;
      if (!user?.id) {
        ctx.throw(401, 'Authentication required');
        return;
      }

      const has = await this.hasRole(user.id, role);
      if (!has) {
        ctx.throw(403, `Role '${role}' required`);
        return;
      }

      await next();
    };
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  /**
   * Get effective permissions for a role, following inheritance.
   * Results are cached per role.
   */
  private _getEffectivePermissions(roleName: string, visiting: Set<string> = new Set()): Set<string> {
    const cached = this._permCache.get(roleName);
    if (cached) return cached;

    const role = this._roles.get(roleName);
    if (!role) return new Set();

    if (visiting.has(roleName)) {
      // Circular inheritance — return empty to break loop
      return new Set();
    }
    visiting.add(roleName);

    const permissions = new Set<string>(role.permissions);

    // Inherit from parent roles
    for (const parent of role.inherits ?? []) {
      const parentPerms = this._getEffectivePermissions(parent, visiting);
      for (const perm of parentPerms) {
        permissions.add(perm);
      }
    }

    visiting.delete(roleName);
    this._permCache.set(roleName, permissions);
    return permissions;
  }

  /**
   * Check whether roleName transitively inherits targetRole.
   */
  private _roleInherits(
    roleName: string,
    targetRole: string,
    visited: Set<string> = new Set(),
  ): boolean {
    if (visited.has(roleName)) return false;
    visited.add(roleName);

    const role = this._roles.get(roleName);
    if (!role) return false;

    for (const parent of role.inherits ?? []) {
      if (parent === targetRole) return true;
      if (this._roleInherits(parent, targetRole, visited)) return true;
    }

    return false;
  }

  /**
   * Validate that role hierarchy has no cycles.
   * @throws {CircularRoleInheritanceError} if a cycle is detected.
   */
  validateHierarchy(): void {
    for (const roleName of this._roles.keys()) {
      this._detectCycle(roleName, []);
    }
  }

  private _detectCycle(roleName: string, chain: string[]): void {
    if (chain.includes(roleName)) {
      throw new CircularRoleInheritanceError([...chain, roleName]);
    }
    const role = this._roles.get(roleName);
    if (!role) return;
    for (const parent of role.inherits ?? []) {
      this._detectCycle(parent, [...chain, roleName]);
    }
  }
}
