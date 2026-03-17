import { describe, it, expect, beforeEach } from 'vitest';
import {
  PasswordAuth,
  MemoryPasswordStore,
  InvalidCredentialsError,
  UserAlreadyExistsError,
  UserNotFoundError,
  InvalidResetTokenError,
  InactiveAccountError,
} from '../password.js';
import { JWTService } from '../jwt.js';
import { SessionManager } from '../session.js';

const SECRET = 'test-secret-for-password-tests';

describe('MemoryPasswordStore', () => {
  let store: MemoryPasswordStore;

  beforeEach(() => {
    store = new MemoryPasswordStore();
  });

  it('creates and retrieves user by email', async () => {
    const user = await store.create('alice@example.com', 'hash123');
    const found = await store.findByEmail('alice@example.com');
    expect(found).not.toBeNull();
    expect(found!.email).toBe('alice@example.com');
    expect(found!.id).toBe(user.id);
  });

  it('retrieves user by id', async () => {
    const user = await store.create('bob@example.com', 'hashxyz');
    const found = await store.findById(user.id);
    expect(found).not.toBeNull();
    expect(found!.email).toBe('bob@example.com');
  });

  it('returns null for non-existent email', async () => {
    expect(await store.findByEmail('nobody@example.com')).toBeNull();
  });

  it('updates password hash', async () => {
    const user = await store.create('carol@example.com', 'old-hash');
    await store.updatePassword(user.id, 'new-hash');
    const found = await store.findById(user.id);
    expect(found!.passwordHash).toBe('new-hash');
  });

  it('saves and retrieves reset tokens', async () => {
    const user = await store.create('dave@example.com', 'hash');
    const expiresAt = Math.floor(Date.now() / 1000) + 3600;
    await store.saveResetToken(user.id, 'token-hash', expiresAt);
    const token = await store.getResetToken('token-hash');
    expect(token).not.toBeNull();
    expect(token!.userId).toBe(user.id);
  });

  it('deletes reset tokens', async () => {
    const user = await store.create('eve@example.com', 'hash');
    await store.saveResetToken(user.id, 'del-hash', Date.now() + 3600);
    await store.deleteResetToken('del-hash');
    expect(await store.getResetToken('del-hash')).toBeNull();
  });
});

describe('PasswordAuth', () => {
  let auth: PasswordAuth;
  let store: MemoryPasswordStore;

  beforeEach(() => {
    store = new MemoryPasswordStore();
    auth = new PasswordAuth({ store, useJwt: false });
  });

  // -------------------------------------------------------------------------
  // register
  // -------------------------------------------------------------------------

  describe('register', () => {
    it('creates a new user', async () => {
      const result = await auth.register('test@example.com', 'password123');
      expect(result.user.email).toBe('test@example.com');
      expect(result.user.id).toBeTruthy();
    });

    it('normalizes email to lowercase', async () => {
      const result = await auth.register('USER@EXAMPLE.COM', 'pass');
      expect(result.user.email).toBe('user@example.com');
    });

    it('hashes password (not stored plaintext)', async () => {
      await auth.register('hash@example.com', 'mypassword');
      const user = await store.findByEmail('hash@example.com');
      expect(user!.passwordHash).not.toBe('mypassword');
      expect(user!.passwordHash).toContain('$scrypt$');
    });

    it('throws UserAlreadyExistsError on duplicate email', async () => {
      await auth.register('dup@example.com', 'pass1');
      await expect(auth.register('dup@example.com', 'pass2')).rejects.toThrow(UserAlreadyExistsError);
    });

    it('issues JWT when jwtService is provided', async () => {
      const jwtService = new JWTService({ secret: SECRET });
      const authWithJwt = new PasswordAuth({ store: new MemoryPasswordStore(), jwtService, useJwt: true });
      const result = await authWithJwt.register('jwt@example.com', 'pass123');
      expect(result.token).toBeTruthy();
      expect(result.token!.split('.')).toHaveLength(3);
    });

    it('creates session when sessionManager is provided and useJwt=false', async () => {
      const sessionManager = new SessionManager({ ttl: 3600 });
      const authWithSession = new PasswordAuth({
        store: new MemoryPasswordStore(),
        sessionManager,
        useJwt: false,
      });
      const result = await authWithSession.register('sess@example.com', 'pass');
      expect(result.sessionId).toBeTruthy();
    });
  });

  // -------------------------------------------------------------------------
  // login
  // -------------------------------------------------------------------------

  describe('login', () => {
    beforeEach(async () => {
      await auth.register('login@example.com', 'correctPass');
    });

    it('returns user on correct credentials', async () => {
      const result = await auth.login('login@example.com', 'correctPass');
      expect(result.user.email).toBe('login@example.com');
    });

    it('is case-insensitive for email', async () => {
      const result = await auth.login('LOGIN@EXAMPLE.COM', 'correctPass');
      expect(result.user).toBeTruthy();
    });

    it('throws InvalidCredentialsError on wrong password', async () => {
      await expect(auth.login('login@example.com', 'wrongPass')).rejects.toThrow(InvalidCredentialsError);
    });

    it('throws InvalidCredentialsError for non-existent user', async () => {
      await expect(auth.login('nobody@example.com', 'pass')).rejects.toThrow(InvalidCredentialsError);
    });

    it('throws InactiveAccountError for inactive user', async () => {
      const user = await store.findByEmail('login@example.com');
      (user as Record<string, unknown>)['active'] = false;
      // Update the stored record directly
      await store.updatePassword(user!.id, user!.passwordHash); // trigger store write
      // Manually set active=false in the store
      const storedUser = store['_users'].get(user!.id);
      if (storedUser) storedUser['active'] = false;
      await expect(auth.login('login@example.com', 'correctPass')).rejects.toThrow(InactiveAccountError);
    });
  });

  // -------------------------------------------------------------------------
  // changePassword
  // -------------------------------------------------------------------------

  describe('changePassword', () => {
    it('changes password successfully', async () => {
      const { user } = await auth.register('change@example.com', 'oldPass');
      await auth.changePassword(user.id, 'oldPass', 'newPass');
      // Should be able to login with new password
      const authFull = new PasswordAuth({ store, useJwt: false });
      const result = await authFull.login('change@example.com', 'newPass');
      expect(result.user.email).toBe('change@example.com');
    });

    it('throws InvalidCredentialsError if old password is wrong', async () => {
      const { user } = await auth.register('badchange@example.com', 'oldPass');
      await expect(auth.changePassword(user.id, 'wrongOld', 'newPass')).rejects.toThrow(InvalidCredentialsError);
    });

    it('throws UserNotFoundError for non-existent user', async () => {
      await expect(auth.changePassword('no-user', 'old', 'new')).rejects.toThrow(UserNotFoundError);
    });
  });

  // -------------------------------------------------------------------------
  // requestReset / resetPassword
  // -------------------------------------------------------------------------

  describe('requestReset + resetPassword', () => {
    it('generates a reset token', async () => {
      await auth.register('reset@example.com', 'pass');
      const token = await auth.requestReset('reset@example.com');
      expect(token).toBeTruthy();
      expect(token.length).toBeGreaterThan(10);
    });

    it('returns token even for non-existent email (prevent enumeration)', async () => {
      const token = await auth.requestReset('nobody@example.com');
      expect(typeof token).toBe('string');
    });

    it('resets password with valid token', async () => {
      await auth.register('doreset@example.com', 'oldPass');
      const token = await auth.requestReset('doreset@example.com');
      await auth.resetPassword(token, 'newPass123');
      const authFull = new PasswordAuth({ store, useJwt: false });
      const result = await authFull.login('doreset@example.com', 'newPass123');
      expect(result.user).toBeTruthy();
    });

    it('throws InvalidResetTokenError for wrong token', async () => {
      await expect(auth.resetPassword('bad-token', 'newPass')).rejects.toThrow(InvalidResetTokenError);
    });

    it('throws InvalidResetTokenError after token is consumed', async () => {
      await auth.register('onereset@example.com', 'pass');
      const token = await auth.requestReset('onereset@example.com');
      await auth.resetPassword(token, 'newPass');
      await expect(auth.resetPassword(token, 'anotherPass')).rejects.toThrow(InvalidResetTokenError);
    });
  });
});
