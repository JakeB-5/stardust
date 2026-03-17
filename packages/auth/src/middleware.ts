/**
 * @stardust/auth - Authentication Middlewares
 *
 * Provides Express/Stardust-compatible middleware factories for:
 * - JWT Bearer authentication
 * - API key authentication
 * - HTTP Basic authentication
 * - Role and permission guards
 */

import type { Middleware } from '@stardust/http';
import type { JWTService } from './jwt.js';
import type { RBAC } from './rbac.js';
import type {
  AuthUser,
  AuthenticateOptions,
  ApiKeyAuthOptions,
  BasicAuthOptions,
} from './types.js';

export type { AuthUser, AuthenticateOptions, ApiKeyAuthOptions, BasicAuthOptions };

// ---------------------------------------------------------------------------
// Token extraction helpers
// ---------------------------------------------------------------------------

/** Extract a Bearer token from the Authorization header. */
function extractBearer(ctx: import('@stardust/http').Context): string | undefined {
  const authHeader = ctx.request.headers?.['authorization'] as string | undefined;
  if (!authHeader) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  return match?.[1];
}

/** Extract a token from a cookie. */
function extractCookie(ctx: import('@stardust/http').Context, cookieName: string): string | undefined {
  const cookieHeader = ctx.request.headers?.['cookie'] as string | undefined;
  if (!cookieHeader) return undefined;
  const cookies = parseCookies(cookieHeader);
  return cookies[cookieName];
}

/** Extract a token from query parameters. */
function extractQuery(ctx: import('@stardust/http').Context, paramName: string): string | undefined {
  const q = ctx.query as Record<string, string | string[]>;
  const val = q[paramName];
  return Array.isArray(val) ? val[0] : val;
}

/** Parse a raw Cookie header string into a key-value map. */
function parseCookies(cookieStr: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of cookieStr.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(value);
  }
  return result;
}

/** Decode HTTP Basic auth credentials from Authorization header. */
function extractBasicCredentials(ctx: import('@stardust/http').Context): { username: string; password: string } | undefined {
  const authHeader = ctx.request.headers?.['authorization'] as string | undefined;
  if (!authHeader) return undefined;
  const match = /^Basic\s+(.+)$/i.exec(authHeader);
  if (!match?.[1]) return undefined;
  const decoded = Buffer.from(match[1], 'base64').toString('utf8');
  const colonIdx = decoded.indexOf(':');
  if (colonIdx === -1) return undefined;
  return {
    username: decoded.slice(0, colonIdx),
    password: decoded.slice(colonIdx + 1),
  };
}

// ---------------------------------------------------------------------------
// authenticate
// ---------------------------------------------------------------------------

/**
 * Middleware that extracts and verifies a JWT token.
 * Sets `ctx.state.user` with the decoded claims on success.
 * If `required` is true (default), throws 401 when no valid token is found.
 *
 * @example
 * ```ts
 * router.get('/profile', authenticate({ jwtService }), handler);
 * ```
 */
export function authenticate(
  jwtService: JWTService,
  options: AuthenticateOptions = {},
): Middleware {
  const sources = options.from ?? ['bearer', 'cookie', 'query'];
  const cookieName = options.cookieName ?? 'token';
  const queryParam = options.queryParam ?? 'token';
  const required = options.required ?? true;

  return async (ctx, next) => {
    let token: string | undefined;

    for (const source of sources) {
      if (source === 'bearer') {
        token = extractBearer(ctx);
      } else if (source === 'cookie') {
        token = extractCookie(ctx, cookieName);
      } else if (source === 'query') {
        token = extractQuery(ctx, queryParam);
      }
      if (token) break;
    }

    if (!token) {
      if (required) {
        ctx.throw(401, 'Authentication required');
        return;
      }
      await next();
      return;
    }

    try {
      const payload = await jwtService.verifyAsync(token, options.jwtOptions);
      const user: AuthUser = {
        id: String(payload.sub ?? ''),
        ...(payload as Record<string, unknown>),
      };
      ctx.state['user'] = user;
      ctx.state['token'] = token;
    } catch (err) {
      if (required) {
        const msg = err instanceof Error ? err.message : 'Invalid token';
        ctx.throw(401, msg);
        return;
      }
    }

    await next();
  };
}

// ---------------------------------------------------------------------------
// bearerAuth
// ---------------------------------------------------------------------------

/**
 * Middleware that extracts Bearer tokens only (stricter than authenticate).
 * Useful when you want to explicitly require Authorization: Bearer <token>.
 */
export function bearerAuth(
  jwtService: JWTService,
  options: Omit<AuthenticateOptions, 'from'> = {},
): Middleware {
  return authenticate(jwtService, { ...options, from: ['bearer'] });
}

// ---------------------------------------------------------------------------
// authorize
// ---------------------------------------------------------------------------

/**
 * Middleware that requires the authenticated user to have ALL of the given permissions.
 * Must be used after `authenticate()`.
 *
 * @param rbac        - RBAC instance.
 * @param permissions - One or more required permissions.
 */
export function authorize(rbac: RBAC, ...permissions: string[]): Middleware {
  return async (ctx, next) => {
    const user = ctx.state['user'] as AuthUser | undefined;
    if (!user?.id) {
      ctx.throw(401, 'Authentication required');
      return;
    }

    for (const perm of permissions) {
      const ok = await rbac.hasPermission(user.id, perm);
      if (!ok) {
        ctx.throw(403, `Permission denied: '${perm}' required`);
        return;
      }
    }

    await next();
  };
}

/**
 * Middleware that requires the user to have ANY of the given permissions.
 */
export function authorizeAny(rbac: RBAC, permissions: string[]): Middleware {
  return async (ctx, next) => {
    const user = ctx.state['user'] as AuthUser | undefined;
    if (!user?.id) {
      ctx.throw(401, 'Authentication required');
      return;
    }

    const ok = await rbac.hasAnyPermission(user.id, permissions);
    if (!ok) {
      ctx.throw(403, `Permission denied: one of [${permissions.join(', ')}] required`);
      return;
    }

    await next();
  };
}

// ---------------------------------------------------------------------------
// requireRole
// ---------------------------------------------------------------------------

/**
 * Middleware that requires the authenticated user to have one of the given roles.
 * Must be used after `authenticate()`.
 *
 * @param rbac  - RBAC instance.
 * @param roles - Required roles (user must have at least one).
 */
export function requireRole(rbac: RBAC, ...roles: string[]): Middleware {
  return async (ctx, next) => {
    const user = ctx.state['user'] as AuthUser | undefined;
    if (!user?.id) {
      ctx.throw(401, 'Authentication required');
      return;
    }

    for (const role of roles) {
      const has = await rbac.hasRole(user.id, role);
      if (has) {
        await next();
        return;
      }
    }

    ctx.throw(403, `Role required: one of [${roles.join(', ')}]`);
  };
}

// ---------------------------------------------------------------------------
// apiKeyAuth
// ---------------------------------------------------------------------------

/**
 * Middleware for API key authentication.
 * Looks for the key in the configured header and/or query parameter.
 *
 * @example
 * ```ts
 * router.get('/api/data', apiKeyAuth({ validate: myValidator }), handler);
 * ```
 */
export function apiKeyAuth(options: ApiKeyAuthOptions): Middleware {
  const sources = options.from ?? ['header', 'query'];
  const headerName = (options.headerName ?? 'x-api-key').toLowerCase();
  const queryParam = options.queryParam ?? 'api_key';

  return async (ctx, next) => {
    let key: string | undefined;

    for (const source of sources) {
      if (source === 'header') {
        key = ctx.request.headers?.[headerName] as string | undefined;
      } else if (source === 'query') {
        const q = ctx.query as Record<string, string | string[]>;
        const val = q[queryParam];
        key = Array.isArray(val) ? val[0] : val;
      }
      if (key) break;
    }

    if (!key) {
      ctx.throw(401, 'API key required');
      return;
    }

    const user = await options.validate(key);
    if (!user) {
      ctx.throw(401, 'Invalid API key');
      return;
    }

    ctx.state['user'] = user;
    ctx.state['apiKey'] = key;

    await next();
  };
}

// ---------------------------------------------------------------------------
// basicAuth
// ---------------------------------------------------------------------------

/**
 * Middleware for HTTP Basic authentication.
 *
 * @example
 * ```ts
 * router.get('/admin', basicAuth({ validate: checkCredentials, realm: 'Admin' }), handler);
 * ```
 */
export function basicAuth(options: BasicAuthOptions): Middleware {
  const realm = options.realm ?? 'Restricted';

  return async (ctx, next) => {
    const credentials = extractBasicCredentials(ctx);

    if (!credentials) {
      ctx.response.setHeader('WWW-Authenticate', `Basic realm="${realm}"`);
      ctx.throw(401, 'Basic authentication required');
      return;
    }

    const user = await options.validate(credentials.username, credentials.password);
    if (!user) {
      ctx.response.setHeader('WWW-Authenticate', `Basic realm="${realm}"`);
      ctx.throw(401, 'Invalid credentials');
      return;
    }

    ctx.state['user'] = user;
    await next();
  };
}

// ---------------------------------------------------------------------------
// optional authenticate
// ---------------------------------------------------------------------------

/**
 * Like `authenticate()` but never throws — simply skips setting `ctx.state.user`
 * if no valid token is found. Use this for endpoints that work both
 * authenticated and unauthenticated.
 */
export function optionalAuthenticate(
  jwtService: JWTService,
  options: Omit<AuthenticateOptions, 'required'> = {},
): Middleware {
  return authenticate(jwtService, { ...options, required: false });
}

// ---------------------------------------------------------------------------
// currentUser helper
// ---------------------------------------------------------------------------

/**
 * Extract the current user from context state, typed as AuthUser.
 * Returns undefined if not authenticated.
 */
export function currentUser(ctx: import('@stardust/http').Context): AuthUser | undefined {
  return ctx.state['user'] as AuthUser | undefined;
}

/**
 * Extract the current user, throwing 401 if not authenticated.
 */
export function requireUser(ctx: import('@stardust/http').Context): AuthUser {
  const user = ctx.state['user'] as AuthUser | undefined;
  if (!user) {
    ctx.throw(401, 'Authentication required');
  }
  return user!;
}
