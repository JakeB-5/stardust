/**
 * api-starter - User Validation Schemas
 *
 * Defines validation schemas for user-related request bodies
 * using @stardust/validation.
 */

import { v, type InferOutput } from '@stardust/validation';

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

export const registerSchema = v.object({
  name: v
    .string()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name cannot exceed 100 characters')
    .trim(),
  email: v
    .string()
    .email('Must be a valid email address')
    .toLowerCase(),
  password: v
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password cannot exceed 128 characters')
    .regex(
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
      'Password must contain uppercase, lowercase, and a number',
    ),
});

export type RegisterInput = InferOutput<typeof registerSchema>;

// ---------------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------------

export const loginSchema = v.object({
  email: v.string().email('Must be a valid email address').toLowerCase(),
  password: v.string().min(1, 'Password is required'),
});

export type LoginInput = InferOutput<typeof loginSchema>;

// ---------------------------------------------------------------------------
// Refresh Token
// ---------------------------------------------------------------------------

export const refreshSchema = v.object({
  refreshToken: v.string().min(1, 'Refresh token is required'),
});

export type RefreshInput = InferOutput<typeof refreshSchema>;

// ---------------------------------------------------------------------------
// Update User
// ---------------------------------------------------------------------------

export const updateUserSchema = v.object({
  name: v
    .string()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name cannot exceed 100 characters')
    .trim()
    .optional(),
  bio: v
    .string()
    .max(500, 'Bio cannot exceed 500 characters')
    .trim()
    .optional(),
  avatarUrl: v
    .string()
    .url('Avatar URL must be a valid URL')
    .optional(),
});

export type UpdateUserInput = InferOutput<typeof updateUserSchema>;

// ---------------------------------------------------------------------------
// Change Password
// ---------------------------------------------------------------------------

export const changePasswordSchema = v.object({
  currentPassword: v.string().min(1, 'Current password is required'),
  newPassword: v
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password cannot exceed 128 characters')
    .regex(
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
      'Password must contain uppercase, lowercase, and a number',
    ),
});

export type ChangePasswordInput = InferOutput<typeof changePasswordSchema>;

// ---------------------------------------------------------------------------
// List Users Query
// ---------------------------------------------------------------------------

export const listUsersQuerySchema = v.object({
  page: v.coerce.number().int().min(1).default(1),
  limit: v.coerce.number().int().min(1).max(100).default(20),
  role: v.enum(['admin', 'user', 'moderator']).optional(),
});

export type ListUsersQuery = InferOutput<typeof listUsersQuerySchema>;
