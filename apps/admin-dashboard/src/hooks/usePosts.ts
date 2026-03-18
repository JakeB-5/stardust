// Post data management hook with filtering, status updates, and bulk actions

import { useState, useEffect, useCallback } from 'react';
import type { Post, PostStatus } from '../types.js';
import { usePagination } from './usePagination.js';

const MOCK_POSTS: Post[] = [
  { id: 'p1', title: 'Getting Started with TypeScript 5.0', slug: 'getting-started-typescript-5', excerpt: 'An in-depth guide to the new features in TypeScript 5.0 and how to upgrade your projects.', status: 'published', authorId: 'u2', authorName: 'Bob Smith', tags: ['typescript', 'javascript', 'tutorial'], viewCount: 12840, commentCount: 47, createdAt: '2024-10-01T10:00:00Z', updatedAt: '2024-10-05T14:30:00Z', publishedAt: '2024-10-05T14:30:00Z' },
  { id: 'p2', title: 'React 19 Deep Dive: Concurrent Features', slug: 'react-19-concurrent-features', excerpt: 'Exploring the concurrent rendering model, Suspense improvements, and new hooks in React 19.', status: 'published', authorId: 'u7', authorName: 'Grace Kim', tags: ['react', 'frontend', 'performance'], viewCount: 9210, commentCount: 61, createdAt: '2024-10-15T09:00:00Z', updatedAt: '2024-10-18T11:00:00Z', publishedAt: '2024-10-18T11:00:00Z' },
  { id: 'p3', title: 'Building a REST API with Node.js and Fastify', slug: 'rest-api-nodejs-fastify', excerpt: 'Step-by-step tutorial for building a production-ready REST API using Fastify and TypeScript.', status: 'published', authorId: 'u10', authorName: 'Jack Wilson', tags: ['nodejs', 'api', 'backend'], viewCount: 7650, commentCount: 33, createdAt: '2024-11-02T08:00:00Z', updatedAt: '2024-11-04T10:00:00Z', publishedAt: '2024-11-04T10:00:00Z' },
  { id: 'p4', title: 'Database Performance Tuning: PostgreSQL Edition', slug: 'postgresql-performance-tuning', excerpt: 'Comprehensive guide to indexing strategies, query optimization, and connection pooling in PostgreSQL.', status: 'published', authorId: 'u2', authorName: 'Bob Smith', tags: ['postgresql', 'database', 'performance'], viewCount: 5430, commentCount: 28, createdAt: '2024-11-20T11:00:00Z', updatedAt: '2024-11-22T09:00:00Z', publishedAt: '2024-11-22T09:00:00Z' },
  { id: 'p5', title: 'The Future of Web Authentication', slug: 'future-web-authentication', excerpt: 'Passkeys, WebAuthn, and the passwordless future — what developers need to know now.', status: 'draft', authorId: 'u5', authorName: 'Eve Martinez', tags: ['security', 'authentication', 'webauthn'], viewCount: 0, commentCount: 0, createdAt: '2025-01-10T14:00:00Z', updatedAt: '2025-03-01T16:00:00Z' },
  { id: 'p6', title: 'Designing Scalable Microservices Architecture', slug: 'scalable-microservices-architecture', excerpt: 'Patterns and practices for building microservices that scale horizontally without sacrificing reliability.', status: 'published', authorId: 'u7', authorName: 'Grace Kim', tags: ['architecture', 'microservices', 'devops'], viewCount: 8900, commentCount: 52, createdAt: '2024-12-01T10:00:00Z', updatedAt: '2024-12-03T12:00:00Z', publishedAt: '2024-12-03T12:00:00Z' },
  { id: 'p7', title: 'CSS Grid Masterclass: Advanced Layouts', slug: 'css-grid-masterclass', excerpt: 'Advanced techniques for building complex, responsive layouts using CSS Grid.', status: 'published', authorId: 'u11', authorName: 'Kate Thompson', tags: ['css', 'frontend', 'design'], viewCount: 6120, commentCount: 19, createdAt: '2024-12-15T09:30:00Z', updatedAt: '2024-12-16T10:00:00Z', publishedAt: '2024-12-16T10:00:00Z' },
  { id: 'p8', title: 'Understanding Event Sourcing', slug: 'understanding-event-sourcing', excerpt: 'A practical introduction to event sourcing patterns and when to use them in modern applications.', status: 'pending_review', authorId: 'u10', authorName: 'Jack Wilson', tags: ['architecture', 'cqrs', 'backend'], viewCount: 0, commentCount: 0, createdAt: '2025-02-15T11:00:00Z', updatedAt: '2025-03-10T09:00:00Z' },
  { id: 'p9', title: 'Kubernetes for Developers: A Practical Guide', slug: 'kubernetes-developers-guide', excerpt: 'Everything a developer needs to know to deploy and manage applications on Kubernetes.', status: 'published', authorId: 'u2', authorName: 'Bob Smith', tags: ['kubernetes', 'devops', 'containers'], viewCount: 11230, commentCount: 74, createdAt: '2025-01-05T10:00:00Z', updatedAt: '2025-01-08T14:00:00Z', publishedAt: '2025-01-08T14:00:00Z' },
  { id: 'p10', title: 'Introduction to Machine Learning with Python', slug: 'ml-intro-python', excerpt: 'A beginner-friendly walkthrough of core ML concepts using scikit-learn and real datasets.', status: 'archived', authorId: 'u5', authorName: 'Eve Martinez', tags: ['python', 'machine-learning', 'data-science'], viewCount: 3210, commentCount: 12, createdAt: '2024-03-01T08:00:00Z', updatedAt: '2024-09-01T10:00:00Z', publishedAt: '2024-03-05T10:00:00Z' },
  { id: 'p11', title: 'WebSockets vs Server-Sent Events', slug: 'websockets-vs-sse', excerpt: 'Comparing real-time communication patterns and when to choose each approach.', status: 'draft', authorId: 'u7', authorName: 'Grace Kim', tags: ['websockets', 'real-time', 'backend'], viewCount: 0, commentCount: 0, createdAt: '2025-03-01T14:00:00Z', updatedAt: '2025-03-14T10:00:00Z' },
  { id: 'p12', title: 'Building a Design System from Scratch', slug: 'design-system-from-scratch', excerpt: 'Practical steps to create a consistent, scalable design system for your organization.', status: 'published', authorId: 'u11', authorName: 'Kate Thompson', tags: ['design', 'ui', 'component-library'], viewCount: 4780, commentCount: 31, createdAt: '2025-01-20T09:00:00Z', updatedAt: '2025-01-22T11:00:00Z', publishedAt: '2025-01-22T11:00:00Z' },
];

function delay(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms));
}

export interface UsePostsReturn {
  posts: Post[];
  allPosts: Post[];
  loading: boolean;
  error: string | null;
  search: string;
  setSearch: (v: string) => void;
  statusFilter: PostStatus | '';
  setStatusFilter: (v: PostStatus | '') => void;
  selectedIds: Set<string>;
  toggleSelect: (id: string) => void;
  toggleSelectAll: () => void;
  updateStatus: (id: string, status: PostStatus) => Promise<void>;
  bulkUpdateStatus: (ids: string[], status: PostStatus) => Promise<void>;
  deletePost: (id: string) => Promise<void>;
  bulkDelete: (ids: string[]) => Promise<void>;
  pagination: ReturnType<typeof usePagination>;
  refresh: () => void;
}

export function usePosts(): UsePostsReturn {
  const [allPosts, setAllPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<PostStatus | ''>('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [version, setVersion] = useState(0);

  const pagination = usePagination({ initialPageSize: 10 });

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    delay(300).then(() => {
      if (!cancelled) {
        setAllPosts(MOCK_POSTS);
        setLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [version]);

  const filtered = allPosts.filter(p => {
    if (search) {
      const q = search.toLowerCase();
      if (!p.title.toLowerCase().includes(q) && !p.authorName.toLowerCase().includes(q)) return false;
    }
    if (statusFilter && p.status !== statusFilter) return false;
    return true;
  });

  useEffect(() => {
    pagination.setTotal(filtered.length);
    pagination.firstPage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, statusFilter, allPosts.length]);

  const { page, pageSize } = pagination.pagination;
  const posts = filtered.slice((page - 1) * pageSize, page * pageSize);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const toggleSelectAll = useCallback(() => {
    setSelectedIds(prev => {
      if (prev.size === posts.length && posts.every(p => prev.has(p.id))) return new Set();
      return new Set(posts.map(p => p.id));
    });
  }, [posts]);

  const updateStatus = useCallback(async (id: string, status: PostStatus) => {
    await delay(300);
    setAllPosts(prev => prev.map(p => p.id === id ? {
      ...p,
      status,
      updatedAt: new Date().toISOString(),
      publishedAt: status === 'published' ? new Date().toISOString() : p.publishedAt,
    } : p));
  }, []);

  const bulkUpdateStatus = useCallback(async (ids: string[], status: PostStatus) => {
    await delay(400);
    const idSet = new Set(ids);
    setAllPosts(prev => prev.map(p => idSet.has(p.id) ? {
      ...p,
      status,
      updatedAt: new Date().toISOString(),
      publishedAt: status === 'published' ? new Date().toISOString() : p.publishedAt,
    } : p));
    setSelectedIds(new Set());
  }, []);

  const deletePost = useCallback(async (id: string) => {
    await delay(300);
    setAllPosts(prev => prev.filter(p => p.id !== id));
    setSelectedIds(prev => { const n = new Set(prev); n.delete(id); return n; });
  }, []);

  const bulkDelete = useCallback(async (ids: string[]) => {
    await delay(400);
    const idSet = new Set(ids);
    setAllPosts(prev => prev.filter(p => !idSet.has(p.id)));
    setSelectedIds(new Set());
  }, []);

  const refresh = useCallback(() => setVersion(v => v + 1), []);

  return {
    posts,
    allPosts,
    loading,
    error,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    selectedIds,
    toggleSelect,
    toggleSelectAll,
    updateStatus,
    bulkUpdateStatus,
    deletePost,
    bulkDelete,
    pagination,
    refresh,
  };
}
