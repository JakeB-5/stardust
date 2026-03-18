// Admin API client with auth headers and typed responses

import type { User, Post, LogEntry, AnalyticsData, TopPage, TrafficSource, AppSettings, UserFormData } from '../types.js';

const BASE_URL = (typeof window !== 'undefined' && (window as { __ADMIN_API_URL__?: string }).__ADMIN_API_URL__) || 'http://localhost:4000/api/admin';

interface ApiResponse<T> {
  data: T;
  meta?: {
    total: number;
    page: number;
    pageSize: number;
  };
}

interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}

export class AdminApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AdminApiError';
  }
}

function getAuthToken(): string | null {
  if (typeof localStorage === 'undefined') return null;
  return localStorage.getItem('admin_token');
}

async function request<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Admin-Client': 'admin-dashboard/0.1.0',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let errorBody: ApiError = { code: 'UNKNOWN_ERROR', message: response.statusText };
    try {
      errorBody = await response.json() as ApiError;
    } catch {
      // ignore parse errors
    }
    throw new AdminApiError(errorBody.code, errorBody.message, response.status, errorBody.details);
  }

  return response.json() as Promise<T>;
}

// Users
export const usersApi = {
  list(params?: { page?: number; pageSize?: number; search?: string; role?: string; status?: string }) {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    if (params?.search) qs.set('search', params.search);
    if (params?.role) qs.set('role', params.role);
    if (params?.status) qs.set('status', params.status);
    return request<ApiResponse<User[]>>(`/users?${qs}`);
  },
  get(id: string) {
    return request<ApiResponse<User>>(`/users/${id}`);
  },
  create(data: UserFormData) {
    return request<ApiResponse<User>>('/users', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  update(id: string, data: Partial<UserFormData>) {
    return request<ApiResponse<User>>(`/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },
  delete(id: string) {
    return request<void>(`/users/${id}`, { method: 'DELETE' });
  },
  suspend(id: string) {
    return request<ApiResponse<User>>(`/users/${id}/suspend`, { method: 'POST' });
  },
  activate(id: string) {
    return request<ApiResponse<User>>(`/users/${id}/activate`, { method: 'POST' });
  },
};

// Posts
export const postsApi = {
  list(params?: { page?: number; pageSize?: number; search?: string; status?: string; authorId?: string }) {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    if (params?.search) qs.set('search', params.search);
    if (params?.status) qs.set('status', params.status);
    if (params?.authorId) qs.set('authorId', params.authorId);
    return request<ApiResponse<Post[]>>(`/posts?${qs}`);
  },
  get(id: string) {
    return request<ApiResponse<Post>>(`/posts/${id}`);
  },
  updateStatus(id: string, status: Post['status']) {
    return request<ApiResponse<Post>>(`/posts/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },
  bulkUpdateStatus(ids: string[], status: Post['status']) {
    return request<ApiResponse<{ updated: number }>>('/posts/bulk-status', {
      method: 'PATCH',
      body: JSON.stringify({ ids, status }),
    });
  },
  delete(id: string) {
    return request<void>(`/posts/${id}`, { method: 'DELETE' });
  },
  bulkDelete(ids: string[]) {
    return request<ApiResponse<{ deleted: number }>>('/posts/bulk-delete', {
      method: 'DELETE',
      body: JSON.stringify({ ids }),
    });
  },
};

// Analytics
export const analyticsApi = {
  getOverview(range: '7d' | '30d' | '90d' | '1y' = '30d') {
    return request<ApiResponse<AnalyticsData[]>>(`/analytics/overview?range=${range}`);
  },
  getTopPages(limit = 10) {
    return request<ApiResponse<TopPage[]>>(`/analytics/top-pages?limit=${limit}`);
  },
  getTrafficSources() {
    return request<ApiResponse<TrafficSource[]>>('/analytics/traffic-sources');
  },
};

// Logs
export const logsApi = {
  list(params?: { page?: number; pageSize?: number; level?: string; service?: string; search?: string; from?: string; to?: string }) {
    const qs = new URLSearchParams();
    if (params?.page) qs.set('page', String(params.page));
    if (params?.pageSize) qs.set('pageSize', String(params.pageSize));
    if (params?.level) qs.set('level', params.level);
    if (params?.service) qs.set('service', params.service);
    if (params?.search) qs.set('search', params.search);
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    return request<ApiResponse<LogEntry[]>>(`/logs?${qs}`);
  },
};

// Settings
export const settingsApi = {
  get() {
    return request<ApiResponse<AppSettings>>('/settings');
  },
  update(data: Partial<AppSettings>) {
    return request<ApiResponse<AppSettings>>('/settings', {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },
};
