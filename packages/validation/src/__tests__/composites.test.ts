/**
 * Tests for composite schema types
 */

import { describe, it, expect } from 'vitest';
import { s } from '../utils.js';
import { ValidationError } from '../schema.js';

// ---------------------------------------------------------------------------
// ObjectSchema
// ---------------------------------------------------------------------------

describe('ObjectSchema', () => {
  const userSchema = s.object({
    name: s.string(),
    age: s.number(),
  });

  it('parses a valid object', () => {
    const result = userSchema.parse({ name: 'Alice', age: 30 });
    expect(result).toEqual({ name: 'Alice', age: 30 });
  });

  it('rejects non-object values', () => {
    expect(() => userSchema.parse('string')).toThrow(ValidationError);
    expect(() => userSchema.parse(42)).toThrow(ValidationError);
    expect(() => userSchema.parse(null)).toThrow(ValidationError);
    expect(() => userSchema.parse([])).toThrow(ValidationError);
  });

  it('strips unknown keys by default', () => {
    const result = userSchema.parse({ name: 'Alice', age: 30, extra: 'ignored' });
    expect(result).toEqual({ name: 'Alice', age: 30 });
    expect('extra' in result).toBe(false);
  });

  it('strict mode rejects unknown keys', () => {
    const strict = userSchema.strict();
    expect(() => strict.parse({ name: 'Alice', age: 30, extra: 'x' })).toThrow(ValidationError);
  });

  it('passthrough mode allows unknown keys', () => {
    const passthrough = userSchema.passthrough();
    const result = passthrough.parse({ name: 'Alice', age: 30, extra: 'kept' }) as Record<string, unknown>;
    expect(result['extra']).toBe('kept');
  });

  it('reports nested validation errors with path', () => {
    const result = userSchema.safeParse({ name: 123, age: 'wrong' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('name');
      expect(paths).toContain('age');
    }
  });

  it('partial makes all fields optional', () => {
    const partialSchema = userSchema.partial();
    expect(partialSchema.parse({})).toEqual({ name: undefined, age: undefined });
    expect(partialSchema.parse({ name: 'Bob' })).toEqual({ name: 'Bob', age: undefined });
  });

  it('pick selects specific keys', () => {
    const picked = userSchema.pick(['name']);
    const result = picked.parse({ name: 'Alice' });
    expect(result).toEqual({ name: 'Alice' });
    expect('age' in result).toBe(false);
  });

  it('omit removes specific keys', () => {
    const omitted = userSchema.omit(['age']);
    const result = omitted.parse({ name: 'Alice' });
    expect(result).toEqual({ name: 'Alice' });
    expect('age' in result).toBe(false);
  });

  it('extend adds new fields', () => {
    const extended = userSchema.extend({ email: s.string().email() });
    const result = extended.parse({ name: 'Alice', age: 30, email: 'alice@example.com' });
    expect(result.email).toBe('alice@example.com');
  });

  it('merge combines two schemas', () => {
    const addressSchema = s.object({ city: s.string() });
    const merged = userSchema.merge(addressSchema);
    const result = merged.parse({ name: 'Alice', age: 30, city: 'NYC' });
    expect(result).toEqual({ name: 'Alice', age: 30, city: 'NYC' });
  });

  it('keyof returns field names', () => {
    const keys = userSchema.keyof();
    expect(keys).toContain('name');
    expect(keys).toContain('age');
  });

  it('handles nested objects', () => {
    const schema = s.object({
      user: s.object({
        name: s.string(),
        address: s.object({ city: s.string() }),
      }),
    });
    const result = schema.parse({
      user: { name: 'Alice', address: { city: 'NYC' } },
    });
    expect(result.user.name).toBe('Alice');
    expect(result.user.address.city).toBe('NYC');
  });

  it('reports deeply nested errors with full path', () => {
    const schema = s.object({
      user: s.object({ name: s.string() }),
    });
    const result = schema.safeParse({ user: { name: 123 } });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(['user', 'name']);
    }
  });
});

// ---------------------------------------------------------------------------
// ArraySchema
// ---------------------------------------------------------------------------

describe('ArraySchema', () => {
  const schema = s.array(s.number());

  it('parses a valid array', () => {
    expect(schema.parse([1, 2, 3])).toEqual([1, 2, 3]);
  });

  it('parses an empty array', () => {
    expect(schema.parse([])).toEqual([]);
  });

  it('rejects non-array values', () => {
    expect(() => schema.parse('not-array')).toThrow(ValidationError);
    expect(() => schema.parse({})).toThrow(ValidationError);
    expect(() => schema.parse(null)).toThrow(ValidationError);
  });

  it('validates each element', () => {
    const result = schema.safeParse([1, 'two', 3]);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toContain(1);
    }
  });

  it('validates min length', () => {
    expect(s.array(s.string()).min(2).parse(['a', 'b'])).toEqual(['a', 'b']);
    expect(() => s.array(s.string()).min(3).parse(['a'])).toThrow(ValidationError);
  });

  it('validates max length', () => {
    expect(s.array(s.string()).max(2).parse(['a'])).toEqual(['a']);
    expect(() => s.array(s.string()).max(2).parse(['a', 'b', 'c'])).toThrow(ValidationError);
  });

  it('validates exact length', () => {
    expect(s.array(s.string()).length(2).parse(['a', 'b'])).toEqual(['a', 'b']);
    expect(() => s.array(s.string()).length(2).parse(['a'])).toThrow(ValidationError);
  });

  it('validates nonempty', () => {
    expect(s.array(s.string()).nonempty().parse(['a'])).toEqual(['a']);
    expect(() => s.array(s.string()).nonempty().parse([])).toThrow(ValidationError);
  });

  it('validates unique elements', () => {
    expect(s.array(s.number()).unique().parse([1, 2, 3])).toEqual([1, 2, 3]);
    expect(() => s.array(s.number()).unique().parse([1, 2, 2])).toThrow(ValidationError);
  });

  it('exposes element schema', () => {
    const elemSchema = schema.element();
    expect(elemSchema.parse(42)).toBe(42);
  });
});

// ---------------------------------------------------------------------------
// TupleSchema
// ---------------------------------------------------------------------------

describe('TupleSchema', () => {
  const schema = s.tuple([s.string(), s.number(), s.boolean()] as const);

  it('parses a valid tuple', () => {
    expect(schema.parse(['hello', 42, true])).toEqual(['hello', 42, true]);
  });

  it('rejects wrong length (too short)', () => {
    expect(() => schema.parse(['hello', 42])).toThrow(ValidationError);
  });

  it('rejects wrong length (too long)', () => {
    expect(() => schema.parse(['hello', 42, true, 'extra'])).toThrow(ValidationError);
  });

  it('rejects wrong types', () => {
    const result = schema.safeParse([42, 'string', true]);
    expect(result.success).toBe(false);
  });

  it('reports errors with element index in path', () => {
    const result = schema.safeParse(['hello', 'notanumber', true]);
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path);
      expect(paths.some((p) => p.includes(1))).toBe(true);
    }
  });

  it('allows rest elements', () => {
    const withRest = s.tuple([s.string()] as const).rest(s.number());
    const result = withRest.parse(['hello', 1, 2, 3]);
    expect(result).toEqual(['hello', 1, 2, 3]);
  });

  it('rejects non-array', () => {
    expect(() => schema.parse('not-array')).toThrow(ValidationError);
  });
});

// ---------------------------------------------------------------------------
// UnionSchema
// ---------------------------------------------------------------------------

describe('UnionSchema', () => {
  const schema = s.union([s.string(), s.number()] as const);

  it('accepts string', () => {
    expect(schema.parse('hello')).toBe('hello');
  });

  it('accepts number', () => {
    expect(schema.parse(42)).toBe(42);
  });

  it('rejects other types', () => {
    expect(() => schema.parse(true)).toThrow(ValidationError);
    expect(() => schema.parse(null)).toThrow(ValidationError);
    expect(() => schema.parse({})).toThrow(ValidationError);
  });

  it('works with object union', () => {
    const objUnion = s.union([
      s.object({ type: s.literal('a'), value: s.string() }),
      s.object({ type: s.literal('b'), count: s.number() }),
    ] as const);
    expect(objUnion.parse({ type: 'a', value: 'hello' })).toEqual({ type: 'a', value: 'hello' });
    expect(objUnion.parse({ type: 'b', count: 5 })).toEqual({ type: 'b', count: 5 });
  });

  it('safeParse returns failure with issue', () => {
    const result = schema.safeParse(true);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.code).toBe('invalid_union');
    }
  });
});

// ---------------------------------------------------------------------------
// DiscriminatedUnionSchema
// ---------------------------------------------------------------------------

describe('DiscriminatedUnionSchema', () => {
  const schema = s.discriminatedUnion('type', [
    s.object({ type: s.literal('circle'), radius: s.number() }),
    s.object({ type: s.literal('square'), side: s.number() }),
  ]);

  it('routes to correct variant', () => {
    expect(schema.parse({ type: 'circle', radius: 5 })).toEqual({ type: 'circle', radius: 5 });
    expect(schema.parse({ type: 'square', side: 3 })).toEqual({ type: 'square', side: 3 });
  });

  it('rejects unknown discriminator value', () => {
    expect(() => schema.parse({ type: 'triangle', base: 3 })).toThrow(ValidationError);
  });

  it('rejects missing discriminator', () => {
    expect(() => schema.parse({ radius: 5 })).toThrow(ValidationError);
  });

  it('rejects non-object', () => {
    expect(() => schema.parse('circle')).toThrow(ValidationError);
  });
});

// ---------------------------------------------------------------------------
// IntersectionSchema
// ---------------------------------------------------------------------------

describe('IntersectionSchema', () => {
  const nameSchema = s.object({ name: s.string() });
  const ageSchema = s.object({ age: s.number() });
  const schema = s.intersection(nameSchema, ageSchema);

  it('merges two object schemas', () => {
    const result = schema.parse({ name: 'Alice', age: 30 });
    expect(result).toEqual({ name: 'Alice', age: 30 });
  });

  it('requires all fields from both schemas', () => {
    expect(() => schema.parse({ name: 'Alice' })).toThrow(ValidationError);
    expect(() => schema.parse({ age: 30 })).toThrow(ValidationError);
  });
});

// ---------------------------------------------------------------------------
// RecordSchema
// ---------------------------------------------------------------------------

describe('RecordSchema', () => {
  const schema = s.record(s.string(), s.number());

  it('parses a valid record', () => {
    expect(schema.parse({ a: 1, b: 2 })).toEqual({ a: 1, b: 2 });
  });

  it('parses empty record', () => {
    expect(schema.parse({})).toEqual({});
  });

  it('rejects non-object', () => {
    expect(() => schema.parse('string')).toThrow(ValidationError);
    expect(() => schema.parse(null)).toThrow(ValidationError);
  });

  it('validates each value', () => {
    const result = schema.safeParse({ a: 1, b: 'wrong' });
    expect(result.success).toBe(false);
  });

  it('works with single-arg form (values only)', () => {
    const schema2 = s.record(s.boolean());
    expect(schema2.parse({ x: true, y: false })).toEqual({ x: true, y: false });
  });
});

// ---------------------------------------------------------------------------
// MapSchema
// ---------------------------------------------------------------------------

describe('MapSchema', () => {
  const schema = s.map(s.string(), s.number());

  it('parses a valid Map', () => {
    const map = new Map([['a', 1], ['b', 2]]);
    const result = schema.parse(map);
    expect(result).toBeInstanceOf(Map);
    expect(result.get('a')).toBe(1);
    expect(result.get('b')).toBe(2);
  });

  it('rejects non-Map', () => {
    expect(() => schema.parse({ a: 1 })).toThrow(ValidationError);
    expect(() => schema.parse('string')).toThrow(ValidationError);
  });

  it('validates keys and values', () => {
    const map = new Map<unknown, unknown>([['valid', 1], ['invalid', 'notanumber']]);
    const result = schema.safeParse(map);
    expect(result.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// SetSchema
// ---------------------------------------------------------------------------

describe('SetSchema', () => {
  const schema = s.set(s.number());

  it('parses a valid Set', () => {
    const set = new Set([1, 2, 3]);
    const result = schema.parse(set);
    expect(result).toBeInstanceOf(Set);
    expect(result.has(1)).toBe(true);
    expect(result.has(2)).toBe(true);
    expect(result.has(3)).toBe(true);
  });

  it('rejects non-Set', () => {
    expect(() => schema.parse([1, 2, 3])).toThrow(ValidationError);
  });

  it('validates elements', () => {
    const set = new Set([1, 'two', 3]);
    const result = schema.safeParse(set);
    expect(result.success).toBe(false);
  });

  it('validates min size', () => {
    expect(s.set(s.number()).min(2).parse(new Set([1, 2]))).toBeInstanceOf(Set);
    expect(() => s.set(s.number()).min(2).parse(new Set([1]))).toThrow(ValidationError);
  });

  it('validates max size', () => {
    expect(s.set(s.number()).max(2).parse(new Set([1]))).toBeInstanceOf(Set);
    expect(() => s.set(s.number()).max(2).parse(new Set([1, 2, 3]))).toThrow(ValidationError);
  });

  it('validates nonempty', () => {
    expect(s.set(s.number()).nonempty().parse(new Set([1]))).toBeInstanceOf(Set);
    expect(() => s.set(s.number()).nonempty().parse(new Set())).toThrow(ValidationError);
  });
});
