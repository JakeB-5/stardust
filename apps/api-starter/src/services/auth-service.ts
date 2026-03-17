/**
 * api-starter - Auth Service
 *
 * Handles registration, login, JWT token management, and session logic.
 * Uses @stardust/auth for JWT operations and @stardust/crypto for hashing.
 */

import { JWTService } from '@stardust/auth';
import type { AuthUser } from '@stardust/auth';
import type { UserService } from './user-service.js';
import { appConfig } from '../config.js';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface RegisterResult {
  success: boolean;
  user?: AuthUser;
  tokens?: TokenPair;
  error?: string;
}

export interface LoginResult {
  success: boolean;
  user?: AuthUser;
  tokens?: TokenPair;
}

export interface RefreshResult {
  success: boolean;
  tokens?: TokenPair;
}

// Simple in-memory blacklist for revoked tokens
const tokenBlacklist = new Set<string>();

// Track refresh tokens (jti -> userId)
const refreshTokenStore = new Map<string, { userId: string; expiresAt: number }>();

async function hashPassword(password: string): Promise<string> {
  // In production use @stardust/crypto bcrypt/argon2
  // Here we use a simple placeholder that simulates async hashing
  const encoder = new TextEncoder();
  const data = encoder.encode(password + 'salt:api-starter');
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function verifyPassword(password: string, hash: string): Promise<boolean> {
  const computed = await hashPassword(password);
  return computed === hash;
}

export class AuthService {
  private jwt: JWTService;

  constructor(private userService: UserService) {
    this.jwt = new JWTService({
      secret: appConfig.jwt.secret,
      algorithm: 'HS256',
      expiresIn: appConfig.jwt.accessExpiresIn,
      issuer: appConfig.jwt.issuer,
    });
  }

  private async issueTokens(userId: string, email: string, roles: string[]): Promise<TokenPair> {
    const jti = crypto.randomUUID();
    const refreshJti = crypto.randomUUID();

    const accessToken = await this.jwt.sign(
      { sub: userId, email, roles, type: 'access' },
      { jwtId: jti, expiresIn: appConfig.jwt.accessExpiresIn },
    );

    const refreshToken = await this.jwt.sign(
      { sub: userId, type: 'refresh' },
      { jwtId: refreshJti, expiresIn: appConfig.jwt.refreshExpiresIn },
    );

    // Store refresh token reference
    const refreshExpiresMs = 7 * 24 * 60 * 60 * 1000; // 7 days
    refreshTokenStore.set(refreshJti, {
      userId,
      expiresAt: Date.now() + refreshExpiresMs,
    });

    return { accessToken, refreshToken, expiresIn: 900 }; // 15 min in seconds
  }

  async register(name: string, email: string, password: string): Promise<RegisterResult> {
    // Check if email already exists
    const existing = await this.userService.findByEmail(email);
    if (existing) {
      return { success: false, error: 'Email already registered' };
    }

    const passwordHash = await hashPassword(password);

    try {
      const user = await this.userService.create({ name, email, passwordHash });
      const tokens = await this.issueTokens(user.id, user.email, [user.role]);

      await this.userService.updateLastLogin(user.id);

      const authUser: AuthUser = {
        id: user.id,
        email: user.email,
        roles: [user.role],
      };

      return { success: true, user: authUser, tokens };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Registration failed';
      return { success: false, error: message };
    }
  }

  async login(email: string, password: string): Promise<LoginResult> {
    const user = await this.userService.findByEmail(email);
    if (!user) {
      return { success: false };
    }

    if (!user.isActive) {
      return { success: false };
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      return { success: false };
    }

    const tokens = await this.issueTokens(user.id, user.email, [user.role]);
    await this.userService.updateLastLogin(user.id);

    const authUser: AuthUser = {
      id: user.id,
      email: user.email,
      roles: [user.role],
    };

    return { success: true, user: authUser, tokens };
  }

  async refreshTokens(refreshToken: string): Promise<RefreshResult> {
    try {
      const claims = await this.jwt.verify(refreshToken);

      if (claims.type !== 'refresh' || !claims.sub || !claims.jti) {
        return { success: false };
      }

      const stored = refreshTokenStore.get(claims.jti as string);
      if (!stored || stored.expiresAt < Date.now()) {
        return { success: false };
      }

      if (tokenBlacklist.has(claims.jti as string)) {
        return { success: false };
      }

      // Rotate: invalidate old refresh token
      refreshTokenStore.delete(claims.jti as string);
      tokenBlacklist.add(claims.jti as string);

      const user = await this.userService.findById(stored.userId);
      if (!user) {
        return { success: false };
      }

      const tokens = await this.issueTokens(user.id, user.email ?? '', user.role ? [user.role as string] : ['user']);
      return { success: true, tokens };
    } catch {
      return { success: false };
    }
  }

  async logout(accessToken: string): Promise<void> {
    try {
      const claims = await this.jwt.verify(accessToken, { ignoreExpiration: true });
      if (claims.jti) {
        tokenBlacklist.add(claims.jti as string);
      }
    } catch {
      // Token was already invalid — nothing to do
    }
  }

  async verifyToken(accessToken: string): Promise<AuthUser | null> {
    try {
      const claims = await this.jwt.verify(accessToken);

      if (claims.type !== 'access' || !claims.sub) {
        return null;
      }

      if (claims.jti && tokenBlacklist.has(claims.jti as string)) {
        return null;
      }

      return {
        id: claims.sub,
        email: claims.email as string | undefined,
        roles: claims.roles as string[] | undefined,
      };
    } catch {
      return null;
    }
  }
}
