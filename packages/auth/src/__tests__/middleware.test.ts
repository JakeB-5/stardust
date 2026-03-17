import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  authenticate,
  bearerAuth,
  authorize,
  authorizeAny,
  requireRole,
  apiKeyAuth,
  basicAuth,
  optionalAuthenticate,
  currentUser,
  requireUser,
} from '../middleware.js';
import { JWTService } from '../jwt.js';
import { RBAC } from '../rbac.js';
import type { AuthUser } from '../types.js';

const SECRET = 'test-secret-middleware';

// ---------------------------------------------------------------------------
// Context factory helpers
// ---------------------------------------------------------------------------

function makeCtx(overrides: Record<string, unknown> = {}) {
  const state: Record<string, unknown> = {};
  const headers: Record<string, string> = {};
  const query: Record<string, string> = {};
  let _statusCode = 200;
  const responseHeaders: Record<string, string> = {};

  return {
    state,
    request: {
      headers,
      params: {},
      get query() { return query; },
      get path() { return '/test'; },
      get method() { return 'GET'; },
      get ip() { return '127.0.0.1'; },
      get body() { return undefined; },
    },
    get query() { return query; },
    response: {
      setHeader(name: string, val: string) { responseHeaders[name] = val; },
      get headersSent() { return false; },
      get finished() { return false; },
    },
    responseHeaders,
    _headers: headers,
    _query: query,
    throw(code: number, msg?: string) {
      const err = Object.assign(new Error(msg ?? String(code)), { statusCode: code });
      throw err;
    },
    ...overrides,
  };
}

function withBearer(ctx: ReturnType<typeof makeCtx>, token: string) {
  ctx._headers['authorization'] = `Bearer ${token}`;
  return ctx;
}

function withCookie(ctx: ReturnType<typeof makeCtx>, name: string, value: string) {
  ctx._headers['cookie'] = `${name}=${encodeURIComponent(value)}`;
  return ctx;
}

function withQuery(ctx: ReturnType<typeof makeCtx>, key: string, value: string) {
  ctx._query[key] = value;
  return ctx;
}

function withHeader(ctx: ReturnType<typeof makeCtx>, name: string, value: string) {
  ctx._headers[name.toLowerCase()] = value;
  return ctx;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('authenticate middleware', () => {
  let jwt: JWTService;

  beforeEach(() => {
    jwt = new JWTService({ secret: SECRET });
  });

  it('sets ctx.state.user for valid Bearer token', async () => {
    const token = jwt.sign({ sub: 'u1', role: 'admin' });
    const ctx = withBearer(makeCtx(), token);
    const mw = authenticate(jwt);
    let called = false;
    await mw(ctx as never, async () => { called = true; });
    expect(called).toBe(true);
    expect((ctx.state['user'] as AuthUser).id).toBe('u1');
  });

  it('throws 401 when no token present and required=true', async () => {
    const ctx = makeCtx();
    const mw = authenticate(jwt, { required: true });
    await expect(mw(ctx as never, async () => {})).rejects.toMatchObject({ statusCode: 401 });
  });

  it('calls next without error when token missing and required=false', async () => {
    const ctx = makeCtx();
    const mw = authenticate(jwt, { required: false });
    let called = false;
    await mw(ctx as never, async () => { called = true; });
    expect(called).toBe(true);
    expect(ctx.state['user']).toBeUndefined();
  });

  it('throws 401 for invalid token', async () => {
    const ctx = withBearer(makeCtx(), 'invalid.token.here');
    const mw = authenticate(jwt);
    await expect(mw(ctx as never, async () => {})).rejects.toMatchObject({ statusCode: 401 });
  });

  it('extracts token from cookie', async () => {
    const token = jwt.sign({ sub: 'u2' });
    const ctx = withCookie(makeCtx(), 'token', token);
    const mw = authenticate(jwt, { from: ['cookie'] });
    await mw(ctx as never, async () => {});
    expect((ctx.state['user'] as AuthUser).id).toBe('u2');
  });

  it('extracts token from query param', async () => {
    const token = jwt.sign({ sub: 'u3' });
    const ctx = withQuery(makeCtx(), 'token', token);
    const mw = authenticate(jwt, { from: ['query'] });
    await mw(ctx as never, async () => {});
    expect((ctx.state['user'] as AuthUser).id).toBe('u3');
  });

  it('respects custom cookieName', async () => {
    const token = jwt.sign({ sub: 'u4' });
    const ctx = withCookie(makeCtx(), 'auth_token', token);
    const mw = authenticate(jwt, { from: ['cookie'], cookieName: 'auth_token' });
    await mw(ctx as never, async () => {});
    expect((ctx.state['user'] as AuthUser).id).toBe('u4');
  });
});

describe('bearerAuth middleware', () => {
  let jwt: JWTService;

  beforeEach(() => {
    jwt = new JWTService({ secret: SECRET });
  });

  it('accepts valid Bearer token', async () => {
    const token = jwt.sign({ sub: 'u1' });
    const ctx = withBearer(makeCtx(), token);
    await bearerAuth(jwt)(ctx as never, async () => {});
    expect(ctx.state['user']).toBeTruthy();
  });

  it('rejects missing token', async () => {
    const ctx = makeCtx();
    await expect(bearerAuth(jwt)(ctx as never, async () => {}))
      .rejects.toMatchObject({ statusCode: 401 });
  });
});

describe('authorize middleware', () => {
  let jwt: JWTService;
  let rbac: RBAC;

  beforeEach(() => {
    jwt = new JWTService({ secret: SECRET });
    rbac = new RBAC();
    rbac.defineRole('editor', ['posts.write', 'posts.read']);
  });

  it('allows user with required permission', async () => {
    await rbac.assignRole('u1', 'editor');
    const ctx = makeCtx();
    ctx.state['user'] = { id: 'u1' };
    const mw = authorize(rbac, 'posts.write');
    let called = false;
    await mw(ctx as never, async () => { called = true; });
    expect(called).toBe(true);
  });

  it('throws 403 for user without permission', async () => {
    await rbac.assignRole('u1', 'editor');
    const ctx = makeCtx();
    ctx.state['user'] = { id: 'u1' };
    const mw = authorize(rbac, 'system.admin');
    await expect(mw(ctx as never, async () => {})).rejects.toMatchObject({ statusCode: 403 });
  });

  it('throws 401 for unauthenticated user', async () => {
    const ctx = makeCtx();
    const mw = authorize(rbac, 'posts.read');
    await expect(mw(ctx as never, async () => {})).rejects.toMatchObject({ statusCode: 401 });
  });
});

describe('requireRole middleware', () => {
  let rbac: RBAC;

  beforeEach(() => {
    rbac = new RBAC();
    rbac.defineRole('admin', ['*']);
    rbac.defineRole('viewer', ['posts.read']);
  });

  it('allows user with the required role', async () => {
    await rbac.assignRole('u1', 'admin');
    const ctx = makeCtx();
    ctx.state['user'] = { id: 'u1' };
    let called = false;
    await requireRole(rbac, 'admin')(ctx as never, async () => { called = true; });
    expect(called).toBe(true);
  });

  it('throws 403 for wrong role', async () => {
    await rbac.assignRole('u1', 'viewer');
    const ctx = makeCtx();
    ctx.state['user'] = { id: 'u1' };
    await expect(requireRole(rbac, 'admin')(ctx as never, async () => {}))
      .rejects.toMatchObject({ statusCode: 403 });
  });

  it('throws 401 for unauthenticated', async () => {
    const ctx = makeCtx();
    await expect(requireRole(rbac, 'admin')(ctx as never, async () => {}))
      .rejects.toMatchObject({ statusCode: 401 });
  });
});

describe('apiKeyAuth middleware', () => {
  const validUser: AuthUser = { id: 'api-user', email: 'api@example.com' };

  it('accepts valid API key from header', async () => {
    const ctx = withHeader(makeCtx(), 'x-api-key', 'valid-key');
    const mw = apiKeyAuth({
      validate: async (key) => key === 'valid-key' ? validUser : null,
    });
    await mw(ctx as never, async () => {});
    expect(ctx.state['user']).toEqual(validUser);
  });

  it('accepts valid API key from query param', async () => {
    const ctx = withQuery(makeCtx(), 'api_key', 'valid-key');
    const mw = apiKeyAuth({
      validate: async (key) => key === 'valid-key' ? validUser : null,
      from: ['query'],
    });
    await mw(ctx as never, async () => {});
    expect(ctx.state['user']).toEqual(validUser);
  });

  it('throws 401 for missing API key', async () => {
    const ctx = makeCtx();
    const mw = apiKeyAuth({ validate: async () => null });
    await expect(mw(ctx as never, async () => {})).rejects.toMatchObject({ statusCode: 401 });
  });

  it('throws 401 for invalid API key', async () => {
    const ctx = withHeader(makeCtx(), 'x-api-key', 'bad-key');
    const mw = apiKeyAuth({ validate: async () => null });
    await expect(mw(ctx as never, async () => {})).rejects.toMatchObject({ statusCode: 401 });
  });

  it('uses custom header name', async () => {
    const ctx = withHeader(makeCtx(), 'x-custom-key', 'k');
    const mw = apiKeyAuth({
      validate: async (key) => key === 'k' ? validUser : null,
      from: ['header'],
      headerName: 'x-custom-key',
    });
    await mw(ctx as never, async () => {});
    expect(ctx.state['user']).toEqual(validUser);
  });
});

describe('basicAuth middleware', () => {
  const validUser: AuthUser = { id: 'basic-user' };

  function withBasic(ctx: ReturnType<typeof makeCtx>, username: string, password: string) {
    const encoded = Buffer.from(`${username}:${password}`).toString('base64');
    ctx._headers['authorization'] = `Basic ${encoded}`;
    return ctx;
  }

  it('accepts valid credentials', async () => {
    const ctx = withBasic(makeCtx(), 'admin', 'secret');
    const mw = basicAuth({
      validate: async (u, p) => u === 'admin' && p === 'secret' ? validUser : null,
    });
    await mw(ctx as never, async () => {});
    expect(ctx.state['user']).toEqual(validUser);
  });

  it('throws 401 for invalid credentials', async () => {
    const ctx = withBasic(makeCtx(), 'admin', 'wrong');
    const mw = basicAuth({ validate: async () => null });
    await expect(mw(ctx as never, async () => {})).rejects.toMatchObject({ statusCode: 401 });
  });

  it('sets WWW-Authenticate header on 401', async () => {
    const ctx = makeCtx();
    const mw = basicAuth({ validate: async () => null, realm: 'MyRealm' });
    await expect(mw(ctx as never, async () => {})).rejects.toThrow();
    expect(ctx.responseHeaders['WWW-Authenticate']).toContain('MyRealm');
  });

  it('throws 401 when no Authorization header', async () => {
    const ctx = makeCtx();
    const mw = basicAuth({ validate: async () => null });
    await expect(mw(ctx as never, async () => {})).rejects.toMatchObject({ statusCode: 401 });
  });
});

describe('currentUser / requireUser helpers', () => {
  let jwt: JWTService;

  beforeEach(() => {
    jwt = new JWTService({ secret: SECRET });
  });

  it('currentUser returns undefined when not authenticated', () => {
    const ctx = makeCtx();
    expect(currentUser(ctx as never)).toBeUndefined();
  });

  it('currentUser returns user when authenticated', () => {
    const ctx = makeCtx();
    ctx.state['user'] = { id: 'u1' };
    expect(currentUser(ctx as never)).toEqual({ id: 'u1' });
  });

  it('requireUser throws 401 when not authenticated', () => {
    const ctx = makeCtx();
    expect(() => requireUser(ctx as never)).toThrow();
  });

  it('requireUser returns user when authenticated', () => {
    const ctx = makeCtx();
    ctx.state['user'] = { id: 'u1' };
    expect(requireUser(ctx as never)).toEqual({ id: 'u1' });
  });
});
