/**
 * api-starter - Auth Middleware
 *
 * Route guards for authentication and authorization, plus
 * a body validation helper using @stardust/validation schemas.
 */

import type { Middleware } from '@stardust/http';
import type { Schema } from '@stardust/validation';
import type { AuthService } from '../services/auth-service.js';

declare module '@stardust/http' {
  interface Context {
    user?: import('@stardust/auth').AuthUser;
  }
}

/**
 * Require a valid JWT access token.
 * Attaches the decoded AuthUser to ctx.user on success.
 */
export function requireAuth(authService: AuthService): Middleware {
  return async (ctx, next) => {
    const authHeader = ctx.headers['authorization'];
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;

    if (!token) {
      ctx.status(401).json({ error: 'Authentication required' });
      return;
    }

    const user = await authService.verifyToken(token);
    if (!user) {
      ctx.status(401).json({ error: 'Invalid or expired token' });
      return;
    }

    ctx.user = user;
    await next();
  };
}

/**
 * Require one of the given roles.
 * Must be used after requireAuth.
 */
export function requireRole(...roles: string[]): Middleware {
  return async (ctx, next) => {
    const user = ctx.user;
    if (!user) {
      ctx.status(401).json({ error: 'Authentication required' });
      return;
    }

    const userRoles = user.roles ?? [];
    const hasRole = roles.some((r) => userRoles.includes(r));

    if (!hasRole) {
      ctx.status(403).json({
        error: `Forbidden: requires one of [${roles.join(', ')}]`,
      });
      return;
    }

    await next();
  };
}

/**
 * Validate request body against a validation schema.
 * Attaches the parsed body to ctx.body on success.
 */
export function validateBody<T>(schema: Schema<T>): Middleware {
  return async (ctx, next) => {
    const result = schema.safeParse(ctx.body);

    if (!result.success) {
      ctx.status(422).json({
        error: 'Validation failed',
        details: result.error?.issues?.map((issue: { path: unknown[]; message: string }) => ({
          path: issue.path,
          message: issue.message,
        })),
      });
      return;
    }

    ctx.body = result.data as typeof ctx.body;
    await next();
  };
}

/**
 * Validate query parameters against a validation schema.
 */
export function validateQuery<T>(schema: Schema<T>): Middleware {
  return async (ctx, next) => {
    const result = schema.safeParse(ctx.query);

    if (!result.success) {
      ctx.status(422).json({
        error: 'Invalid query parameters',
        details: result.error?.issues?.map((issue: { path: unknown[]; message: string }) => ({
          path: issue.path,
          message: issue.message,
        })),
      });
      return;
    }

    ctx.query = result.data as typeof ctx.query;
    await next();
  };
}

/**
 * Ensure the requesting user is accessing their own resource,
 * or is an admin. Assumes ctx.user is set.
 */
export function requireSelfOrAdmin(getTargetId: (ctx: import('@stardust/http').Context) => string): Middleware {
  return async (ctx, next) => {
    const user = ctx.user;
    if (!user) {
      ctx.status(401).json({ error: 'Authentication required' });
      return;
    }

    const targetId = getTargetId(ctx);
    const isAdmin = user.roles?.includes('admin') ?? false;

    if (user.id !== targetId && !isAdmin) {
      ctx.status(403).json({ error: 'Forbidden: cannot access another user\'s resource' });
      return;
    }

    await next();
  };
}
