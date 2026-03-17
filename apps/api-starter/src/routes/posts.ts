/**
 * api-starter - Post CRUD Routes
 *
 * Post management with pagination, filtering, sorting, and
 * owner-based authorization.
 */

import type { HttpServer } from '@stardust/http';
import type { PostService } from '../services/post-service.js';
import type { AuthService } from '../services/auth-service.js';
import { requireAuth, validateBody, validateQuery } from '../middleware/auth.js';
import { createPostSchema, updatePostSchema, listPostsQuerySchema } from '../schemas/post.js';

export function postRoutes(
  server: HttpServer,
  postService: PostService,
  authService: AuthService,
): void {
  const auth = requireAuth(authService);

  // GET /posts - list posts with pagination and filtering
  server.get('/posts', validateQuery(listPostsQuerySchema), async (ctx) => {
    const query = ctx.query as {
      page: number;
      limit: number;
      status?: 'draft' | 'published' | 'archived';
      tag?: string;
      search?: string;
      sortBy?: 'createdAt' | 'updatedAt' | 'viewCount' | 'title';
      sortOrder?: 'asc' | 'desc';
      authorId?: string;
    };

    // Public endpoint: only return published posts for unauthenticated users
    const authHeader = ctx.headers['authorization'];
    const isAuthenticated = !!authHeader?.startsWith('Bearer ');
    const status = isAuthenticated ? query.status : 'published';

    const result = await postService.list(
      {
        status,
        tag: query.tag,
        search: query.search,
        authorId: query.authorId,
      },
      {
        page: query.page ?? 1,
        limit: query.limit ?? 20,
        sortBy: query.sortBy ?? 'createdAt',
        sortOrder: query.sortOrder ?? 'desc',
      },
    );

    ctx.json({
      data: result.posts,
      meta: {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
      },
    });
  });

  // GET /posts/popular - get most viewed posts
  server.get('/posts/popular', async (ctx) => {
    const limit = parseInt((ctx.query as Record<string, string>).limit ?? '5', 10);
    const posts = await postService.getPopular(Math.min(limit, 20));
    ctx.json({ data: posts });
  });

  // GET /posts/recent - get most recently published posts
  server.get('/posts/recent', async (ctx) => {
    const limit = parseInt((ctx.query as Record<string, string>).limit ?? '10', 10);
    const posts = await postService.getRecent(Math.min(limit, 20));
    ctx.json({ data: posts });
  });

  // GET /posts/:id - get post by ID
  server.get('/posts/:id', async (ctx) => {
    const { id } = ctx.params as { id: string };
    const post = await postService.findById(id);

    if (!post) {
      ctx.status(404).json({ error: 'Post not found' });
      return;
    }

    // Only show non-published posts to authenticated owners/admins
    if (post.status !== 'published') {
      const authHeader = ctx.headers['authorization'];
      const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
      if (!token) {
        ctx.status(404).json({ error: 'Post not found' });
        return;
      }
    }

    // Increment view count asynchronously
    postService.incrementViews(id).catch(() => undefined);

    ctx.json({ data: post });
  });

  // GET /posts/slug/:slug - get post by slug
  server.get('/posts/slug/:slug', async (ctx) => {
    const { slug } = ctx.params as { slug: string };
    const post = await postService.findBySlug(slug);

    if (!post || post.status !== 'published') {
      ctx.status(404).json({ error: 'Post not found' });
      return;
    }

    postService.incrementViews(post.id).catch(() => undefined);
    ctx.json({ data: post });
  });

  // POST /posts - create a new post
  server.post('/posts', auth, validateBody(createPostSchema), async (ctx) => {
    const body = ctx.body as {
      title: string;
      content: string;
      excerpt?: string;
      status?: 'draft' | 'published' | 'archived';
      tags?: string[];
    };

    const post = await postService.create({
      ...body,
      authorId: ctx.user!.id,
    });

    ctx.status(201).json({ data: post });
  });

  // PATCH /posts/:id - update a post
  server.patch('/posts/:id', auth, validateBody(updatePostSchema), async (ctx) => {
    const { id } = ctx.params as { id: string };
    const body = ctx.body as {
      title?: string;
      content?: string;
      excerpt?: string;
      status?: 'draft' | 'published' | 'archived';
      tags?: string[];
    };

    const { post, error } = await postService.update(
      id,
      body,
      ctx.user!.id,
      ctx.user!.roles?.[0] ?? 'user',
    );

    if (error) {
      ctx.status(403).json({ error });
      return;
    }

    if (!post) {
      ctx.status(404).json({ error: 'Post not found' });
      return;
    }

    ctx.json({ data: post });
  });

  // DELETE /posts/:id - delete a post
  server.delete('/posts/:id', auth, async (ctx) => {
    const { id } = ctx.params as { id: string };

    const { success, error } = await postService.delete(
      id,
      ctx.user!.id,
      ctx.user!.roles?.[0] ?? 'user',
    );

    if (error) {
      ctx.status(403).json({ error });
      return;
    }

    if (!success) {
      ctx.status(404).json({ error: 'Post not found' });
      return;
    }

    ctx.status(204).end();
  });

  // POST /posts/:id/publish - publish a draft post
  server.post('/posts/:id/publish', auth, async (ctx) => {
    const { id } = ctx.params as { id: string };

    const { post, error } = await postService.update(
      id,
      { status: 'published' },
      ctx.user!.id,
      ctx.user!.roles?.[0] ?? 'user',
    );

    if (error) {
      ctx.status(403).json({ error });
      return;
    }

    if (!post) {
      ctx.status(404).json({ error: 'Post not found' });
      return;
    }

    ctx.json({ message: 'Post published', data: post });
  });

  // POST /posts/:id/archive - archive a post
  server.post('/posts/:id/archive', auth, async (ctx) => {
    const { id } = ctx.params as { id: string };

    const { post, error } = await postService.update(
      id,
      { status: 'archived' },
      ctx.user!.id,
      ctx.user!.roles?.[0] ?? 'user',
    );

    if (error) {
      ctx.status(403).json({ error });
      return;
    }

    if (!post) {
      ctx.status(404).json({ error: 'Post not found' });
      return;
    }

    ctx.json({ message: 'Post archived', data: post });
  });

  // GET /posts/count - total post count (authenticated)
  server.get('/posts/count', auth, async (ctx) => {
    const count = await postService.count();
    ctx.json({ count });
  });
}
