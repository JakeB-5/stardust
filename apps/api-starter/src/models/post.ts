/**
 * api-starter - Post Model
 *
 * Defines the Post entity and in-memory store for the starter template.
 */

export type PostStatus = 'draft' | 'published' | 'archived';

export interface Post {
  id: string;
  title: string;
  slug: string;
  content: string;
  excerpt: string;
  authorId: string;
  status: PostStatus;
  tags: string[];
  viewCount: number;
  createdAt: Date;
  updatedAt: Date;
  publishedAt?: Date;
}

export type CreatePostInput = {
  title: string;
  content: string;
  excerpt?: string;
  authorId: string;
  status?: PostStatus;
  tags?: string[];
};

export type UpdatePostInput = Partial<
  Pick<Post, 'title' | 'content' | 'excerpt' | 'status' | 'tags'>
>;

export interface PostFilters {
  authorId?: string;
  status?: PostStatus;
  tag?: string;
  search?: string;
}

export interface PaginationOptions {
  page: number;
  limit: number;
  sortBy?: 'createdAt' | 'updatedAt' | 'viewCount' | 'title';
  sortOrder?: 'asc' | 'desc';
}

function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim();
}

/**
 * In-memory post store. Replace with DatabaseClient in production.
 */
export class PostStore {
  private posts = new Map<string, Post>();
  private slugIndex = new Map<string, string>(); // slug -> id

  findById(id: string): Post | undefined {
    return this.posts.get(id);
  }

  findBySlug(slug: string): Post | undefined {
    const id = this.slugIndex.get(slug);
    return id ? this.posts.get(id) : undefined;
  }

  findAll(
    filters: PostFilters,
    pagination: PaginationOptions,
  ): { posts: Post[]; total: number } {
    let all = Array.from(this.posts.values());

    if (filters.authorId) {
      all = all.filter((p) => p.authorId === filters.authorId);
    }
    if (filters.status) {
      all = all.filter((p) => p.status === filters.status);
    }
    if (filters.tag) {
      all = all.filter((p) => p.tags.includes(filters.tag!));
    }
    if (filters.search) {
      const q = filters.search.toLowerCase();
      all = all.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.excerpt.toLowerCase().includes(q),
      );
    }

    // Sort
    const sortBy = pagination.sortBy ?? 'createdAt';
    const sortOrder = pagination.sortOrder ?? 'desc';
    all.sort((a, b) => {
      const aVal = a[sortBy] instanceof Date
        ? (a[sortBy] as Date).getTime()
        : (a[sortBy] as number | string);
      const bVal = b[sortBy] instanceof Date
        ? (b[sortBy] as Date).getTime()
        : (b[sortBy] as number | string);
      if (aVal < bVal) return sortOrder === 'asc' ? -1 : 1;
      if (aVal > bVal) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });

    const total = all.length;
    const start = (pagination.page - 1) * pagination.limit;
    const posts = all.slice(start, start + pagination.limit);

    return { posts, total };
  }

  create(input: CreatePostInput): Post {
    const now = new Date();
    const baseSlug = slugify(input.title);
    let slug = baseSlug;
    let counter = 1;

    // Ensure unique slug
    while (this.slugIndex.has(slug)) {
      slug = `${baseSlug}-${counter++}`;
    }

    const post: Post = {
      id: crypto.randomUUID(),
      title: input.title,
      slug,
      content: input.content,
      excerpt: input.excerpt ?? input.content.slice(0, 200),
      authorId: input.authorId,
      status: input.status ?? 'draft',
      tags: input.tags ?? [],
      viewCount: 0,
      createdAt: now,
      updatedAt: now,
      publishedAt: input.status === 'published' ? now : undefined,
    };

    this.posts.set(post.id, post);
    this.slugIndex.set(post.slug, post.id);
    return post;
  }

  update(id: string, updates: UpdatePostInput): Post | undefined {
    const post = this.posts.get(id);
    if (!post) return undefined;

    // If title changed, regenerate slug
    let slug = post.slug;
    if (updates.title && updates.title !== post.title) {
      const baseSlug = slugify(updates.title);
      slug = baseSlug;
      let counter = 1;
      while (this.slugIndex.has(slug) && this.slugIndex.get(slug) !== id) {
        slug = `${baseSlug}-${counter++}`;
      }
      // Remove old slug index
      this.slugIndex.delete(post.slug);
      this.slugIndex.set(slug, id);
    }

    const updated: Post = {
      ...post,
      ...updates,
      slug,
      updatedAt: new Date(),
      publishedAt:
        updates.status === 'published' && post.status !== 'published'
          ? new Date()
          : post.publishedAt,
    };

    this.posts.set(id, updated);
    return updated;
  }

  incrementViews(id: string): void {
    const post = this.posts.get(id);
    if (post) {
      post.viewCount += 1;
    }
  }

  delete(id: string): boolean {
    const post = this.posts.get(id);
    if (!post) return false;
    this.slugIndex.delete(post.slug);
    return this.posts.delete(id);
  }

  count(): number {
    return this.posts.size;
  }
}
