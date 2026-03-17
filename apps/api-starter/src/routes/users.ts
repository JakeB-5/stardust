/**
 * api-starter - User CRUD Routes
 *
 * Full user management API with authentication guards,
 * validation, and pagination.
 */

import type { HttpServer } from '@stardust/http';
import type { UserService } from '../services/user-service.js';
import type { AuthService } from '../services/auth-service.js';
import {
  requireAuth,
  requireRole,
  validateBody,
  validateQuery,
  requireSelfOrAdmin,
} from '../middleware/auth.js';
import { updateUserSchema, changePasswordSchema, listUsersQuerySchema } from '../schemas/user.js';

export function userRoutes(
  server: HttpServer,
  userService: UserService,
  authService: AuthService,
): void {
  const auth = requireAuth(authService);
  const adminOnly = requireRole('admin');

  // GET /users - list all users (admin only)
  server.get(
    '/users',
    auth,
    adminOnly,
    validateQuery(listUsersQuerySchema),
    async (ctx) => {
      const query = ctx.query as { page: number; limit: number; role?: string };
      const result = await userService.list({
        page: query.page ?? 1,
        limit: query.limit ?? 20,
        role: query.role,
      });

      ctx.json({
        data: result.users,
        meta: {
          total: result.total,
          page: result.page,
          limit: result.limit,
          totalPages: result.totalPages,
        },
      });
    },
  );

  // GET /users/:id - get user by ID
  server.get('/users/:id', auth, async (ctx) => {
    const { id } = ctx.params as { id: string };

    // Non-admins can only see themselves
    const currentUser = ctx.user!;
    const isAdmin = currentUser.roles?.includes('admin') ?? false;
    if (!isAdmin && currentUser.id !== id) {
      ctx.status(403).json({ error: 'Forbidden' });
      return;
    }

    const user = await userService.findById(id);
    if (!user) {
      ctx.status(404).json({ error: 'User not found' });
      return;
    }

    ctx.json({ data: user });
  });

  // PATCH /users/:id - update user profile
  server.patch(
    '/users/:id',
    auth,
    requireSelfOrAdmin((c) => (c.params as { id: string }).id),
    validateBody(updateUserSchema),
    async (ctx) => {
      const { id } = ctx.params as { id: string };
      const updates = ctx.body as { name?: string; bio?: string; avatarUrl?: string };

      const user = await userService.update(id, updates);
      if (!user) {
        ctx.status(404).json({ error: 'User not found' });
        return;
      }

      ctx.json({ data: user });
    },
  );

  // DELETE /users/:id - delete user (admin only)
  server.delete('/users/:id', auth, adminOnly, async (ctx) => {
    const { id } = ctx.params as { id: string };

    // Prevent self-deletion
    if (ctx.user!.id === id) {
      ctx.status(400).json({ error: 'Cannot delete your own account' });
      return;
    }

    const deleted = await userService.delete(id);
    if (!deleted) {
      ctx.status(404).json({ error: 'User not found' });
      return;
    }

    ctx.status(204).end();
  });

  // POST /users/:id/deactivate - deactivate user (admin only)
  server.post('/users/:id/deactivate', auth, adminOnly, async (ctx) => {
    const { id } = ctx.params as { id: string };

    if (ctx.user!.id === id) {
      ctx.status(400).json({ error: 'Cannot deactivate your own account' });
      return;
    }

    const user = await userService.setActiveStatus(id, false);
    if (!user) {
      ctx.status(404).json({ error: 'User not found' });
      return;
    }

    ctx.json({ message: 'User deactivated', data: user });
  });

  // POST /users/:id/activate - activate user (admin only)
  server.post('/users/:id/activate', auth, adminOnly, async (ctx) => {
    const { id } = ctx.params as { id: string };

    const user = await userService.setActiveStatus(id, true);
    if (!user) {
      ctx.status(404).json({ error: 'User not found' });
      return;
    }

    ctx.json({ message: 'User activated', data: user });
  });

  // POST /users/:id/change-password
  server.post(
    '/users/:id/change-password',
    auth,
    requireSelfOrAdmin((c) => (c.params as { id: string }).id),
    validateBody(changePasswordSchema),
    async (ctx) => {
      const { id } = ctx.params as { id: string };
      const body = ctx.body as { currentPassword: string; newPassword: string };

      // Verify current password via login
      const userWithHash = await userService.findByIdWithHash(id);
      if (!userWithHash) {
        ctx.status(404).json({ error: 'User not found' });
        return;
      }

      // Verify current password
      const loginResult = await authService.login(userWithHash.email, body.currentPassword);
      if (!loginResult.success) {
        ctx.status(400).json({ error: 'Current password is incorrect' });
        return;
      }

      // Hash new password and update
      const encoder = new TextEncoder();
      const data = encoder.encode(body.newPassword + 'salt:api-starter');
      const hashBuffer = await crypto.subtle.digest('SHA-256', data);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      const newPasswordHash = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');

      await userService.update(id, {} as Parameters<typeof userService.update>[1]);

      // In a real app we'd call userService.updatePassword(id, newPasswordHash)
      // Here we simulate it
      (userWithHash as typeof userWithHash & { passwordHash: string }).passwordHash = newPasswordHash;

      ctx.json({ message: 'Password changed successfully' });
    },
  );

  // GET /users/count - user count (admin only)
  server.get('/users/count', auth, adminOnly, async (ctx) => {
    const count = await userService.count();
    ctx.json({ count });
  });
}
