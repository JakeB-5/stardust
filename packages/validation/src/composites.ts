/**
 * Composite schema types for @stardust/validation
 * Object, Array, Tuple, Union, Intersection, Record, Map
 */

import {
  Schema,
  ValidationContext,
  SchemaDescription,
  ValidationError,
  createContext,
} from './schema.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function typeOf(val: unknown): string {
  if (val === null) return 'null';
  if (Array.isArray(val)) return 'array';
  return typeof val;
}

// ---------------------------------------------------------------------------
// ObjectSchema
// ---------------------------------------------------------------------------

export type ObjectShape = Record<string, Schema<unknown>>;
export type ObjectOutput<T extends ObjectShape> = {
  [K in keyof T]: T[K] extends Schema<infer U> ? U : never;
};
export type PartialOutput<T extends ObjectShape> = {
  [K in keyof T]?: T[K] extends Schema<infer U> ? U : never;
};

type UnknownKeysPolicy = 'strip' | 'strict' | 'passthrough';

export class ObjectSchema<T extends ObjectShape> extends Schema<ObjectOutput<T>> {
  readonly shape: T;
  private _unknownKeys: UnknownKeysPolicy;

  constructor(shape: T, unknownKeys: UnknownKeysPolicy = 'strip') {
    super();
    this.shape = shape;
    this._unknownKeys = unknownKeys;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      ctx.addIssue({
        code: 'invalid_type',
        message: `Expected object, received ${typeOf(input)}`,
        received: typeOf(input),
        expected: 'object',
      });
      return undefined;
    }

    const obj = input as Record<string, unknown>;
    const result: Record<string, unknown> = {};
    const shapeKeys = new Set(Object.keys(this.shape));

    // Validate shape keys
    for (const key of shapeKeys) {
      const fieldSchema = this.shape[key]!;
      const childCtx = ctx.child(key);
      const fieldResult = fieldSchema._parse(obj[key], childCtx);
      if (childCtx.issues.length === 0) {
        result[key] = fieldResult;
      }
    }

    // Handle unknown keys
    const inputKeys = Object.keys(obj);
    const unknownKeys = inputKeys.filter((k) => !shapeKeys.has(k));

    if (unknownKeys.length > 0) {
      if (this._unknownKeys === 'strict') {
        ctx.addIssue({
          code: 'unrecognized_keys',
          message: `Unrecognized keys: ${unknownKeys.join(', ')}`,
          received: unknownKeys,
        });
        return undefined;
      } else if (this._unknownKeys === 'passthrough') {
        for (const k of unknownKeys) {
          result[k] = obj[k];
        }
        // 'strip' mode — unknown keys are simply omitted
      }
    }

    return ctx.issues.length > 0 ? undefined : (result as ObjectOutput<T>);
  }

  /** Reject unknown keys */
  strict(): ObjectSchema<T> {
    return new ObjectSchema(this.shape, 'strict');
  }

  /** Strip unknown keys (default) */
  strip(): ObjectSchema<T> {
    return new ObjectSchema(this.shape, 'strip');
  }

  /** Allow unknown keys through */
  passthrough(): ObjectSchema<T> {
    return new ObjectSchema(this.shape, 'passthrough');
  }

  /** Make all fields optional */
  partial(): ObjectSchema<{ [K in keyof T]: Schema<ObjectOutput<T>[K] | undefined> }> {
    const partialShape = Object.fromEntries(
      Object.entries(this.shape).map(([k, v]) => [k, (v as Schema<unknown>).default(undefined)])
    ) as { [K in keyof T]: Schema<ObjectOutput<T>[K] | undefined> };
    return new ObjectSchema(partialShape, this._unknownKeys) as ObjectSchema<{
      [K in keyof T]: Schema<ObjectOutput<T>[K] | undefined>;
    }>;
  }

  /** Make specific fields optional */
  partialWith<K extends keyof T>(
    keys: readonly K[]
  ): ObjectSchema<Omit<T, K> & { [P in K]: Schema<ObjectOutput<T>[P] | undefined> }> {
    const newShape = { ...this.shape } as Record<string, Schema<unknown>>;
    for (const key of keys) {
      newShape[key as string] = (this.shape[key] as Schema<unknown>).default(undefined);
    }
    return new ObjectSchema(
      newShape as Omit<T, K> & { [P in K]: Schema<ObjectOutput<T>[P] | undefined> },
      this._unknownKeys
    );
  }

  /** Pick specific keys */
  pick<K extends keyof T>(keys: readonly K[]): ObjectSchema<Pick<T, K>> {
    const pickedShape = Object.fromEntries(
      keys.map((k) => [k, this.shape[k]])
    ) as Pick<T, K>;
    return new ObjectSchema(pickedShape, this._unknownKeys);
  }

  /** Omit specific keys */
  omit<K extends keyof T>(keys: readonly K[]): ObjectSchema<Omit<T, K>> {
    const omittedShape = Object.fromEntries(
      Object.entries(this.shape).filter(([k]) => !(keys as readonly string[]).includes(k))
    ) as Omit<T, K>;
    return new ObjectSchema(omittedShape, this._unknownKeys);
  }

  /** Extend with additional fields */
  extend<E extends ObjectShape>(
    extension: E
  ): ObjectSchema<Omit<T, keyof E> & E> {
    const newShape = { ...this.shape, ...extension } as Omit<T, keyof E> & E;
    return new ObjectSchema(newShape, this._unknownKeys);
  }

  /** Merge another ObjectSchema (its shape overrides matching keys) */
  merge<U extends ObjectShape>(
    other: ObjectSchema<U>
  ): ObjectSchema<Omit<T, keyof U> & U> {
    return this.extend(other.shape);
  }

  /** Return key names */
  keyof(): string[] {
    return Object.keys(this.shape);
  }

  describe_schema(): SchemaDescription {
    const shapeDesc: Record<string, SchemaDescription> = {};
    for (const [k, v] of Object.entries(this.shape)) {
      shapeDesc[k] = (v as Schema<unknown>).describe_schema();
    }
    return { type: 'object', shape: shapeDesc, unknownKeys: this._unknownKeys };
  }
}

// ---------------------------------------------------------------------------
// ArraySchema
// ---------------------------------------------------------------------------

type ArrayCheck =
  | { kind: 'min'; value: number; message?: string }
  | { kind: 'max'; value: number; message?: string }
  | { kind: 'length'; value: number; message?: string }
  | { kind: 'nonempty'; message?: string }
  | { kind: 'unique'; message?: string };

export class ArraySchema<T> extends Schema<T[]> {
  private _element: Schema<T>;
  private _checks: ArrayCheck[] = [];

  constructor(element: Schema<T>) {
    super();
    this._element = element;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    if (!Array.isArray(input)) {
      ctx.addIssue({
        code: 'invalid_type',
        message: `Expected array, received ${typeOf(input)}`,
        received: typeOf(input),
        expected: 'array',
      });
      return undefined;
    }

    const result: T[] = [];
    for (let i = 0; i < input.length; i++) {
      const childCtx = ctx.child(i);
      const itemResult = this._element._parse(input[i], childCtx);
      if (childCtx.issues.length === 0) {
        result.push(itemResult as T);
      }
    }

    if (ctx.issues.length > 0) return undefined;

    for (const check of this._checks) {
      switch (check.kind) {
        case 'min':
          if (result.length < check.value) {
            ctx.addIssue({
              code: 'too_small',
              message: check.message ?? `Array must have at least ${check.value} element(s)`,
              expected: check.value,
              received: result.length,
            });
          }
          break;
        case 'max':
          if (result.length > check.value) {
            ctx.addIssue({
              code: 'too_big',
              message: check.message ?? `Array must have at most ${check.value} element(s)`,
              expected: check.value,
              received: result.length,
            });
          }
          break;
        case 'length':
          if (result.length !== check.value) {
            ctx.addIssue({
              code: 'too_small',
              message: check.message ?? `Array must have exactly ${check.value} element(s)`,
              expected: check.value,
              received: result.length,
            });
          }
          break;
        case 'nonempty':
          if (result.length === 0) {
            ctx.addIssue({
              code: 'too_small',
              message: check.message ?? 'Array must not be empty',
            });
          }
          break;
        case 'unique': {
          const seen = new Set<string>();
          const hasDuplicates = result.some((item) => {
            const key = JSON.stringify(item);
            if (seen.has(key)) return true;
            seen.add(key);
            return false;
          });
          if (hasDuplicates) {
            ctx.addIssue({
              code: 'custom',
              message: check.message ?? 'Array must contain unique values',
            });
          }
          break;
        }
      }
    }

    return ctx.issues.length > 0 ? undefined : result;
  }

  private _addCheck(check: ArrayCheck): this {
    const clone = this._clone();
    clone._checks = [...this._checks, check];
    return clone;
  }

  min(length: number, message?: string): this {
    return this._addCheck({ kind: 'min', value: length, message });
  }

  max(length: number, message?: string): this {
    return this._addCheck({ kind: 'max', value: length, message });
  }

  length(length: number, message?: string): this {
    return this._addCheck({ kind: 'length', value: length, message });
  }

  nonempty(message?: string): this {
    return this._addCheck({ kind: 'nonempty', message });
  }

  unique(message?: string): this {
    return this._addCheck({ kind: 'unique', message });
  }

  element(): Schema<T> {
    return this._element;
  }

  describe_schema(): SchemaDescription {
    return {
      type: 'array',
      element: this._element.describe_schema(),
    };
  }

  protected _clone(): this {
    const clone = super._clone() as this;
    clone._checks = [...this._checks];
    return clone;
  }
}

// ---------------------------------------------------------------------------
// TupleSchema
// ---------------------------------------------------------------------------

export type TupleSchemas = readonly Schema<unknown>[];
export type TupleOutput<T extends TupleSchemas> = {
  [K in keyof T]: T[K] extends Schema<infer U> ? U : never;
};

export class TupleSchema<T extends TupleSchemas> extends Schema<TupleOutput<T>> {
  readonly items: T;
  private _rest?: Schema<unknown>;

  constructor(items: T, rest?: Schema<unknown>) {
    super();
    this.items = items;
    this._rest = rest;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    if (!Array.isArray(input)) {
      ctx.addIssue({
        code: 'invalid_type',
        message: `Expected tuple (array), received ${typeOf(input)}`,
        received: typeOf(input),
        expected: 'array',
      });
      return undefined;
    }

    const result: unknown[] = [];

    // Validate fixed items
    for (let i = 0; i < this.items.length; i++) {
      const schema = this.items[i]!;
      const childCtx = ctx.child(i);
      const itemResult = schema._parse(input[i], childCtx);
      if (childCtx.issues.length === 0) {
        result.push(itemResult);
      }
    }

    // Handle extra elements
    if (input.length > this.items.length) {
      if (this._rest) {
        for (let i = this.items.length; i < input.length; i++) {
          const childCtx = ctx.child(i);
          const itemResult = this._rest._parse(input[i], childCtx);
          if (childCtx.issues.length === 0) {
            result.push(itemResult);
          }
        }
      } else {
        ctx.addIssue({
          code: 'too_big',
          message: `Tuple expects ${this.items.length} element(s), received ${input.length}`,
          expected: this.items.length,
          received: input.length,
        });
      }
    } else if (input.length < this.items.length) {
      ctx.addIssue({
        code: 'too_small',
        message: `Tuple expects ${this.items.length} element(s), received ${input.length}`,
        expected: this.items.length,
        received: input.length,
      });
    }

    return ctx.issues.length > 0 ? undefined : (result as TupleOutput<T>);
  }

  /** Allow additional elements of a given type */
  rest<R>(schema: Schema<R>): TupleSchema<T> {
    return new TupleSchema<T>(this.items, schema as Schema<unknown>);
  }

  describe_schema(): SchemaDescription {
    return {
      type: 'tuple',
      items: this.items.map((s) => (s as Schema<unknown>).describe_schema()),
      rest: this._rest?.describe_schema(),
    };
  }
}

// ---------------------------------------------------------------------------
// UnionSchema
// ---------------------------------------------------------------------------

export type UnionSchemas = readonly [Schema<unknown>, Schema<unknown>, ...Schema<unknown>[]];
export type UnionOutput<T extends UnionSchemas> = T[number] extends Schema<infer U> ? U : never;

export class UnionSchema<T extends UnionSchemas> extends Schema<UnionOutput<T>> {
  readonly options: T;

  constructor(options: T) {
    super();
    this.options = options;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    const errors: ValidationError[] = [];

    for (const schema of this.options) {
      const innerCtx = createContext();
      const result = (schema as Schema<unknown>)._parse(input, innerCtx);
      if (innerCtx.issues.length === 0) {
        return result;
      }
      errors.push(new ValidationError(innerCtx.issues));
    }

    ctx.addIssue({
      code: 'invalid_union',
      message: `Input did not match any of the ${this.options.length} union variants`,
      received: typeOf(input),
    });
    return undefined;
  }

  describe_schema(): SchemaDescription {
    return {
      type: 'union',
      options: this.options.map((s) => (s as Schema<unknown>).describe_schema()),
    };
  }
}

// ---------------------------------------------------------------------------
// DiscriminatedUnionSchema
// ---------------------------------------------------------------------------

export class DiscriminatedUnionSchema<
  Discriminator extends string,
  T extends ObjectShape,
> extends Schema<ObjectOutput<T>> {
  private _discriminator: Discriminator;
  private _options: Map<string | number | boolean, Schema<ObjectOutput<T>>>;
  private _allOptions: Schema<ObjectOutput<T>>[];

  constructor(
    discriminator: Discriminator,
    options: Schema<ObjectOutput<T>>[],
    optionsMap: Map<string | number | boolean, Schema<ObjectOutput<T>>>
  ) {
    super();
    this._discriminator = discriminator;
    this._options = optionsMap;
    this._allOptions = options;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      ctx.addIssue({
        code: 'invalid_type',
        message: `Expected object, received ${typeOf(input)}`,
        received: typeOf(input),
        expected: 'object',
      });
      return undefined;
    }

    const obj = input as Record<string, unknown>;
    const discriminatorValue = obj[this._discriminator];

    if (discriminatorValue === undefined) {
      ctx.addIssue({
        code: 'invalid_value',
        message: `Missing discriminator key "${this._discriminator}"`,
      });
      return undefined;
    }

    const schema = this._options.get(discriminatorValue as string | number | boolean);
    if (!schema) {
      ctx.addIssue({
        code: 'invalid_enum_value',
        message: `Invalid discriminator value: "${String(discriminatorValue)}"`,
        received: discriminatorValue,
        expected: [...this._options.keys()],
      });
      return undefined;
    }

    return schema._parse(input, ctx);
  }

  describe_schema(): SchemaDescription {
    return {
      type: 'discriminated_union',
      discriminator: this._discriminator,
      options: this._allOptions.map((s) => s.describe_schema()),
    };
  }
}

// ---------------------------------------------------------------------------
// IntersectionSchema
// ---------------------------------------------------------------------------

export type IntersectionOutput<A, B> = A & B;

export class IntersectionSchema<A, B> extends Schema<A & B> {
  private _left: Schema<A>;
  private _right: Schema<B>;

  constructor(left: Schema<A>, right: Schema<B>) {
    super();
    this._left = left;
    this._right = right;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    const leftCtx = createContext(ctx.path, ctx.issues);
    const leftResult = this._left._parse(input, leftCtx);
    if (leftCtx.issues.length > ctx.issues.length) return undefined;

    const rightCtx = createContext(ctx.path, ctx.issues);
    const rightResult = this._right._parse(input, rightCtx);
    if (rightCtx.issues.length > ctx.issues.length) return undefined;

    // Merge both results (objects deep-merged, primitives must be equal)
    return mergeValues(leftResult, rightResult, ctx);
  }

  describe_schema(): SchemaDescription {
    return {
      type: 'intersection',
      left: this._left.describe_schema(),
      right: this._right.describe_schema(),
    };
  }
}

function mergeValues(
  left: unknown,
  right: unknown,
  ctx: ValidationContext
): unknown {
  if (
    typeof left === 'object' &&
    left !== null &&
    !Array.isArray(left) &&
    typeof right === 'object' &&
    right !== null &&
    !Array.isArray(right)
  ) {
    const leftObj = left as Record<string, unknown>;
    const rightObj = right as Record<string, unknown>;
    const merged: Record<string, unknown> = { ...leftObj };
    for (const key of Object.keys(rightObj)) {
      if (key in leftObj) {
        merged[key] = mergeValues(leftObj[key], rightObj[key], ctx);
      } else {
        merged[key] = rightObj[key];
      }
    }
    return merged;
  }

  if (left === right) return left;

  // Incompatible primitives
  ctx.addIssue({
    code: 'invalid_intersection',
    message: 'Intersection type mismatch: left and right produced incompatible values',
    received: { left, right },
  });
  return undefined;
}

// ---------------------------------------------------------------------------
// RecordSchema
// ---------------------------------------------------------------------------

export class RecordSchema<K extends string, V> extends Schema<Record<K, V>> {
  private _key: Schema<K>;
  private _value: Schema<V>;

  constructor(key: Schema<K>, value: Schema<V>) {
    super();
    this._key = key;
    this._value = value;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      ctx.addIssue({
        code: 'invalid_type',
        message: `Expected object (record), received ${typeOf(input)}`,
        received: typeOf(input),
        expected: 'object',
      });
      return undefined;
    }

    const obj = input as Record<string, unknown>;
    const result: Record<string, V> = {};

    for (const [rawKey, rawVal] of Object.entries(obj)) {
      // Validate key
      const keyCtx = createContext([...ctx.path, rawKey], ctx.issues);
      const parsedKey = this._key._parse(rawKey, keyCtx);
      if (keyCtx.issues.length > 0) continue;

      // Validate value
      const valCtx = ctx.child(rawKey);
      const parsedVal = this._value._parse(rawVal, valCtx);
      if (valCtx.issues.length === 0) {
        result[parsedKey as string] = parsedVal as V;
      }
    }

    return ctx.issues.length > 0 ? undefined : (result as Record<K, V>);
  }

  describe_schema(): SchemaDescription {
    return {
      type: 'record',
      key: this._key.describe_schema(),
      value: this._value.describe_schema(),
    };
  }
}

// ---------------------------------------------------------------------------
// MapSchema
// ---------------------------------------------------------------------------

export class MapSchema<K, V> extends Schema<Map<K, V>> {
  private _key: Schema<K>;
  private _value: Schema<V>;

  constructor(key: Schema<K>, value: Schema<V>) {
    super();
    this._key = key;
    this._value = value;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    if (!(input instanceof Map)) {
      ctx.addIssue({
        code: 'invalid_type',
        message: `Expected Map, received ${typeOf(input)}`,
        received: typeOf(input),
        expected: 'Map',
      });
      return undefined;
    }

    const result = new Map<K, V>();
    let index = 0;

    for (const [rawKey, rawVal] of input.entries()) {
      const keyCtx = ctx.child(index);
      const parsedKey = this._key._parse(rawKey, keyCtx);
      if (keyCtx.issues.length > 0) {
        index++;
        continue;
      }

      const valCtx = ctx.child(index);
      const parsedVal = this._value._parse(rawVal, valCtx);
      if (valCtx.issues.length === 0) {
        result.set(parsedKey as K, parsedVal as V);
      }
      index++;
    }

    return ctx.issues.length > 0 ? undefined : result;
  }

  describe_schema(): SchemaDescription {
    return {
      type: 'map',
      key: this._key.describe_schema(),
      value: this._value.describe_schema(),
    };
  }
}

// ---------------------------------------------------------------------------
// SetSchema
// ---------------------------------------------------------------------------

type SetCheck =
  | { kind: 'min'; value: number; message?: string }
  | { kind: 'max'; value: number; message?: string }
  | { kind: 'size'; value: number; message?: string }
  | { kind: 'nonempty'; message?: string };

export class SetSchema<T> extends Schema<Set<T>> {
  private _element: Schema<T>;
  private _checks: SetCheck[] = [];

  constructor(element: Schema<T>) {
    super();
    this._element = element;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    if (!(input instanceof Set)) {
      ctx.addIssue({
        code: 'invalid_type',
        message: `Expected Set, received ${typeOf(input)}`,
        received: typeOf(input),
        expected: 'Set',
      });
      return undefined;
    }

    const result = new Set<T>();
    let index = 0;

    for (const item of input.values()) {
      const childCtx = ctx.child(index);
      const parsedItem = this._element._parse(item, childCtx);
      if (childCtx.issues.length === 0) {
        result.add(parsedItem as T);
      }
      index++;
    }

    if (ctx.issues.length > 0) return undefined;

    for (const check of this._checks) {
      switch (check.kind) {
        case 'min':
          if (result.size < check.value) {
            ctx.addIssue({
              code: 'too_small',
              message: check.message ?? `Set must have at least ${check.value} element(s)`,
              expected: check.value,
              received: result.size,
            });
          }
          break;
        case 'max':
          if (result.size > check.value) {
            ctx.addIssue({
              code: 'too_big',
              message: check.message ?? `Set must have at most ${check.value} element(s)`,
              expected: check.value,
              received: result.size,
            });
          }
          break;
        case 'size':
          if (result.size !== check.value) {
            ctx.addIssue({
              code: 'too_small',
              message: check.message ?? `Set must have exactly ${check.value} element(s)`,
              expected: check.value,
              received: result.size,
            });
          }
          break;
        case 'nonempty':
          if (result.size === 0) {
            ctx.addIssue({
              code: 'too_small',
              message: check.message ?? 'Set must not be empty',
            });
          }
          break;
      }
    }

    return ctx.issues.length > 0 ? undefined : result;
  }

  private _addCheck(check: SetCheck): this {
    const clone = this._clone();
    clone._checks = [...this._checks, check];
    return clone;
  }

  min(size: number, message?: string): this {
    return this._addCheck({ kind: 'min', value: size, message });
  }

  max(size: number, message?: string): this {
    return this._addCheck({ kind: 'max', value: size, message });
  }

  size(size: number, message?: string): this {
    return this._addCheck({ kind: 'size', value: size, message });
  }

  nonempty(message?: string): this {
    return this._addCheck({ kind: 'nonempty', message });
  }

  describe_schema(): SchemaDescription {
    return {
      type: 'set',
      element: this._element.describe_schema(),
    };
  }

  protected _clone(): this {
    const clone = super._clone() as this;
    clone._checks = [...this._checks];
    return clone;
  }
}
