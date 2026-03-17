/**
 * api-starter - Auth Routes
 *
 * Handles user registration, login, token refresh, and logout.
 */

import type { HttpServer } from '@stardust/http';
import type { AuthService } from '../services/auth-service.js';
import { validateBody } from '../middleware/auth.js';
import { registerSchema, loginSchema, refreshSchema } from '../schemas/user.js';

export function authRoutes(server: HttpServer, authService: AuthService): void {
  // POST /auth/register
  server.post('/auth/register', validateBody(registerSchema), async (ctx) => {
    const body = ctx.body as { name: string; email: string; password: string };

    const result = await authService.register(body.name, body.email, body.password);
    if (!result.success) {
      ctx.status(400).json({ error: result.error });
      return;
    }

    ctx.status(201).json({
      message: 'Registration successful',
      user: result.user,
      tokens: result.tokens,
    });
  });

  // POST /auth/login
  server.post('/auth/login', validateBody(loginSchema), async (ctx) => {
    const body = ctx.body as { email: string; password: string };

    const result = await authService.login(body.email, body.password);
    if (!result.success) {
      ctx.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    ctx.json({
      message: 'Login successful',
      user: result.user,
      tokens: result.tokens,
    });
  });

  // POST /auth/refresh
  server.post('/auth/refresh', validateBody(refreshSchema), async (ctx) => {
    const body = ctx.body as { refreshToken: string };

    const result = await authService.refreshTokens(body.refreshToken);
    if (!result.success) {
      ctx.status(401).json({ error: 'Invalid or expired refresh token' });
      return;
    }

    ctx.json({
      message: 'Tokens refreshed',
      tokens: result.tokens,
    });
  });

  // POST /auth/logout
  server.post('/auth/logout', async (ctx) => {
    const authHeader = ctx.headers['authorization'];
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;

    if (token) {
      await authService.logout(token);
    }

    ctx.json({ message: 'Logged out successfully' });
  });

  // GET /auth/me
  server.get('/auth/me', async (ctx) => {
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

    ctx.json({ user });
  });
}
