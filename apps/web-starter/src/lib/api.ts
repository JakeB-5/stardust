/**
 * web-starter - API Client
 *
 * Typed HTTP client for communicating with the api-starter backend.
 * Handles token refresh, request queuing, and error normalization.
 */

import type {
  User,
  Post,
  TokenPair,
  ApiResponse,
  PaginatedResponse,
  LoginFormData,
  RegisterFormData,
} from '../types.js';

const BASE_URL = (typeof window !== 'undefined'
  ? (window as Window & { __ENV__?: { API_URL?: string } }).__ENV__?.API_URL
  : process.env.API_URL) ?? 'http://localhost:3000';

// ---------------------------------------------------------------------------
// Token storage
// ---------------------------------------------------------------------------

function getTokens(): TokenPair | null {
  try {
    const raw = localStorage.getItem('stardust:tokens');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function setTokens(tokens: TokenPair): void {
  localStorage.setItem('stardust:tokens', JSON.stringify(tokens));
}

function clearTokens(): void {
  localStorage.removeItem('stardust:tokens');
}

// ---------------------------------------------------------------------------
// Request helpers
// ---------------------------------------------------------------------------

let refreshPromise: Promise<TokenPair | null> | null = null;

async function doRefresh(refreshToken: string): Promise<TokenPair | null> {
  try {
    const res = await fetch(`${BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) return null;
    const json = await res.json() as { tokens: TokenPair };
    setTokens(json.tokens);
    return json.tokens;
  } catch {
    return null;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  retry = true,
): Promise<T> {
  const tokens = getTokens();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };

  if (tokens?.accessToken) {
    headers['Authorization'] = `Bearer ${tokens.accessToken}`;
  }

  const res = await fetch(`${BASE_URL}${path}`, { ...options, headers });

  // Handle 401 with token refresh
  if (res.status === 401 && retry && tokens?.refreshToken) {
    if (!refreshPromise) {
      refreshPromise = doRefresh(tokens.refreshToken).finally(() => {
        refreshPromise = null;
      });
    }

    const newTokens = await refreshPromise;
    if (newTokens) {
      return request<T>(path, options, false);
    }

    clearTokens();
    window.dispatchEvent(new CustomEvent('stardust:logout'));
    throw new ApiClientError('Session expired', 401, 'SESSION_EXPIRED');
  }

  if (!res.ok) {
    let errorBody: Record<string, unknown> = {};
    try {
      errorBody = await res.json() as Record<string, unknown>;
    } catch { /* ignore */ }

    const errObj = errorBody.error as Record<string, unknown> | undefined;
    throw new ApiClientError(
      (errObj?.message as string | undefined) ?? res.statusText,
      res.status,
      (errObj?.code as string | undefined) ?? 'API_ERROR',
      errObj?.details as unknown,
    );
  }

  // 204 No Content
  if (res.status === 204) {
    return undefined as T;
  }

  return res.json() as Promise<T>;
}

// ---------------------------------------------------------------------------
// API Error class
// ---------------------------------------------------------------------------

export class ApiClientError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public code: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

// ---------------------------------------------------------------------------
// Auth API
// ---------------------------------------------------------------------------

export const authApi = {
  async register(data: RegisterFormData): Promise<{ user: User; tokens: TokenPair }> {
    const res = await request<{ user: User; tokens: TokenPair }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: data.name,
        email: data.email,
        password: data.password,
      }),
    });
    setTokens(res.tokens);
    return res;
  },

  async login(data: LoginFormData): Promise<{ user: User; tokens: TokenPair }> {
    const res = await request<{ user: User; tokens: TokenPair }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    setTokens(res.tokens);
    return res;
  },

  async logout(): Promise<void> {
    try {
      await request('/auth/logout', { method: 'POST' });
    } finally {
      clearTokens();
    }
  },

  async me(): Promise<User> {
    const res = await request<{ user: User }>('/auth/me');
    return res.user;
  },

  async refresh(refreshToken: string): Promise<TokenPair | null> {
    return doRefresh(refreshToken);
  },
};

// ---------------------------------------------------------------------------
// Users API
// ---------------------------------------------------------------------------

export const usersApi = {
  async list(params: { page?: number; limit?: number; role?: string } = {}): Promise<PaginatedResponse<User>> {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.role) qs.set('role', params.role);
    return request<PaginatedResponse<User>>(`/users?${qs}`);
  },

  async get(id: string): Promise<User> {
    const res = await request<ApiResponse<User>>(`/users/${id}`);
    return res.data;
  },

  async update(id: string, updates: Partial<Pick<User, 'name' | 'bio' | 'avatarUrl'>>): Promise<User> {
    const res = await request<ApiResponse<User>>(`/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    return res.data;
  },

  async delete(id: string): Promise<void> {
    return request<void>(`/users/${id}`, { method: 'DELETE' });
  },
};

// ---------------------------------------------------------------------------
// Posts API
// ---------------------------------------------------------------------------

export const postsApi = {
  async list(params: {
    page?: number;
    limit?: number;
    status?: string;
    tag?: string;
    search?: string;
    sortBy?: string;
    sortOrder?: string;
  } = {}): Promise<PaginatedResponse<Post>> {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined) qs.set(k, String(v));
    });
    return request<PaginatedResponse<Post>>(`/posts?${qs}`);
  },

  async get(id: string): Promise<Post> {
    const res = await request<ApiResponse<Post>>(`/posts/${id}`);
    return res.data;
  },

  async getBySlug(slug: string): Promise<Post> {
    const res = await request<ApiResponse<Post>>(`/posts/slug/${slug}`);
    return res.data;
  },

  async create(data: {
    title: string;
    content: string;
    excerpt?: string;
    status?: string;
    tags?: string[];
  }): Promise<Post> {
    const res = await request<ApiResponse<Post>>('/posts', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    return res.data;
  },

  async update(id: string, data: Partial<Omit<Post, 'id' | 'authorId' | 'slug' | 'viewCount' | 'createdAt' | 'updatedAt'>>): Promise<Post> {
    const res = await request<ApiResponse<Post>>(`/posts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
    return res.data;
  },

  async delete(id: string): Promise<void> {
    return request<void>(`/posts/${id}`, { method: 'DELETE' });
  },

  async publish(id: string): Promise<Post> {
    const res = await request<{ data: Post }>(`/posts/${id}/publish`, { method: 'POST' });
    return res.data;
  },

  async getPopular(limit = 5): Promise<Post[]> {
    const res = await request<{ data: Post[] }>(`/posts/popular?limit=${limit}`);
    return res.data;
  },

  async getRecent(limit = 10): Promise<Post[]> {
    const res = await request<{ data: Post[] }>(`/posts/recent?limit=${limit}`);
    return res.data;
  },
};
