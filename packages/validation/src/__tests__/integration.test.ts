/**
 * Integration tests — complex real-world validation scenarios
 */

import { describe, it, expect } from 'vitest';
import { s } from '../utils.js';
import { ValidationError } from '../schema.js';
import type { Infer } from '../infer.js';

// ---------------------------------------------------------------------------
// User registration form
// ---------------------------------------------------------------------------

describe('User registration form', () => {
  const registrationSchema = s.object({
    username: s.string().min(3).max(20).pattern(/^[a-zA-Z0-9_]+$/),
    email: s.string().email(),
    password: s.string().min(8),
    confirmPassword: s.string(),
    age: s.number().int().min(18).max(120),
    newsletter: s.boolean().default(false),
    role: s.enum(['user', 'admin', 'moderator'] as const).default('user'),
  }).refine(
    (obj) => obj.password === obj.confirmPassword,
    'Passwords do not match'
  );

  type Registration = Infer<typeof registrationSchema>;

  it('accepts valid registration', () => {
    const data = {
      username: 'alice_123',
      email: 'alice@example.com',
      password: 'secure123',
      confirmPassword: 'secure123',
      age: 25,
    };
    const result = registrationSchema.parse(data) as Registration;
    expect(result.username).toBe('alice_123');
    expect(result.newsletter).toBe(false);
    expect(result.role).toBe('user');
  });

  it('rejects mismatched passwords', () => {
    const data = {
      username: 'alice',
      email: 'alice@example.com',
      password: 'secure123',
      confirmPassword: 'different',
      age: 25,
    };
    expect(() => registrationSchema.parse(data)).toThrow(ValidationError);
  });

  it('rejects underage user', () => {
    const data = {
      username: 'alice',
      email: 'alice@example.com',
      password: 'secure123',
      confirmPassword: 'secure123',
      age: 16,
    };
    expect(() => registrationSchema.parse(data)).toThrow(ValidationError);
  });

  it('rejects invalid username characters', () => {
    const data = {
      username: 'alice!@#',
      email: 'alice@example.com',
      password: 'secure123',
      confirmPassword: 'secure123',
      age: 25,
    };
    expect(() => registrationSchema.parse(data)).toThrow(ValidationError);
  });
});

// ---------------------------------------------------------------------------
// API response envelope
// ---------------------------------------------------------------------------

describe('API response envelope', () => {
  const paginationSchema = s.object({
    page: s.number().int().positive(),
    pageSize: s.number().int().positive().max(100),
    total: s.number().int().nonnegative(),
  });

  const userSchema = s.object({
    id: s.string().uuid(),
    name: s.string().nonempty(),
    email: s.string().email(),
    createdAt: s.string(),
  });

  const apiResponseSchema = s.object({
    success: s.literal(true),
    data: s.array(userSchema),
    pagination: paginationSchema,
    meta: s.record(s.string()).default({}),
  });

  it('parses a valid API response', () => {
    const response = {
      success: true,
      data: [
        {
          id: '550e8400-e29b-41d4-a716-446655440000',
          name: 'Alice',
          email: 'alice@example.com',
          createdAt: '2024-01-01T00:00:00Z',
        },
      ],
      pagination: { page: 1, pageSize: 10, total: 1 },
    };
    const result = apiResponseSchema.parse(response);
    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(1);
    expect(result.pagination.page).toBe(1);
    expect(result.meta).toEqual({});
  });

  it('rejects response with success: false', () => {
    const response = {
      success: false,
      data: [],
      pagination: { page: 1, pageSize: 10, total: 0 },
    };
    expect(() => apiResponseSchema.parse(response)).toThrow(ValidationError);
  });

  it('validates nested user fields', () => {
    const response = {
      success: true,
      data: [{ id: 'not-a-uuid', name: '', email: 'bademail', createdAt: '2024-01-01' }],
      pagination: { page: 1, pageSize: 10, total: 1 },
    };
    const result = apiResponseSchema.safeParse(response);
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join('.'));
      expect(paths.some((p) => p.includes('id'))).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// Recursive comment thread
// ---------------------------------------------------------------------------

describe('Recursive comment thread', () => {
  type Comment = {
    id: number;
    text: string;
    author: string;
    replies: Comment[];
  };

  const commentSchema: import('../special.js').LazySchema<Comment> = s.lazy(() =>
    s.object({
      id: s.number().int().positive(),
      text: s.string().nonempty(),
      author: s.string().nonempty(),
      replies: s.array(commentSchema),
    })
  );

  it('parses a flat comment', () => {
    const comment = { id: 1, text: 'Hello', author: 'Alice', replies: [] };
    expect(commentSchema.parse(comment)).toEqual(comment);
  });

  it('parses deeply nested replies', () => {
    const thread = {
      id: 1,
      text: 'Top level',
      author: 'Alice',
      replies: [
        {
          id: 2,
          text: 'Reply',
          author: 'Bob',
          replies: [
            { id: 3, text: 'Deep reply', author: 'Carol', replies: [] },
          ],
        },
      ],
    };
    const result = commentSchema.parse(thread) as Comment;
    expect(result.replies[0]?.replies[0]?.text).toBe('Deep reply');
  });

  it('rejects invalid nested data', () => {
    const bad = {
      id: 1,
      text: 'Top',
      author: 'Alice',
      replies: [{ id: 'not-a-number', text: 'Reply', author: 'Bob', replies: [] }],
    };
    expect(() => commentSchema.parse(bad)).toThrow(ValidationError);
  });
});

// ---------------------------------------------------------------------------
// Product catalog with discriminated union
// ---------------------------------------------------------------------------

describe('Product catalog with discriminated union', () => {
  const physicalProduct = s.object({
    type: s.literal('physical'),
    name: s.string(),
    weight: s.number().positive(),
    dimensions: s.object({
      width: s.number().positive(),
      height: s.number().positive(),
      depth: s.number().positive(),
    }),
  });

  const digitalProduct = s.object({
    type: s.literal('digital'),
    name: s.string(),
    downloadUrl: s.string().url(),
    fileSizeMb: s.number().positive(),
  });

  const serviceProduct = s.object({
    type: s.literal('service'),
    name: s.string(),
    durationHours: s.number().positive(),
  });

  const productSchema = s.discriminatedUnion('type', [
    physicalProduct,
    digitalProduct,
    serviceProduct,
  ]);

  it('parses physical product', () => {
    const p = {
      type: 'physical',
      name: 'Widget',
      weight: 1.5,
      dimensions: { width: 10, height: 5, depth: 3 },
    };
    const result = productSchema.parse(p);
    expect(result.type).toBe('physical');
  });

  it('parses digital product', () => {
    const p = {
      type: 'digital',
      name: 'E-Book',
      downloadUrl: 'https://example.com/book.pdf',
      fileSizeMb: 2.5,
    };
    const result = productSchema.parse(p);
    expect(result.type).toBe('digital');
  });

  it('parses service product', () => {
    const p = { type: 'service', name: 'Consulting', durationHours: 2 };
    const result = productSchema.parse(p);
    expect(result.type).toBe('service');
  });

  it('rejects unknown product type', () => {
    expect(() => productSchema.parse({ type: 'unknown', name: 'X' })).toThrow(ValidationError);
  });

  it('validates type-specific fields', () => {
    const result = productSchema.safeParse({
      type: 'physical',
      name: 'Widget',
      weight: -1,
      dimensions: { width: 10, height: 5, depth: 3 },
    });
    expect(result.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Config file parsing with coercion and defaults
// ---------------------------------------------------------------------------

describe('Config file parsing', () => {
  const configSchema = s.object({
    host: s.string().default('localhost'),
    port: s.coerce.number().int().between(1, 65535).default(3000),
    debug: s.coerce.boolean().default(false),
    maxConnections: s.coerce.number().int().positive().default(100),
    allowedOrigins: s.array(s.string()).default(() => ['*']),
    logLevel: s.enum(['error', 'warn', 'info', 'debug'] as const).default('info'),
  });

  it('parses config with all defaults', () => {
    const result = configSchema.parse({});
    expect(result.host).toBe('localhost');
    expect(result.port).toBe(3000);
    expect(result.debug).toBe(false);
    expect(result.logLevel).toBe('info');
  });

  it('coerces string port to number', () => {
    const result = configSchema.parse({ port: '8080' });
    expect(result.port).toBe(8080);
    expect(typeof result.port).toBe('number');
  });

  it('coerces string boolean', () => {
    const result = configSchema.parse({ debug: 'true' });
    expect(result.debug).toBe(true);
  });

  it('validates port range', () => {
    expect(() => configSchema.parse({ port: 0 })).toThrow(ValidationError);
    expect(() => configSchema.parse({ port: 99999 })).toThrow(ValidationError);
  });
});

// ---------------------------------------------------------------------------
// Combining transform + refine + default
// ---------------------------------------------------------------------------

describe('Complex transform chain', () => {
  const tagsSchema = s
    .string()
    .transform((s) => s.split(',').map((t) => t.trim()).filter(Boolean))
    .pipe(s.array(s.string()).nonempty())
    .default([]);

  it('splits and trims a CSV string', () => {
    const result = tagsSchema.parse('typescript, javascript, node');
    expect(result).toEqual(['typescript', 'javascript', 'node']);
  });

  it('returns empty array for undefined', () => {
    const result = tagsSchema.parse(undefined);
    expect(result).toEqual([]);
  });

  it('rejects empty string (nonempty after split)', () => {
    const result = tagsSchema.safeParse('   ,  ,   ');
    expect(result.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// ValidationError helpers
// ---------------------------------------------------------------------------

describe('ValidationError helpers', () => {
  it('groupByPath groups issues by dot-path', () => {
    const schema = s.object({ name: s.string(), age: s.number() });
    const result = schema.safeParse({ name: 123, age: 'wrong' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const grouped = result.error.groupByPath();
      expect(Object.keys(grouped)).toContain('name');
      expect(Object.keys(grouped)).toContain('age');
    }
  });

  it('flatten returns first message per path', () => {
    const schema = s.object({ email: s.string().email() });
    const result = schema.safeParse({ email: 'bad' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const flat = result.error.flatten();
      expect(typeof flat['email']).toBe('string');
    }
  });

  it('firstMessage returns the first issue message', () => {
    const schema = s.number().min(0);
    const result = schema.safeParse(-5);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(typeof result.error.firstMessage).toBe('string');
      expect(result.error.firstMessage.length).toBeGreaterThan(0);
    }
  });
});

// ---------------------------------------------------------------------------
// Record with complex values
// ---------------------------------------------------------------------------

describe('Record with complex value schema', () => {
  const inventorySchema = s.record(
    s.string(),
    s.object({
      quantity: s.number().int().nonnegative(),
      price: s.number().positive(),
    })
  );

  it('parses a valid inventory', () => {
    const result = inventorySchema.parse({
      apple: { quantity: 100, price: 0.99 },
      banana: { quantity: 50, price: 0.49 },
    });
    expect(result['apple']?.quantity).toBe(100);
  });

  it('rejects invalid nested values', () => {
    const result = inventorySchema.safeParse({
      apple: { quantity: -1, price: 0.99 },
    });
    expect(result.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Union with nullable and optional
// ---------------------------------------------------------------------------

describe('Union with nullable and optional wrappers', () => {
  const idSchema = s.union([
    s.string().uuid(),
    s.number().int().positive(),
  ] as const);

  const nullableId = s.nullable(idSchema);
  const optionalId = s.optional(idSchema);

  it('accepts uuid string', () => {
    expect(nullableId.parse('550e8400-e29b-41d4-a716-446655440000')).toBe(
      '550e8400-e29b-41d4-a716-446655440000'
    );
  });

  it('accepts positive integer', () => {
    expect(nullableId.parse(42)).toBe(42);
  });

  it('accepts null for nullable', () => {
    expect(nullableId.parse(null)).toBeNull();
  });

  it('accepts undefined for optional', () => {
    expect(optionalId.parse(undefined)).toBeUndefined();
  });

  it('rejects null for non-nullable union', () => {
    expect(() => idSchema.parse(null)).toThrow(ValidationError);
  });
});
