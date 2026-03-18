// User data management hook with CRUD, filtering, and pagination

import { useState, useEffect, useCallback } from 'react';
import type { User, UserRole, UserStatus, UserFormData } from '../types.js';
import { usePagination } from './usePagination.js';

// Realistic mock users
const MOCK_USERS: User[] = [
  { id: 'u1', email: 'alice@example.com', name: 'Alice Johnson', username: 'alicej', role: 'admin', status: 'active', createdAt: '2023-01-15T10:00:00Z', updatedAt: '2024-11-20T08:30:00Z', lastLoginAt: '2025-03-16T14:22:00Z', postsCount: 42, location: 'San Francisco, CA', bio: 'Platform administrator and lead developer.' },
  { id: 'u2', email: 'bob@example.com', name: 'Bob Smith', username: 'bobs', role: 'editor', status: 'active', createdAt: '2023-02-20T09:00:00Z', updatedAt: '2025-01-10T11:00:00Z', lastLoginAt: '2025-03-15T10:05:00Z', postsCount: 128, location: 'New York, NY', bio: 'Content editor with a focus on tech topics.' },
  { id: 'u3', email: 'carol@example.com', name: 'Carol White', username: 'carolw', role: 'moderator', status: 'active', createdAt: '2023-03-10T14:00:00Z', updatedAt: '2025-02-01T09:45:00Z', lastLoginAt: '2025-03-14T16:30:00Z', postsCount: 15, location: 'Austin, TX', bio: 'Community moderator.' },
  { id: 'u4', email: 'dave@example.com', name: 'Dave Brown', username: 'daveb', role: 'viewer', status: 'inactive', createdAt: '2023-04-05T11:00:00Z', updatedAt: '2024-06-15T07:00:00Z', lastLoginAt: '2024-06-14T09:00:00Z', postsCount: 0, location: 'Chicago, IL' },
  { id: 'u5', email: 'eve@example.com', name: 'Eve Martinez', username: 'evem', role: 'editor', status: 'active', createdAt: '2023-05-22T08:30:00Z', updatedAt: '2025-03-01T10:00:00Z', lastLoginAt: '2025-03-16T09:15:00Z', postsCount: 67, location: 'Miami, FL', bio: 'Freelance writer and editor.' },
  { id: 'u6', email: 'frank@example.com', name: 'Frank Lee', username: 'frankl', role: 'viewer', status: 'suspended', createdAt: '2023-06-11T13:00:00Z', updatedAt: '2024-09-20T12:00:00Z', postsCount: 3, location: 'Seattle, WA' },
  { id: 'u7', email: 'grace@example.com', name: 'Grace Kim', username: 'gracek', role: 'editor', status: 'active', createdAt: '2023-07-08T10:30:00Z', updatedAt: '2025-02-28T14:00:00Z', lastLoginAt: '2025-03-16T11:00:00Z', postsCount: 89, location: 'Los Angeles, CA', bio: 'Senior editor, lifestyle & culture.' },
  { id: 'u8', email: 'henry@example.com', name: 'Henry Zhang', username: 'henryz', role: 'moderator', status: 'active', createdAt: '2023-08-19T15:00:00Z', updatedAt: '2025-01-15T08:20:00Z', lastLoginAt: '2025-03-13T17:45:00Z', postsCount: 7, location: 'Boston, MA' },
  { id: 'u9', email: 'iris@example.com', name: 'Iris Patel', username: 'irisp', role: 'viewer', status: 'pending', createdAt: '2025-03-10T09:00:00Z', updatedAt: '2025-03-10T09:00:00Z', postsCount: 0, location: 'Denver, CO' },
  { id: 'u10', email: 'jack@example.com', name: 'Jack Wilson', username: 'jackw', role: 'editor', status: 'active', createdAt: '2023-09-30T11:00:00Z', updatedAt: '2025-03-05T10:30:00Z', lastLoginAt: '2025-03-15T14:00:00Z', postsCount: 54, location: 'Portland, OR', bio: 'Tech journalist and blogger.' },
  { id: 'u11', email: 'kate@example.com', name: 'Kate Thompson', username: 'katet', role: 'editor', status: 'active', createdAt: '2023-10-14T08:00:00Z', updatedAt: '2025-03-10T09:00:00Z', lastLoginAt: '2025-03-16T08:00:00Z', postsCount: 201, location: 'Nashville, TN', bio: 'Music and entertainment editor.' },
  { id: 'u12', email: 'leo@example.com', name: 'Leo Garcia', username: 'leog', role: 'admin', status: 'active', createdAt: '2022-12-01T10:00:00Z', updatedAt: '2025-03-15T16:00:00Z', lastLoginAt: '2025-03-16T07:30:00Z', postsCount: 11, location: 'Houston, TX', bio: 'Co-founder and system administrator.' },
];

function delay(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms));
}

export interface UseUsersReturn {
  users: User[];
  allUsers: User[];
  loading: boolean;
  error: string | null;
  search: string;
  setSearch: (v: string) => void;
  roleFilter: UserRole | '';
  setRoleFilter: (v: UserRole | '') => void;
  statusFilter: UserStatus | '';
  setStatusFilter: (v: UserStatus | '') => void;
  selectedIds: Set<string>;
  toggleSelect: (id: string) => void;
  toggleSelectAll: () => void;
  createUser: (data: UserFormData) => Promise<void>;
  updateUser: (id: string, data: Partial<UserFormData>) => Promise<void>;
  deleteUser: (id: string) => Promise<void>;
  suspendUser: (id: string) => Promise<void>;
  activateUser: (id: string) => Promise<void>;
  pagination: ReturnType<typeof usePagination>;
  refresh: () => void;
}

export function useUsers(): UseUsersReturn {
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | ''>('');
  const [statusFilter, setStatusFilter] = useState<UserStatus | ''>('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [version, setVersion] = useState(0);

  const pagination = usePagination({ initialPageSize: 10 });

  // Load mock data
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    delay(300).then(() => {
      if (!cancelled) {
        setAllUsers(MOCK_USERS);
        setLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [version]);

  // Apply filters
  const filtered = allUsers.filter(u => {
    if (search) {
      const q = search.toLowerCase();
      if (!u.name.toLowerCase().includes(q) && !u.email.toLowerCase().includes(q) && !u.username.toLowerCase().includes(q)) return false;
    }
    if (roleFilter && u.role !== roleFilter) return false;
    if (statusFilter && u.status !== statusFilter) return false;
    return true;
  });

  // Update total whenever filter changes
  useEffect(() => {
    pagination.setTotal(filtered.length);
    pagination.firstPage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, roleFilter, statusFilter, allUsers.length]);

  const { page, pageSize } = pagination.pagination;
  const users = filtered.slice((page - 1) * pageSize, page * pageSize);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }, []);

  const toggleSelectAll = useCallback(() => {
    setSelectedIds(prev => {
      if (prev.size === users.length && users.every(u => prev.has(u.id))) return new Set();
      return new Set(users.map(u => u.id));
    });
  }, [users]);

  const createUser = useCallback(async (data: UserFormData) => {
    await delay(400);
    const newUser: User = {
      id: `u${Date.now()}`,
      ...data,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      postsCount: 0,
    };
    setAllUsers(prev => [newUser, ...prev]);
  }, []);

  const updateUser = useCallback(async (id: string, data: Partial<UserFormData>) => {
    await delay(400);
    setAllUsers(prev => prev.map(u => u.id === id ? { ...u, ...data, updatedAt: new Date().toISOString() } : u));
  }, []);

  const deleteUser = useCallback(async (id: string) => {
    await delay(300);
    setAllUsers(prev => prev.filter(u => u.id !== id));
    setSelectedIds(prev => { const n = new Set(prev); n.delete(id); return n; });
  }, []);

  const suspendUser = useCallback(async (id: string) => {
    await delay(300);
    setAllUsers(prev => prev.map(u => u.id === id ? { ...u, status: 'suspended', updatedAt: new Date().toISOString() } : u));
  }, []);

  const activateUser = useCallback(async (id: string) => {
    await delay(300);
    setAllUsers(prev => prev.map(u => u.id === id ? { ...u, status: 'active', updatedAt: new Date().toISOString() } : u));
  }, []);

  const refresh = useCallback(() => setVersion(v => v + 1), []);

  return {
    users,
    allUsers,
    loading,
    error,
    search,
    setSearch,
    roleFilter,
    setRoleFilter,
    statusFilter,
    setStatusFilter,
    selectedIds,
    toggleSelect,
    toggleSelectAll,
    createUser,
    updateUser,
    deleteUser,
    suspendUser,
    activateUser,
    pagination,
    refresh,
  };
}
