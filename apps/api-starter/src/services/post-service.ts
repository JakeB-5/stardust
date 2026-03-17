/**
 * api-starter - Post Service
 *
 * Business logic for post management: CRUD, pagination, filtering.
 */

import {
  PostStore,
  type Post,
  type CreatePostInput,
  type UpdatePostInput,
  type PostFilters,
  type PaginationOptions,
} from '../models/post.js';

export interface PaginatedPosts {
  posts: Post[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export class PostService {
  private store = new PostStore();

  async findById(id: string): Promise<Post | null> {
    return this.store.findById(id) ?? null;
  }

  async findBySlug(slug: string): Promise<Post | null> {
    return this.store.findBySlug(slug) ?? null;
  }

  async list(
    filters: PostFilters,
    pagination: PaginationOptions,
  ): Promise<PaginatedPosts> {
    const { posts, total } = this.store.findAll(filters, pagination);
    return {
      posts,
      total,
      page: pagination.page,
      limit: pagination.limit,
      totalPages: Math.ceil(total / pagination.limit),
    };
  }

  async create(input: CreatePostInput): Promise<Post> {
    return this.store.create(input);
  }

  async update(
    id: string,
    updates: UpdatePostInput,
    requesterId: string,
    requesterRole: string,
  ): Promise<{ post: Post | null; error?: string }> {
    const existing = this.store.findById(id);
    if (!existing) {
      return { post: null };
    }

    // Only author or admin can update
    if (existing.authorId !== requesterId && requesterRole !== 'admin') {
      return { post: null, error: 'Forbidden: you do not own this post' };
    }

    const updated = this.store.update(id, updates);
    return { post: updated ?? null };
  }

  async delete(
    id: string,
    requesterId: string,
    requesterRole: string,
  ): Promise<{ success: boolean; error?: string }> {
    const existing = this.store.findById(id);
    if (!existing) {
      return { success: false };
    }

    if (existing.authorId !== requesterId && requesterRole !== 'admin') {
      return { success: false, error: 'Forbidden: you do not own this post' };
    }

    const deleted = this.store.delete(id);
    return { success: deleted };
  }

  async incrementViews(id: string): Promise<void> {
    this.store.incrementViews(id);
  }

  async count(): Promise<number> {
    return this.store.count();
  }

  async getPopular(limit = 5): Promise<Post[]> {
    const { posts } = this.store.findAll(
      { status: 'published' },
      { page: 1, limit, sortBy: 'viewCount', sortOrder: 'desc' },
    );
    return posts;
  }

  async getRecent(limit = 10): Promise<Post[]> {
    const { posts } = this.store.findAll(
      { status: 'published' },
      { page: 1, limit, sortBy: 'createdAt', sortOrder: 'desc' },
    );
    return posts;
  }
}
