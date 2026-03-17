/**
 * Tests for primitive schema types
 */

import { describe, it, expect } from 'vitest';
import { s } from '../utils.js';
import { ValidationError } from '../schema.js';

// ---------------------------------------------------------------------------
// StringSchema
// ---------------------------------------------------------------------------

describe('StringSchema', () => {
  it('parses a valid string', () => {
    expect(s.string().parse('hello')).toBe('hello');
  });

  it('rejects non-string values', () => {
    expect(() => s.string().parse(42)).toThrow(ValidationError);
    expect(() => s.string().parse(null)).toThrow(ValidationError);
    expect(() => s.string().parse(undefined)).toThrow(ValidationError);
    expect(() => s.string().parse(true)).toThrow(ValidationError);
    expect(() => s.string().parse({})).toThrow(ValidationError);
  });

  it('safeParse returns success for valid string', () => {
    const result = s.string().safeParse('test');
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toBe('test');
  });

  it('safeParse returns failure for invalid input', () => {
    const result = s.string().safeParse(123);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toBeInstanceOf(ValidationError);
  });

  it('validates min length', () => {
    const schema = s.string().min(3);
    expect(schema.parse('abc')).toBe('abc');
    expect(schema.parse('abcd')).toBe('abcd');
    expect(() => schema.parse('ab')).toThrow(ValidationError);
  });

  it('validates max length', () => {
    const schema = s.string().max(5);
    expect(schema.parse('hello')).toBe('hello');
    expect(() => schema.parse('toolong')).toThrow(ValidationError);
  });

  it('validates exact length', () => {
    const schema = s.string().length(4);
    expect(schema.parse('test')).toBe('test');
    expect(() => schema.parse('te')).toThrow(ValidationError);
    expect(() => schema.parse('testing')).toThrow(ValidationError);
  });

  it('validates pattern (regex)', () => {
    const schema = s.string().pattern(/^\d+$/);
    expect(schema.parse('12345')).toBe('12345');
    expect(() => schema.parse('abc')).toThrow(ValidationError);
  });

  it('validates email', () => {
    const schema = s.string().email();
    expect(schema.parse('user@example.com')).toBe('user@example.com');
    expect(() => schema.parse('notanemail')).toThrow(ValidationError);
    expect(() => schema.parse('missing@tld')).toThrow(ValidationError);
  });

  it('validates url', () => {
    const schema = s.string().url();
    expect(schema.parse('https://example.com')).toBe('https://example.com');
    expect(schema.parse('http://foo.bar/baz')).toBe('http://foo.bar/baz');
    expect(() => schema.parse('not-a-url')).toThrow(ValidationError);
  });

  it('validates uuid', () => {
    const schema = s.string().uuid();
    expect(schema.parse('550e8400-e29b-41d4-a716-446655440000')).toBe(
      '550e8400-e29b-41d4-a716-446655440000'
    );
    expect(() => schema.parse('not-a-uuid')).toThrow(ValidationError);
  });

  it('trims string', () => {
    const schema = s.string().trim();
    expect(schema.parse('  hello  ')).toBe('hello');
  });

  it('converts to lowercase', () => {
    const schema = s.string().toLowerCase();
    expect(schema.parse('HELLO')).toBe('hello');
  });

  it('converts to uppercase', () => {
    const schema = s.string().toUpperCase();
    expect(schema.parse('hello')).toBe('HELLO');
  });

  it('validates startsWith', () => {
    const schema = s.string().startsWith('hello');
    expect(schema.parse('hello world')).toBe('hello world');
    expect(() => schema.parse('world')).toThrow(ValidationError);
  });

  it('validates endsWith', () => {
    const schema = s.string().endsWith('world');
    expect(schema.parse('hello world')).toBe('hello world');
    expect(() => schema.parse('hello')).toThrow(ValidationError);
  });

  it('validates includes', () => {
    const schema = s.string().includes('foo');
    expect(schema.parse('foobar')).toBe('foobar');
    expect(() => schema.parse('bar')).toThrow(ValidationError);
  });

  it('validates nonempty', () => {
    const schema = s.string().nonempty();
    expect(schema.parse('a')).toBe('a');
    expect(() => schema.parse('')).toThrow(ValidationError);
  });

  it('chains multiple validators', () => {
    const schema = s.string().min(2).max(10).trim().toLowerCase();
    expect(schema.parse('  HELLO  ')).toBe('hello');
    expect(() => s.string().min(3).max(5).parse('toolongstring')).toThrow(ValidationError);
  });

  it('coerces non-string to string', () => {
    const schema = s.coerce.string();
    expect(schema.parse(42)).toBe('42');
    expect(schema.parse(true)).toBe('true');
    expect(schema.parse(null)).toBe('');
  });

  it('supports custom error messages', () => {
    const schema = s.string().min(5, 'Too short!');
    const result = schema.safeParse('ab');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe('Too short!');
    }
  });

  it('validate() returns boolean', () => {
    expect(s.string().validate('hello')).toBe(true);
    expect(s.string().validate(123)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// NumberSchema
// ---------------------------------------------------------------------------

describe('NumberSchema', () => {
  it('parses a valid number', () => {
    expect(s.number().parse(42)).toBe(42);
    expect(s.number().parse(3.14)).toBe(3.14);
    expect(s.number().parse(-1)).toBe(-1);
  });

  it('rejects non-number values', () => {
    expect(() => s.number().parse('42')).toThrow(ValidationError);
    expect(() => s.number().parse(null)).toThrow(ValidationError);
    expect(() => s.number().parse(true)).toThrow(ValidationError);
  });

  it('rejects NaN', () => {
    expect(() => s.number().parse(NaN)).toThrow(ValidationError);
  });

  it('validates min', () => {
    const schema = s.number().min(0);
    expect(schema.parse(0)).toBe(0);
    expect(schema.parse(1)).toBe(1);
    expect(() => schema.parse(-1)).toThrow(ValidationError);
  });

  it('validates max', () => {
    const schema = s.number().max(100);
    expect(schema.parse(100)).toBe(100);
    expect(() => schema.parse(101)).toThrow(ValidationError);
  });

  it('validates int', () => {
    const schema = s.number().int();
    expect(schema.parse(5)).toBe(5);
    expect(() => schema.parse(5.5)).toThrow(ValidationError);
  });

  it('validates positive', () => {
    const schema = s.number().positive();
    expect(schema.parse(1)).toBe(1);
    expect(() => schema.parse(0)).toThrow(ValidationError);
    expect(() => schema.parse(-1)).toThrow(ValidationError);
  });

  it('validates negative', () => {
    const schema = s.number().negative();
    expect(schema.parse(-1)).toBe(-1);
    expect(() => schema.parse(0)).toThrow(ValidationError);
    expect(() => schema.parse(1)).toThrow(ValidationError);
  });

  it('validates nonnegative', () => {
    const schema = s.number().nonnegative();
    expect(schema.parse(0)).toBe(0);
    expect(schema.parse(5)).toBe(5);
    expect(() => schema.parse(-1)).toThrow(ValidationError);
  });

  it('validates nonpositive', () => {
    const schema = s.number().nonpositive();
    expect(schema.parse(0)).toBe(0);
    expect(schema.parse(-5)).toBe(-5);
    expect(() => schema.parse(1)).toThrow(ValidationError);
  });

  it('validates finite', () => {
    const schema = s.number().finite();
    expect(schema.parse(42)).toBe(42);
    expect(() => schema.parse(Infinity)).toThrow(ValidationError);
    expect(() => schema.parse(-Infinity)).toThrow(ValidationError);
  });

  it('validates multipleOf', () => {
    const schema = s.number().multipleOf(5);
    expect(schema.parse(10)).toBe(10);
    expect(schema.parse(0)).toBe(0);
    expect(() => schema.parse(7)).toThrow(ValidationError);
  });

  it('validates between', () => {
    const schema = s.number().between(1, 10);
    expect(schema.parse(5)).toBe(5);
    expect(schema.parse(1)).toBe(1);
    expect(schema.parse(10)).toBe(10);
    expect(() => schema.parse(0)).toThrow(ValidationError);
    expect(() => schema.parse(11)).toThrow(ValidationError);
  });

  it('coerces string to number', () => {
    const schema = s.coerce.number();
    expect(schema.parse('42')).toBe(42);
    expect(schema.parse('3.14')).toBe(3.14);
  });

  it('supports gt/gte/lt/lte', () => {
    expect(s.number().gt(5).parse(6)).toBe(6);
    expect(() => s.number().gt(5).parse(5)).toThrow(ValidationError);
    expect(s.number().gte(5).parse(5)).toBe(5);
    expect(s.number().lt(5).parse(4)).toBe(4);
    expect(() => s.number().lt(5).parse(5)).toThrow(ValidationError);
    expect(s.number().lte(5).parse(5)).toBe(5);
  });
});

// ---------------------------------------------------------------------------
// BooleanSchema
// ---------------------------------------------------------------------------

describe('BooleanSchema', () => {
  it('parses true and false', () => {
    expect(s.boolean().parse(true)).toBe(true);
    expect(s.boolean().parse(false)).toBe(false);
  });

  it('rejects non-boolean values', () => {
    expect(() => s.boolean().parse(0)).toThrow(ValidationError);
    expect(() => s.boolean().parse('true')).toThrow(ValidationError);
    expect(() => s.boolean().parse(null)).toThrow(ValidationError);
  });

  it('coerces truthy/falsy values', () => {
    const schema = s.coerce.boolean();
    expect(schema.parse('true')).toBe(true);
    expect(schema.parse('false')).toBe(false);
    expect(schema.parse('1')).toBe(true);
    expect(schema.parse('0')).toBe(false);
    expect(schema.parse(1)).toBe(true);
    expect(schema.parse(0)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// DateSchema
// ---------------------------------------------------------------------------

describe('DateSchema', () => {
  it('parses a valid Date', () => {
    const d = new Date('2024-01-01');
    expect(s.date().parse(d)).toEqual(d);
  });

  it('rejects non-Date values', () => {
    expect(() => s.date().parse('2024-01-01')).toThrow(ValidationError);
    expect(() => s.date().parse(1234567890)).toThrow(ValidationError);
  });

  it('rejects invalid Dates', () => {
    expect(() => s.date().parse(new Date('invalid'))).toThrow(ValidationError);
  });

  it('validates min date', () => {
    const schema = s.date().min(new Date('2024-01-01'));
    expect(schema.parse(new Date('2024-06-01'))).toBeInstanceOf(Date);
    expect(() => schema.parse(new Date('2023-12-31'))).toThrow(ValidationError);
  });

  it('validates max date', () => {
    const schema = s.date().max(new Date('2024-12-31'));
    expect(schema.parse(new Date('2024-01-01'))).toBeInstanceOf(Date);
    expect(() => schema.parse(new Date('2025-01-01'))).toThrow(ValidationError);
  });

  it('validates past', () => {
    const schema = s.date().past();
    expect(schema.parse(new Date('2000-01-01'))).toBeInstanceOf(Date);
    expect(() => schema.parse(new Date('2099-01-01'))).toThrow(ValidationError);
  });

  it('validates future', () => {
    const schema = s.date().future();
    expect(schema.parse(new Date('2099-01-01'))).toBeInstanceOf(Date);
    expect(() => schema.parse(new Date('2000-01-01'))).toThrow(ValidationError);
  });

  it('coerces string to Date', () => {
    const schema = s.coerce.date();
    const result = schema.parse('2024-01-01');
    expect(result).toBeInstanceOf(Date);
    expect(isNaN(result.getTime())).toBe(false);
  });

  it('coerces number (timestamp) to Date', () => {
    const schema = s.coerce.date();
    const ts = Date.now();
    const result = schema.parse(ts);
    expect(result).toBeInstanceOf(Date);
  });
});

// ---------------------------------------------------------------------------
// BigIntSchema
// ---------------------------------------------------------------------------

describe('BigIntSchema', () => {
  it('parses a valid bigint', () => {
    expect(s.bigint().parse(42n)).toBe(42n);
  });

  it('rejects non-bigint values', () => {
    expect(() => s.bigint().parse(42)).toThrow(ValidationError);
    expect(() => s.bigint().parse('42')).toThrow(ValidationError);
  });

  it('validates min', () => {
    const schema = s.bigint().min(0n);
    expect(schema.parse(0n)).toBe(0n);
    expect(() => schema.parse(-1n)).toThrow(ValidationError);
  });

  it('validates max', () => {
    const schema = s.bigint().max(100n);
    expect(schema.parse(100n)).toBe(100n);
    expect(() => schema.parse(101n)).toThrow(ValidationError);
  });

  it('coerces number to bigint', () => {
    const schema = s.coerce.bigint();
    expect(schema.parse(42)).toBe(42n);
  });
});

// ---------------------------------------------------------------------------
// LiteralSchema
// ---------------------------------------------------------------------------

describe('LiteralSchema', () => {
  it('accepts the exact literal value', () => {
    expect(s.literal('hello').parse('hello')).toBe('hello');
    expect(s.literal(42).parse(42)).toBe(42);
    expect(s.literal(true).parse(true)).toBe(true);
    expect(s.literal(null).parse(null)).toBe(null);
  });

  it('rejects any other value', () => {
    expect(() => s.literal('hello').parse('world')).toThrow(ValidationError);
    expect(() => s.literal(42).parse(43)).toThrow(ValidationError);
  });
});

// ---------------------------------------------------------------------------
// EnumSchema
// ---------------------------------------------------------------------------

describe('EnumSchema', () => {
  const ColorEnum = s.enum(['red', 'green', 'blue'] as const);

  it('accepts valid enum values', () => {
    expect(ColorEnum.parse('red')).toBe('red');
    expect(ColorEnum.parse('green')).toBe('green');
    expect(ColorEnum.parse('blue')).toBe('blue');
  });

  it('rejects invalid enum values', () => {
    expect(() => ColorEnum.parse('yellow')).toThrow(ValidationError);
    expect(() => ColorEnum.parse('')).toThrow(ValidationError);
  });

  it('exposes enum object', () => {
    expect(ColorEnum.enum.red).toBe('red');
    expect(ColorEnum.enum.green).toBe('green');
    expect(ColorEnum.enum.blue).toBe('blue');
  });

  it('exposes values array', () => {
    expect(ColorEnum.values).toEqual(['red', 'green', 'blue']);
  });

  it('supports exclude', () => {
    const subset = ColorEnum.exclude(['red'] as const);
    expect(subset.parse('green')).toBe('green');
    expect(() => subset.parse('red')).toThrow(ValidationError);
  });

  it('supports extract', () => {
    const subset = ColorEnum.extract(['red', 'blue'] as const);
    expect(subset.parse('red')).toBe('red');
    expect(() => subset.parse('green')).toThrow(ValidationError);
  });
});

// ---------------------------------------------------------------------------
// NullableSchema
// ---------------------------------------------------------------------------

describe('NullableSchema', () => {
  const schema = s.nullable(s.string());

  it('accepts null', () => {
    expect(schema.parse(null)).toBeNull();
  });

  it('accepts valid inner type', () => {
    expect(schema.parse('hello')).toBe('hello');
  });

  it('rejects undefined', () => {
    expect(() => schema.parse(undefined)).toThrow(ValidationError);
  });

  it('unwraps to inner schema', () => {
    const inner = schema.unwrap();
    expect(inner.parse('test')).toBe('test');
  });
});

// ---------------------------------------------------------------------------
// OptionalSchema
// ---------------------------------------------------------------------------

describe('OptionalSchema', () => {
  const schema = s.optional(s.string());

  it('accepts undefined', () => {
    expect(schema.parse(undefined)).toBeUndefined();
  });

  it('accepts valid inner type', () => {
    expect(schema.parse('hello')).toBe('hello');
  });

  it('rejects null', () => {
    expect(() => schema.parse(null)).toThrow(ValidationError);
  });

  it('unwraps to inner schema', () => {
    const inner = schema.unwrap();
    expect(inner.parse('test')).toBe('test');
  });
});
