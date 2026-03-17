/**
 * Type inference tests — compile-time type checking via satisfies / assignability
 * These tests verify that Infer<T>, Input<T>, and Output<T> produce correct types.
 * Runtime assertions confirm the values are also correct.
 */

import { describe, it, expect, expectTypeOf } from 'vitest';
import { s } from '../utils.js';
import type { Infer, Input, Output } from '../infer.js';
import type { Branded } from '../schema.js';

// ---------------------------------------------------------------------------
// Primitive inference
// ---------------------------------------------------------------------------

describe('Primitive type inference', () => {
  it('infers string', () => {
    const schema = s.string();
    type T = Infer<typeof schema>;
    expectTypeOf<T>().toEqualTypeOf<string>();
    const val: T = schema.parse('hello');
    expect(val).toBe('hello');
  });

  it('infers number', () => {
    const schema = s.number();
    type T = Infer<typeof schema>;
    expectTypeOf<T>().toEqualTypeOf<number>();
    const val: T = schema.parse(42);
    expect(val).toBe(42);
  });

  it('infers boolean', () => {
    const schema = s.boolean();
    type T = Infer<typeof schema>;
    expectTypeOf<T>().toEqualTypeOf<boolean>();
    const val: T = schema.parse(true);
    expect(val).toBe(true);
  });

  it('infers Date', () => {
    const schema = s.date();
    type T = Infer<typeof schema>;
    expectTypeOf<T>().toEqualTypeOf<Date>();
    const val: T = schema.parse(new Date('2024-01-01'));
    expect(val).toBeInstanceOf(Date);
  });

  it('infers bigint', () => {
    const schema = s.bigint();
    type T = Infer<typeof schema>;
    expectTypeOf<T>().toEqualTypeOf<bigint>();
    const val: T = schema.parse(42n);
    expect(val).toBe(42n);
  });

  it('infers literal type', () => {
    const schema = s.literal('hello');
    type T = Infer<typeof schema>;
    expectTypeOf<T>().toEqualTypeOf<'hello'>();
    const val: T = schema.parse('hello');
    expect(val).toBe('hello');
  });

  it('infers enum type', () => {
    const schema = s.enum(['a', 'b', 'c'] as const);
    type T = Infer<typeof schema>;
    expectTypeOf<T>().toEqualTypeOf<'a' | 'b' | 'c'>();
    const val: T = schema.parse('a');
    expect(val).toBe('a');
  });
});

// ---------------------------------------------------------------------------
// Composite inference
// ---------------------------------------------------------------------------

describe('Composite type inference', () => {
  it('infers object shape', () => {
    const schema = s.object({ name: s.string(), age: s.number() });
    type T = Infer<typeof schema>;
    expectTypeOf<T>().toEqualTypeOf<{ name: string; age: number }>();
    const val: T = schema.parse({ name: 'Alice', age: 30 });
    expect(val.name).toBe('Alice');
  });

  it('infers array element type', () => {
    const schema = s.array(s.string());
    type T = Infer<typeof schema>;
    expectTypeOf<T>().toEqualTypeOf<string[]>();
    const val: T = schema.parse(['a', 'b']);
    expect(val).toEqual(['a', 'b']);
  });

  it('infers tuple types', () => {
    const schema = s.tuple([s.string(), s.number()] as const);
    type T = Infer<typeof schema>;
    expectTypeOf<T>().toEqualTypeOf<[string, number]>();
    const val: T = schema.parse(['hello', 42]);
    expect(val[0]).toBe('hello');
    expect(val[1]).toBe(42);
  });

  it('infers union type', () => {
    const schema = s.union([s.string(), s.number()] as const);
    type T = Infer<typeof schema>;
    expectTypeOf<T>().toEqualTypeOf<string | number>();
    const val: T = schema.parse('hello');
    expect(val).toBe('hello');
  });

  it('infers nullable type', () => {
    const schema = s.nullable(s.string());
    type T = Infer<typeof schema>;
    expectTypeOf<T>().toEqualTypeOf<string | null>();
    const val: T = schema.parse(null);
    expect(val).toBeNull();
  });

  it('infers optional type', () => {
    const schema = s.optional(s.string());
    type T = Infer<typeof schema>;
    expectTypeOf<T>().toEqualTypeOf<string | undefined>();
    const val: T = schema.parse(undefined);
    expect(val).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Transform input/output inference
// ---------------------------------------------------------------------------

describe('Transform Input/Output inference', () => {
  it('Output<T> matches Infer<T> for non-transformed schemas', () => {
    const schema = s.string();
    type Out = Output<typeof schema>;
    expectTypeOf<Out>().toEqualTypeOf<string>();
  });

  it('infers transformed output type', () => {
    const schema = s.string().transform((s) => s.length);
    type Out = Output<typeof schema>;
    expectTypeOf<Out>().toEqualTypeOf<number>();
    const val: Out = schema.parse('hello');
    expect(val).toBe(5);
  });

  it('infers correct output after multiple transforms', () => {
    const schema = s
      .string()
      .transform((s) => parseInt(s, 10))
      .transform((n) => n > 0);
    type Out = Output<typeof schema>;
    expectTypeOf<Out>().toEqualTypeOf<boolean>();
  });
});

// ---------------------------------------------------------------------------
// Branded type inference
// ---------------------------------------------------------------------------

describe('Branded type inference', () => {
  it('infers branded type', () => {
    const UserId = s.string().brand<'UserId'>();
    type T = Infer<typeof UserId>;
    // Branded type should be assignable to string
    const id: T = UserId.parse('user-123');
    const _str: string = id; // should compile — branded extends string
    expect(id).toBe('user-123');
    expect(_str).toBe('user-123');
  });

  it('branded number is assignable to number', () => {
    const Price = s.number().positive().brand<'Price'>();
    type T = Infer<typeof Price>;
    const price: T = Price.parse(9.99);
    const _n: number = price;
    expect(_n).toBe(9.99);
  });
});
