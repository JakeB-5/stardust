/**
 * Tests for transforms, refinements, defaults, catch, preprocess, brand
 */

import { describe, it, expect } from 'vitest';
import { s } from '../utils.js';
import { ValidationError } from '../schema.js';
import type { Infer } from '../infer.js';

// ---------------------------------------------------------------------------
// transform()
// ---------------------------------------------------------------------------

describe('transform()', () => {
  it('transforms the output value', () => {
    const schema = s.string().transform((val) => val.length);
    expect(schema.parse('hello')).toBe(5);
    expect(schema.parse('')).toBe(0);
  });

  it('transforms number to string', () => {
    const schema = s.number().transform((n) => `${n}`);
    expect(schema.parse(42)).toBe('42');
  });

  it('transforms object', () => {
    const schema = s
      .object({ firstName: s.string(), lastName: s.string() })
      .transform((obj) => `${obj.firstName} ${obj.lastName}`);
    expect(schema.parse({ firstName: 'John', lastName: 'Doe' })).toBe('John Doe');
  });

  it('does not run transform when parsing fails', () => {
    let called = false;
    const schema = s.string().transform((val) => {
      called = true;
      return val.toUpperCase();
    });
    const result = schema.safeParse(42);
    expect(result.success).toBe(false);
    expect(called).toBe(false);
  });

  it('can chain multiple transforms', () => {
    const schema = s
      .string()
      .transform((s) => s.trim())
      .transform((s) => s.toUpperCase())
      .transform((s) => s.split(''));
    expect(schema.parse('  hi  ')).toEqual(['H', 'I']);
  });

  it('catches exceptions thrown in transform', () => {
    const schema = s.string().transform((val) => {
      if (val === 'bad') throw new Error('Bad value');
      return val;
    });
    const result = schema.safeParse('bad');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toContain('Bad value');
    }
  });
});

// ---------------------------------------------------------------------------
// refine()
// ---------------------------------------------------------------------------

describe('refine()', () => {
  it('passes when predicate returns true', () => {
    const schema = s.number().refine((n) => n % 2 === 0, 'Must be even');
    expect(schema.parse(4)).toBe(4);
    expect(schema.parse(0)).toBe(0);
  });

  it('fails when predicate returns false', () => {
    const schema = s.number().refine((n) => n % 2 === 0, 'Must be even');
    expect(() => schema.parse(3)).toThrow(ValidationError);
  });

  it('uses a function message', () => {
    const schema = s.number().refine(
      (n) => n > 0,
      (n) => `${n} is not positive`
    );
    const result = schema.safeParse(-5);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe('-5 is not positive');
    }
  });

  it('chains multiple refinements', () => {
    const schema = s
      .number()
      .refine((n) => n > 0, 'Must be positive')
      .refine((n) => n < 100, 'Must be less than 100');
    expect(schema.parse(50)).toBe(50);
    expect(() => schema.parse(-1)).toThrow(ValidationError);
    expect(() => schema.parse(100)).toThrow(ValidationError);
  });

  it('does not run refinement when base schema fails', () => {
    let called = false;
    const schema = s.string().refine(() => {
      called = true;
      return true;
    });
    schema.safeParse(42);
    expect(called).toBe(false);
  });

  it('works on object schemas', () => {
    const schema = s
      .object({ password: s.string(), confirm: s.string() })
      .refine((obj) => obj.password === obj.confirm, 'Passwords must match');
    expect(
      schema.parse({ password: 'secret', confirm: 'secret' })
    ).toEqual({ password: 'secret', confirm: 'secret' });
    expect(() =>
      schema.parse({ password: 'secret', confirm: 'other' })
    ).toThrow(ValidationError);
  });
});

// ---------------------------------------------------------------------------
// superRefine()
// ---------------------------------------------------------------------------

describe('superRefine()', () => {
  it('can add issues with full path control', () => {
    const schema = s
      .object({ start: s.number(), end: s.number() })
      .superRefine((obj, ctx) => {
        if (obj.start >= obj.end) {
          ctx.addIssue({
            code: 'custom',
            message: 'start must be less than end',
            path: [...ctx.path, 'start'],
          });
        }
      });

    expect(schema.parse({ start: 1, end: 5 })).toEqual({ start: 1, end: 5 });
    const result = schema.safeParse({ start: 10, end: 5 });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe('start must be less than end');
    }
  });

  it('can add multiple issues in one superRefine', () => {
    const schema = s.object({ a: s.number(), b: s.number() }).superRefine((obj, ctx) => {
      if (obj.a < 0) ctx.addIssue({ code: 'custom', message: 'a must be non-negative' });
      if (obj.b < 0) ctx.addIssue({ code: 'custom', message: 'b must be non-negative' });
    });

    const result = schema.safeParse({ a: -1, b: -2 });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.length).toBe(2);
    }
  });
});

// ---------------------------------------------------------------------------
// default()
// ---------------------------------------------------------------------------

describe('default()', () => {
  it('returns default when input is undefined', () => {
    const schema = s.string().default('fallback');
    expect(schema.parse(undefined)).toBe('fallback');
  });

  it('returns parsed value when input is defined', () => {
    const schema = s.string().default('fallback');
    expect(schema.parse('hello')).toBe('hello');
  });

  it('supports factory function for default', () => {
    const schema = s.array(s.string()).default(() => []);
    const a = schema.parse(undefined);
    const b = schema.parse(undefined);
    expect(a).toEqual([]);
    expect(b).toEqual([]);
    // Each call to factory produces a new instance
    expect(a).not.toBe(b);
  });

  it('still validates when input is provided', () => {
    const schema = s.number().min(0).default(0);
    expect(() => schema.parse(-1)).toThrow(ValidationError);
  });

  it('works with object schema', () => {
    const schema = s.object({ name: s.string().default('anonymous') });
    expect(schema.parse({})).toEqual({ name: 'anonymous' });
    expect(schema.parse({ name: 'Alice' })).toEqual({ name: 'Alice' });
  });
});

// ---------------------------------------------------------------------------
// catch()
// ---------------------------------------------------------------------------

describe('catch()', () => {
  it('returns fallback value on parse failure', () => {
    const schema = s.number().catch(0);
    expect(schema.parse('not-a-number')).toBe(0);
    expect(schema.parse(42)).toBe(42);
  });

  it('supports factory function for fallback', () => {
    const schema = s.string().catch((err) => `Error: ${err.firstMessage}`);
    const result = schema.parse(42);
    expect(typeof result).toBe('string');
    expect(result).toContain('Error:');
  });

  it('does not propagate errors from inner schema', () => {
    const schema = s.string().min(5).catch('default');
    const result = schema.safeParse('ab');
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toBe('default');
  });
});

// ---------------------------------------------------------------------------
// preprocess()
// ---------------------------------------------------------------------------

describe('preprocess()', () => {
  it('transforms input before validation', () => {
    const schema = s.preprocess(
      (val: unknown) => (typeof val === 'string' ? parseInt(val, 10) : val),
      s.number()
    );
    expect(schema.parse('42')).toBe(42);
    expect(schema.parse(10)).toBe(10);
  });

  it('reports error if preprocess throws', () => {
    const schema = s.preprocess((val: unknown) => {
      if (typeof val !== 'string') throw new Error('Expected string input');
      return parseInt(val, 10);
    }, s.number());
    const result = schema.safeParse(42);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toContain('Expected string input');
    }
  });

  it('runs validation after preprocessing', () => {
    const schema = s.preprocess(
      (val: unknown) => String(val),
      s.string().min(5)
    );
    const result = schema.safeParse('ab');
    expect(result.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// brand()
// ---------------------------------------------------------------------------

describe('brand()', () => {
  it('returns same value at runtime (branding is type-only)', () => {
    const UserId = s.string().brand<'UserId'>('UserId');
    const id = UserId.parse('user-123');
    expect(id).toBe('user-123');
  });

  it('still validates the underlying type', () => {
    const PositiveInt = s.number().int().positive().brand<'PositiveInt'>();
    expect(PositiveInt.parse(5)).toBe(5);
    expect(() => PositiveInt.parse(-1)).toThrow(ValidationError);
    expect(() => PositiveInt.parse(3.14)).toThrow(ValidationError);
  });
});

// ---------------------------------------------------------------------------
// pipe()
// ---------------------------------------------------------------------------

describe('pipe()', () => {
  it('pipes output of one schema into another', () => {
    const schema = s.string().pipe(s.string().min(3));
    expect(schema.parse('hello')).toBe('hello');
    expect(() => schema.parse('ab')).toThrow(ValidationError);
  });

  it('pipes through a transform', () => {
    const schema = s
      .string()
      .transform((val) => parseInt(val, 10))
      .pipe(s.number().positive());
    expect(schema.parse('42')).toBe(42);
    expect(() => schema.parse('-1')).toThrow(ValidationError);
  });
});
