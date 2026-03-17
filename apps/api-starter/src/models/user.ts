/**
 * api-starter - User Model
 *
 * Defines the User entity structure and in-memory store for the starter template.
 * In a real application this would extend @stardust/db Model.
 */

export interface User {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: 'admin' | 'user' | 'moderator';
  isActive: boolean;
  emailVerified: boolean;
  avatarUrl?: string;
  bio?: string;
  createdAt: Date;
  updatedAt: Date;
  lastLoginAt?: Date;
}

export type PublicUser = Omit<User, 'passwordHash'>;

export type CreateUserInput = {
  name: string;
  email: string;
  passwordHash: string;
  role?: User['role'];
};

export type UpdateUserInput = Partial<
  Pick<User, 'name' | 'bio' | 'avatarUrl' | 'isActive' | 'emailVerified' | 'role'>
>;

/**
 * Simple in-memory user store for the starter template.
 * Replace with a DatabaseClient-backed store in production.
 */
export class UserStore {
  private users = new Map<string, User>();
  private emailIndex = new Map<string, string>(); // email -> id

  findById(id: string): User | undefined {
    return this.users.get(id);
  }

  findByEmail(email: string): User | undefined {
    const id = this.emailIndex.get(email.toLowerCase());
    return id ? this.users.get(id) : undefined;
  }

  findAll(options: { page: number; limit: number; role?: string }): {
    users: User[];
    total: number;
  } {
    let all = Array.from(this.users.values());

    if (options.role) {
      all = all.filter((u) => u.role === options.role);
    }

    const total = all.length;
    const start = (options.page - 1) * options.limit;
    const users = all.slice(start, start + options.limit);

    return { users, total };
  }

  create(user: User): User {
    this.users.set(user.id, user);
    this.emailIndex.set(user.email.toLowerCase(), user.id);
    return user;
  }

  update(id: string, updates: UpdateUserInput): User | undefined {
    const user = this.users.get(id);
    if (!user) return undefined;

    const updated: User = {
      ...user,
      ...updates,
      updatedAt: new Date(),
    };
    this.users.set(id, updated);
    return updated;
  }

  delete(id: string): boolean {
    const user = this.users.get(id);
    if (!user) return false;
    this.emailIndex.delete(user.email.toLowerCase());
    return this.users.delete(id);
  }

  count(): number {
    return this.users.size;
  }
}
