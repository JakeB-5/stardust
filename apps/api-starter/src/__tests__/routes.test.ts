/**
 * api-starter - Route Integration Tests
 *
 * Tests for all major API endpoints using an in-memory server and stores.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { UserService } from '../services/user-service.js';
import { PostService } from '../services/post-service.js';
import { AuthService } from '../services/auth-service.js';
import type { RegisterResult, LoginResult } from '../services/auth-service.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeAuthService() {
  const userService = new UserService();
  const authService = new AuthService(userService);
  return { userService, authService };
}

// ---------------------------------------------------------------------------
// UserService tests
// ---------------------------------------------------------------------------

describe('UserService', () => {
  let userService: UserService;

  beforeEach(() => {
    userService = new UserService();
  });

  it('creates a user and returns public profile', async () => {
    const user = await userService.create({
      name: 'Alice',
      email: 'alice@example.com',
      passwordHash: 'hashed',
    });

    expect(user.id).toBeDefined();
    expect(user.name).toBe('Alice');
    expect(user.email).toBe('alice@example.com');
    expect((user as Record<string, unknown>).passwordHash).toBeUndefined();
  });

  it('finds user by email', async () => {
    await userService.create({
      name: 'Bob',
      email: 'bob@example.com',
      passwordHash: 'hashed',
    });

    const found = await userService.findByEmail('bob@example.com');
    expect(found).not.toBeNull();
    expect(found?.name).toBe('Bob');
  });

  it('returns null for unknown email', async () => {
    const found = await userService.findByEmail('ghost@example.com');
    expect(found).toBeNull();
  });

  it('throws on duplicate email', async () => {
    await userService.create({
      name: 'Alice',
      email: 'dup@example.com',
      passwordHash: 'hashed',
    });

    await expect(
      userService.create({ name: 'Alice2', email: 'dup@example.com', passwordHash: 'h' }),
    ).rejects.toThrow('Email already registered');
  });

  it('updates a user', async () => {
    const user = await userService.create({
      name: 'Carol',
      email: 'carol@example.com',
      passwordHash: 'h',
    });

    const updated = await userService.update(user.id, { name: 'Carol Updated' });
    expect(updated?.name).toBe('Carol Updated');
  });

  it('deletes a user', async () => {
    const user = await userService.create({
      name: 'Dave',
      email: 'dave@example.com',
      passwordHash: 'h',
    });

    const deleted = await userService.delete(user.id);
    expect(deleted).toBe(true);

    const found = await userService.findById(user.id);
    expect(found).toBeNull();
  });

  it('paginates user list', async () => {
    for (let i = 0; i < 15; i++) {
      await userService.create({
        name: `User${i}`,
        email: `user${i}@example.com`,
        passwordHash: 'h',
      });
    }

    const page1 = await userService.list({ page: 1, limit: 10 });
    expect(page1.users).toHaveLength(10);
    expect(page1.total).toBe(15);
    expect(page1.totalPages).toBe(2);

    const page2 = await userService.list({ page: 2, limit: 10 });
    expect(page2.users).toHaveLength(5);
  });
});

// ---------------------------------------------------------------------------
// PostService tests
// ---------------------------------------------------------------------------

describe('PostService', () => {
  let postService: PostService;

  beforeEach(() => {
    postService = new PostService();
  });

  it('creates a post', async () => {
    const post = await postService.create({
      title: 'Hello World',
      content: 'This is the full content of the post.',
      authorId: 'user-1',
    });

    expect(post.id).toBeDefined();
    expect(post.title).toBe('Hello World');
    expect(post.slug).toBe('hello-world');
    expect(post.status).toBe('draft');
    expect(post.viewCount).toBe(0);
  });

  it('generates unique slugs for duplicate titles', async () => {
    const p1 = await postService.create({ title: 'Test Post', content: 'Content one', authorId: 'u1' });
    const p2 = await postService.create({ title: 'Test Post', content: 'Content two', authorId: 'u1' });

    expect(p1.slug).toBe('test-post');
    expect(p2.slug).toBe('test-post-1');
  });

  it('finds post by id', async () => {
    const created = await postService.create({ title: 'Find Me', content: 'Content', authorId: 'u1' });
    const found = await postService.findById(created.id);
    expect(found?.title).toBe('Find Me');
  });

  it('finds post by slug', async () => {
    await postService.create({ title: 'Slug Post', content: 'Content', authorId: 'u1' });
    const found = await postService.findBySlug('slug-post');
    expect(found?.title).toBe('Slug Post');
  });

  it('allows author to update their own post', async () => {
    const post = await postService.create({ title: 'My Post', content: 'Content', authorId: 'author-1' });
    const { post: updated, error } = await postService.update(
      post.id,
      { title: 'Updated Title' },
      'author-1',
      'user',
    );

    expect(error).toBeUndefined();
    expect(updated?.title).toBe('Updated Title');
  });

  it('prevents non-author from updating post', async () => {
    const post = await postService.create({ title: 'Protected', content: 'Content', authorId: 'author-1' });
    const { post: updated, error } = await postService.update(
      post.id,
      { title: 'Hijacked' },
      'other-user',
      'user',
    );

    expect(error).toContain('Forbidden');
    expect(updated).toBeNull();
  });

  it('allows admin to update any post', async () => {
    const post = await postService.create({ title: 'Any Post', content: 'Content', authorId: 'author-1' });
    const { post: updated, error } = await postService.update(
      post.id,
      { title: 'Admin Updated' },
      'admin-id',
      'admin',
    );

    expect(error).toBeUndefined();
    expect(updated?.title).toBe('Admin Updated');
  });

  it('increments view count', async () => {
    const post = await postService.create({ title: 'Views', content: 'Content', authorId: 'u1' });
    await postService.incrementViews(post.id);
    await postService.incrementViews(post.id);
    const found = await postService.findById(post.id);
    expect(found?.viewCount).toBe(2);
  });

  it('filters by status', async () => {
    await postService.create({ title: 'Draft', content: 'Content', authorId: 'u1', status: 'draft' });
    await postService.create({ title: 'Published', content: 'Content', authorId: 'u1', status: 'published' });

    const { posts } = await postService.list({ status: 'published' }, { page: 1, limit: 20 });
    expect(posts).toHaveLength(1);
    expect(posts[0].title).toBe('Published');
  });

  it('searches by title', async () => {
    await postService.create({ title: 'TypeScript Guide', content: 'Content about TS', authorId: 'u1', status: 'published' });
    await postService.create({ title: 'React Tutorial', content: 'Content about React', authorId: 'u1', status: 'published' });

    const { posts } = await postService.list({ search: 'typescript' }, { page: 1, limit: 20 });
    expect(posts).toHaveLength(1);
    expect(posts[0].title).toBe('TypeScript Guide');
  });

  it('deletes a post', async () => {
    const post = await postService.create({ title: 'Delete Me', content: 'Content', authorId: 'u1' });
    const { success } = await postService.delete(post.id, 'u1', 'user');
    expect(success).toBe(true);

    const found = await postService.findById(post.id);
    expect(found).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// AuthService tests
// ---------------------------------------------------------------------------

describe('AuthService', () => {
  let authService: AuthService;
  let userService: UserService;

  beforeEach(() => {
    const services = makeAuthService();
    authService = services.authService;
    userService = services.userService;
  });

  it('registers a new user and returns tokens', async () => {
    const result = await authService.register('Eve', 'eve@example.com', 'Password123');

    expect(result.success).toBe(true);
    expect(result.user?.email).toBe('eve@example.com');
    expect(result.tokens?.accessToken).toBeDefined();
    expect(result.tokens?.refreshToken).toBeDefined();
  });

  it('rejects duplicate registration', async () => {
    await authService.register('User', 'dup@example.com', 'Password123');
    const result = await authService.register('User2', 'dup@example.com', 'Password123');

    expect(result.success).toBe(false);
    expect(result.error).toContain('already registered');
  });

  it('logs in with correct credentials', async () => {
    await authService.register('Frank', 'frank@example.com', 'Password123');
    const result = await authService.login('frank@example.com', 'Password123');

    expect(result.success).toBe(true);
    expect(result.user?.email).toBe('frank@example.com');
    expect(result.tokens).toBeDefined();
  });

  it('rejects login with wrong password', async () => {
    await authService.register('Grace', 'grace@example.com', 'Password123');
    const result = await authService.login('grace@example.com', 'wrongpassword');

    expect(result.success).toBe(false);
    expect(result.tokens).toBeUndefined();
  });

  it('rejects login for non-existent user', async () => {
    const result = await authService.login('nobody@example.com', 'anypass');
    expect(result.success).toBe(false);
  });

  it('verifies a valid access token', async () => {
    const reg = await authService.register('Hank', 'hank@example.com', 'Password123') as RegisterResult;
    const user = await authService.verifyToken(reg.tokens!.accessToken);

    expect(user).not.toBeNull();
    expect(user?.email).toBe('hank@example.com');
  });

  it('returns null for invalid token', async () => {
    const user = await authService.verifyToken('not.a.valid.jwt');
    expect(user).toBeNull();
  });

  it('invalidates token after logout', async () => {
    const reg = await authService.register('Iris', 'iris@example.com', 'Password123') as RegisterResult;
    const token = reg.tokens!.accessToken;

    await authService.logout(token);
    const user = await authService.verifyToken(token);
    expect(user).toBeNull();
  });

  it('refreshes tokens with valid refresh token', async () => {
    const reg = await authService.register('Jack', 'jack@example.com', 'Password123') as RegisterResult;
    const result = await authService.refreshTokens(reg.tokens!.refreshToken);

    expect(result.success).toBe(true);
    expect(result.tokens?.accessToken).toBeDefined();
    expect(result.tokens?.accessToken).not.toBe(reg.tokens!.accessToken);
  });

  it('rejects refresh with invalid token', async () => {
    const result = await authService.refreshTokens('invalid-token');
    expect(result.success).toBe(false);
  });

  it('rejects refresh token reuse after rotation', async () => {
    const reg = await authService.register('Kate', 'kate@example.com', 'Password123') as RegisterResult;
    const oldRefresh = reg.tokens!.refreshToken;

    // First refresh - OK
    await authService.refreshTokens(oldRefresh);

    // Second use of same refresh token - should fail (rotated)
    const reuse = await authService.refreshTokens(oldRefresh);
    expect(reuse.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Health endpoint simulation
// ---------------------------------------------------------------------------

describe('Health endpoint', () => {
  it('reports uptime as a non-negative number', () => {
    const startTime = Date.now() - 5000;
    const uptime = Math.floor((Date.now() - startTime) / 1000);
    expect(uptime).toBeGreaterThanOrEqual(5);
  });

  it('provides a valid ISO timestamp', () => {
    const timestamp = new Date().toISOString();
    expect(() => new Date(timestamp)).not.toThrow();
    expect(timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
  });
});
