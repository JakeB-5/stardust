/**
 * api-starter - User Service
 *
 * Business logic for user management: CRUD, pagination, and profile updates.
 */

import { UserStore, type User, type PublicUser, type CreateUserInput, type UpdateUserInput } from '../models/user.js';

export interface PaginatedUsers {
  users: PublicUser[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

function toPublicUser(user: User): PublicUser {
  const { passwordHash: _hash, ...pub } = user;
  return pub;
}

export class UserService {
  private store = new UserStore();

  async findById(id: string): Promise<PublicUser | null> {
    const user = this.store.findById(id);
    return user ? toPublicUser(user) : null;
  }

  async findByIdWithHash(id: string): Promise<User | null> {
    return this.store.findById(id) ?? null;
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.store.findByEmail(email) ?? null;
  }

  async list(options: {
    page: number;
    limit: number;
    role?: string;
  }): Promise<PaginatedUsers> {
    const { users, total } = this.store.findAll(options);
    return {
      users: users.map(toPublicUser),
      total,
      page: options.page,
      limit: options.limit,
      totalPages: Math.ceil(total / options.limit),
    };
  }

  async create(input: CreateUserInput): Promise<PublicUser> {
    // Check email uniqueness
    const existing = this.store.findByEmail(input.email);
    if (existing) {
      throw new Error('Email already registered');
    }

    const now = new Date();
    const user: User = {
      id: crypto.randomUUID(),
      name: input.name,
      email: input.email.toLowerCase(),
      passwordHash: input.passwordHash,
      role: input.role ?? 'user',
      isActive: true,
      emailVerified: false,
      createdAt: now,
      updatedAt: now,
    };

    const created = this.store.create(user);
    return toPublicUser(created);
  }

  async update(id: string, updates: UpdateUserInput): Promise<PublicUser | null> {
    const updated = this.store.update(id, updates);
    return updated ? toPublicUser(updated) : null;
  }

  async delete(id: string): Promise<boolean> {
    return this.store.delete(id);
  }

  async updateLastLogin(id: string): Promise<void> {
    this.store.update(id, {} as UpdateUserInput);
    const user = this.store.findById(id);
    if (user) {
      (user as User).lastLoginAt = new Date();
    }
  }

  async count(): Promise<number> {
    return this.store.count();
  }

  async setEmailVerified(id: string, verified: boolean): Promise<void> {
    this.store.update(id, { emailVerified: verified });
  }

  async setActiveStatus(id: string, isActive: boolean): Promise<PublicUser | null> {
    const updated = this.store.update(id, { isActive });
    return updated ? toPublicUser(updated) : null;
  }
}
