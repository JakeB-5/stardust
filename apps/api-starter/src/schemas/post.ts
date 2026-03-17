/**
 * api-starter - Post Validation Schemas
 *
 * Defines validation schemas for post-related request bodies
 * using @stardust/validation.
 */

import { v, type InferOutput } from '@stardust/validation';

// ---------------------------------------------------------------------------
// Create Post
// ---------------------------------------------------------------------------

export const createPostSchema = v.object({
  title: v
    .string()
    .min(3, 'Title must be at least 3 characters')
    .max(200, 'Title cannot exceed 200 characters')
    .trim(),
  content: v
    .string()
    .min(10, 'Content must be at least 10 characters')
    .max(50_000, 'Content cannot exceed 50,000 characters'),
  excerpt: v
    .string()
    .max(500, 'Excerpt cannot exceed 500 characters')
    .trim()
    .optional(),
  status: v.enum(['draft', 'published', 'archived']).default('draft'),
  tags: v
    .array(v.string().min(1).max(50).trim())
    .max(10, 'Cannot have more than 10 tags')
    .default([]),
});

export type CreatePostInput = InferOutput<typeof createPostSchema>;

// ---------------------------------------------------------------------------
// Update Post
// ---------------------------------------------------------------------------

export const updatePostSchema = v.object({
  title: v
    .string()
    .min(3, 'Title must be at least 3 characters')
    .max(200, 'Title cannot exceed 200 characters')
    .trim()
    .optional(),
  content: v
    .string()
    .min(10, 'Content must be at least 10 characters')
    .max(50_000, 'Content cannot exceed 50,000 characters')
    .optional(),
  excerpt: v
    .string()
    .max(500, 'Excerpt cannot exceed 500 characters')
    .trim()
    .optional(),
  status: v.enum(['draft', 'published', 'archived']).optional(),
  tags: v
    .array(v.string().min(1).max(50).trim())
    .max(10, 'Cannot have more than 10 tags')
    .optional(),
});

export type UpdatePostInput = InferOutput<typeof updatePostSchema>;

// ---------------------------------------------------------------------------
// List Posts Query
// ---------------------------------------------------------------------------

export const listPostsQuerySchema = v.object({
  page: v.coerce.number().int().min(1).default(1),
  limit: v.coerce.number().int().min(1).max(100).default(20),
  status: v.enum(['draft', 'published', 'archived']).optional(),
  tag: v.string().max(50).trim().optional(),
  search: v.string().max(200).trim().optional(),
  sortBy: v
    .enum(['createdAt', 'updatedAt', 'viewCount', 'title'])
    .default('createdAt'),
  sortOrder: v.enum(['asc', 'desc']).default('desc'),
  authorId: v.string().uuid().optional(),
});

export type ListPostsQuery = InferOutput<typeof listPostsQuerySchema>;
