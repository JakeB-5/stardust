/**
 * Primitive schema types for @stardust/validation
 * String, Number, Boolean, Date, BigInt, Literal, Enum, Nullable, Optional
 */

import {
  Schema,
  ValidationContext,
  SchemaDescription,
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
// StringSchema
// ---------------------------------------------------------------------------

type StringCheck =
  | { kind: 'min'; value: number; message?: string }
  | { kind: 'max'; value: number; message?: string }
  | { kind: 'length'; value: number; message?: string }
  | { kind: 'pattern'; regex: RegExp; message?: string }
  | { kind: 'email'; message?: string }
  | { kind: 'url'; message?: string }
  | { kind: 'uuid'; message?: string }
  | { kind: 'startsWith'; value: string; message?: string }
  | { kind: 'endsWith'; value: string; message?: string }
  | { kind: 'includes'; value: string; message?: string }
  | { kind: 'nonempty'; message?: string }
  | { kind: 'trim' }
  | { kind: 'toLowerCase' }
  | { kind: 'toUpperCase' };

const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/;
const URL_REGEX = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class StringSchema extends Schema<string> {
  private _checks: StringCheck[] = [];
  private _coerce: boolean;

  constructor(coerce = false) {
    super();
    this._coerce = coerce;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    let value: string;

    if (this._coerce) {
      if (input === null || input === undefined) {
        value = '';
      } else {
        value = String(input);
      }
    } else {
      if (typeof input !== 'string') {
        ctx.addIssue({
          code: 'invalid_type',
          message: `Expected string, received ${typeOf(input)}`,
          received: typeOf(input),
          expected: 'string',
        });
        return undefined;
      }
      value = input;
    }

    // Apply transform checks first (they modify the value)
    for (const check of this._checks) {
      if (check.kind === 'trim') value = value.trim();
      else if (check.kind === 'toLowerCase') value = value.toLowerCase();
      else if (check.kind === 'toUpperCase') value = value.toUpperCase();
    }

    // Then run validation checks
    for (const check of this._checks) {
      switch (check.kind) {
        case 'min':
          if (value.length < check.value) {
            ctx.addIssue({
              code: 'too_small',
              message: check.message ?? `String must be at least ${check.value} character(s)`,
              expected: check.value,
              received: value.length,
            });
          }
          break;
        case 'max':
          if (value.length > check.value) {
            ctx.addIssue({
              code: 'too_big',
              message: check.message ?? `String must be at most ${check.value} character(s)`,
              expected: check.value,
              received: value.length,
            });
          }
          break;
        case 'length':
          if (value.length !== check.value) {
            ctx.addIssue({
              code: 'too_small',
              message: check.message ?? `String must be exactly ${check.value} character(s)`,
              expected: check.value,
              received: value.length,
            });
          }
          break;
        case 'pattern':
          if (!check.regex.test(value)) {
            ctx.addIssue({
              code: 'invalid_string',
              message: check.message ?? `String does not match pattern ${check.regex.toString()}`,
            });
          }
          break;
        case 'email':
          if (!EMAIL_REGEX.test(value)) {
            ctx.addIssue({
              code: 'invalid_string',
              message: check.message ?? 'Invalid email address',
            });
          }
          break;
        case 'url':
          if (!URL_REGEX.test(value)) {
            ctx.addIssue({
              code: 'invalid_string',
              message: check.message ?? 'Invalid URL',
            });
          }
          break;
        case 'uuid':
          if (!UUID_REGEX.test(value)) {
            ctx.addIssue({
              code: 'invalid_string',
              message: check.message ?? 'Invalid UUID',
            });
          }
          break;
        case 'startsWith':
          if (!value.startsWith(check.value)) {
            ctx.addIssue({
              code: 'invalid_string',
              message: check.message ?? `String must start with "${check.value}"`,
            });
          }
          break;
        case 'endsWith':
          if (!value.endsWith(check.value)) {
            ctx.addIssue({
              code: 'invalid_string',
              message: check.message ?? `String must end with "${check.value}"`,
            });
          }
          break;
        case 'includes':
          if (!value.includes(check.value)) {
            ctx.addIssue({
              code: 'invalid_string',
              message: check.message ?? `String must include "${check.value}"`,
            });
          }
          break;
        case 'nonempty':
          if (value.length === 0) {
            ctx.addIssue({
              code: 'too_small',
              message: check.message ?? 'String must not be empty',
            });
          }
          break;
      }
    }

    return ctx.issues.length > 0 ? undefined : value;
  }

  private _addCheck(check: StringCheck): this {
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

  pattern(regex: RegExp, message?: string): this {
    return this._addCheck({ kind: 'pattern', regex, message });
  }

  email(message?: string): this {
    return this._addCheck({ kind: 'email', message });
  }

  url(message?: string): this {
    return this._addCheck({ kind: 'url', message });
  }

  uuid(message?: string): this {
    return this._addCheck({ kind: 'uuid', message });
  }

  trim(): this {
    return this._addCheck({ kind: 'trim' });
  }

  toLowerCase(): this {
    return this._addCheck({ kind: 'toLowerCase' });
  }

  toUpperCase(): this {
    return this._addCheck({ kind: 'toUpperCase' });
  }

  startsWith(prefix: string, message?: string): this {
    return this._addCheck({ kind: 'startsWith', value: prefix, message });
  }

  endsWith(suffix: string, message?: string): this {
    return this._addCheck({ kind: 'endsWith', value: suffix, message });
  }

  includes(substring: string, message?: string): this {
    return this._addCheck({ kind: 'includes', value: substring, message });
  }

  nonempty(message?: string): this {
    return this._addCheck({ kind: 'nonempty', message });
  }

  describe_schema(): SchemaDescription {
    return { type: 'string', coerce: this._coerce };
  }

  protected _clone(): this {
    const clone = super._clone() as this;
    clone._checks = [...this._checks];
    return clone;
  }
}

// ---------------------------------------------------------------------------
// NumberSchema
// ---------------------------------------------------------------------------

type NumberCheck =
  | { kind: 'min'; value: number; inclusive: boolean; message?: string }
  | { kind: 'max'; value: number; inclusive: boolean; message?: string }
  | { kind: 'int'; message?: string }
  | { kind: 'positive'; message?: string }
  | { kind: 'negative'; message?: string }
  | { kind: 'nonnegative'; message?: string }
  | { kind: 'nonpositive'; message?: string }
  | { kind: 'finite'; message?: string }
  | { kind: 'multipleOf'; value: number; message?: string }
  | { kind: 'between'; min: number; max: number; message?: string };

export class NumberSchema extends Schema<number> {
  private _checks: NumberCheck[] = [];
  private _coerce: boolean;

  constructor(coerce = false) {
    super();
    this._coerce = coerce;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    let value: number;

    if (this._coerce) {
      const coerced = Number(input);
      if (isNaN(coerced) && input !== null && input !== undefined && input !== '') {
        ctx.addIssue({
          code: 'invalid_type',
          message: `Cannot coerce ${typeOf(input)} to number`,
          received: typeOf(input),
          expected: 'number',
        });
        return undefined;
      }
      value = coerced;
    } else {
      if (typeof input !== 'number') {
        ctx.addIssue({
          code: 'invalid_type',
          message: `Expected number, received ${typeOf(input)}`,
          received: typeOf(input),
          expected: 'number',
        });
        return undefined;
      }
      if (isNaN(input)) {
        ctx.addIssue({
          code: 'invalid_type',
          message: 'Expected number, received NaN',
          received: 'NaN',
          expected: 'number',
        });
        return undefined;
      }
      value = input;
    }

    for (const check of this._checks) {
      switch (check.kind) {
        case 'min':
          if (check.inclusive ? value < check.value : value <= check.value) {
            ctx.addIssue({
              code: 'too_small',
              message:
                check.message ??
                `Number must be ${check.inclusive ? 'greater than or equal to' : 'greater than'} ${check.value}`,
              expected: check.value,
              received: value,
            });
          }
          break;
        case 'max':
          if (check.inclusive ? value > check.value : value >= check.value) {
            ctx.addIssue({
              code: 'too_big',
              message:
                check.message ??
                `Number must be ${check.inclusive ? 'less than or equal to' : 'less than'} ${check.value}`,
              expected: check.value,
              received: value,
            });
          }
          break;
        case 'int':
          if (!Number.isInteger(value)) {
            ctx.addIssue({
              code: 'invalid_type',
              message: check.message ?? 'Expected integer',
              received: value,
            });
          }
          break;
        case 'positive':
          if (value <= 0) {
            ctx.addIssue({
              code: 'too_small',
              message: check.message ?? 'Number must be positive',
              received: value,
            });
          }
          break;
        case 'negative':
          if (value >= 0) {
            ctx.addIssue({
              code: 'too_big',
              message: check.message ?? 'Number must be negative',
              received: value,
            });
          }
          break;
        case 'nonnegative':
          if (value < 0) {
            ctx.addIssue({
              code: 'too_small',
              message: check.message ?? 'Number must be non-negative',
              received: value,
            });
          }
          break;
        case 'nonpositive':
          if (value > 0) {
            ctx.addIssue({
              code: 'too_big',
              message: check.message ?? 'Number must be non-positive',
              received: value,
            });
          }
          break;
        case 'finite':
          if (!isFinite(value)) {
            ctx.addIssue({
              code: 'not_finite',
              message: check.message ?? 'Number must be finite',
              received: value,
            });
          }
          break;
        case 'multipleOf':
          if (value % check.value !== 0) {
            ctx.addIssue({
              code: 'not_multiple_of',
              message: check.message ?? `Number must be a multiple of ${check.value}`,
              expected: check.value,
              received: value,
            });
          }
          break;
        case 'between':
          if (value < check.min || value > check.max) {
            ctx.addIssue({
              code: 'too_small',
              message:
                check.message ?? `Number must be between ${check.min} and ${check.max}`,
              received: value,
            });
          }
          break;
      }
    }

    return ctx.issues.length > 0 ? undefined : value;
  }

  private _addCheck(check: NumberCheck): this {
    const clone = this._clone();
    clone._checks = [...this._checks, check];
    return clone;
  }

  min(value: number, message?: string): this {
    return this._addCheck({ kind: 'min', value, inclusive: true, message });
  }

  max(value: number, message?: string): this {
    return this._addCheck({ kind: 'max', value, inclusive: true, message });
  }

  gt(value: number, message?: string): this {
    return this._addCheck({ kind: 'min', value, inclusive: false, message });
  }

  gte(value: number, message?: string): this {
    return this._addCheck({ kind: 'min', value, inclusive: true, message });
  }

  lt(value: number, message?: string): this {
    return this._addCheck({ kind: 'max', value, inclusive: false, message });
  }

  lte(value: number, message?: string): this {
    return this._addCheck({ kind: 'max', value, inclusive: true, message });
  }

  int(message?: string): this {
    return this._addCheck({ kind: 'int', message });
  }

  positive(message?: string): this {
    return this._addCheck({ kind: 'positive', message });
  }

  negative(message?: string): this {
    return this._addCheck({ kind: 'negative', message });
  }

  nonnegative(message?: string): this {
    return this._addCheck({ kind: 'nonnegative', message });
  }

  nonpositive(message?: string): this {
    return this._addCheck({ kind: 'nonpositive', message });
  }

  finite(message?: string): this {
    return this._addCheck({ kind: 'finite', message });
  }

  multipleOf(value: number, message?: string): this {
    return this._addCheck({ kind: 'multipleOf', value, message });
  }

  between(min: number, max: number, message?: string): this {
    return this._addCheck({ kind: 'between', min, max, message });
  }

  describe_schema(): SchemaDescription {
    return { type: 'number', coerce: this._coerce };
  }

  protected _clone(): this {
    const clone = super._clone() as this;
    clone._checks = [...this._checks];
    return clone;
  }
}

// ---------------------------------------------------------------------------
// BooleanSchema
// ---------------------------------------------------------------------------

export class BooleanSchema extends Schema<boolean> {
  private _coerce: boolean;

  constructor(coerce = false) {
    super();
    this._coerce = coerce;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    if (this._coerce) {
      if (input === 'true' || input === '1' || input === 1) return true;
      if (input === 'false' || input === '0' || input === 0) return false;
      return Boolean(input);
    }

    if (typeof input !== 'boolean') {
      ctx.addIssue({
        code: 'invalid_type',
        message: `Expected boolean, received ${typeOf(input)}`,
        received: typeOf(input),
        expected: 'boolean',
      });
      return undefined;
    }
    return input;
  }

  describe_schema(): SchemaDescription {
    return { type: 'boolean', coerce: this._coerce };
  }
}

// ---------------------------------------------------------------------------
// DateSchema
// ---------------------------------------------------------------------------

type DateCheck =
  | { kind: 'min'; value: Date; message?: string }
  | { kind: 'max'; value: Date; message?: string }
  | { kind: 'past'; message?: string }
  | { kind: 'future'; message?: string };

export class DateSchema extends Schema<Date> {
  private _checks: DateCheck[] = [];
  private _coerce: boolean;

  constructor(coerce = false) {
    super();
    this._coerce = coerce;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    let value: Date;

    if (this._coerce) {
      if (input instanceof Date) {
        value = input;
      } else if (typeof input === 'string' || typeof input === 'number') {
        value = new Date(input);
      } else {
        ctx.addIssue({
          code: 'invalid_type',
          message: `Cannot coerce ${typeOf(input)} to Date`,
          received: typeOf(input),
          expected: 'Date',
        });
        return undefined;
      }
    } else {
      if (!(input instanceof Date)) {
        ctx.addIssue({
          code: 'invalid_type',
          message: `Expected Date, received ${typeOf(input)}`,
          received: typeOf(input),
          expected: 'Date',
        });
        return undefined;
      }
      value = input;
    }

    if (isNaN(value.getTime())) {
      ctx.addIssue({
        code: 'invalid_date',
        message: 'Invalid date',
      });
      return undefined;
    }

    for (const check of this._checks) {
      switch (check.kind) {
        case 'min':
          if (value < check.value) {
            ctx.addIssue({
              code: 'too_small',
              message: check.message ?? `Date must be after ${check.value.toISOString()}`,
              expected: check.value,
              received: value,
            });
          }
          break;
        case 'max':
          if (value > check.value) {
            ctx.addIssue({
              code: 'too_big',
              message: check.message ?? `Date must be before ${check.value.toISOString()}`,
              expected: check.value,
              received: value,
            });
          }
          break;
        case 'past':
          if (value >= new Date()) {
            ctx.addIssue({
              code: 'invalid_date',
              message: check.message ?? 'Date must be in the past',
            });
          }
          break;
        case 'future':
          if (value <= new Date()) {
            ctx.addIssue({
              code: 'invalid_date',
              message: check.message ?? 'Date must be in the future',
            });
          }
          break;
      }
    }

    return ctx.issues.length > 0 ? undefined : value;
  }

  private _addCheck(check: DateCheck): this {
    const clone = this._clone();
    clone._checks = [...this._checks, check];
    return clone;
  }

  min(value: Date, message?: string): this {
    return this._addCheck({ kind: 'min', value, message });
  }

  max(value: Date, message?: string): this {
    return this._addCheck({ kind: 'max', value, message });
  }

  past(message?: string): this {
    return this._addCheck({ kind: 'past', message });
  }

  future(message?: string): this {
    return this._addCheck({ kind: 'future', message });
  }

  describe_schema(): SchemaDescription {
    return { type: 'date', coerce: this._coerce };
  }

  protected _clone(): this {
    const clone = super._clone() as this;
    clone._checks = [...this._checks];
    return clone;
  }
}

// ---------------------------------------------------------------------------
// BigIntSchema
// ---------------------------------------------------------------------------

type BigIntCheck =
  | { kind: 'min'; value: bigint; message?: string }
  | { kind: 'max'; value: bigint; message?: string };

export class BigIntSchema extends Schema<bigint> {
  private _checks: BigIntCheck[] = [];
  private _coerce: boolean;

  constructor(coerce = false) {
    super();
    this._coerce = coerce;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    let value: bigint;

    if (this._coerce) {
      try {
        value = BigInt(input as string | number | bigint | boolean);
      } catch {
        ctx.addIssue({
          code: 'invalid_type',
          message: `Cannot coerce ${typeOf(input)} to BigInt`,
          received: typeOf(input),
          expected: 'bigint',
        });
        return undefined;
      }
    } else {
      if (typeof input !== 'bigint') {
        ctx.addIssue({
          code: 'invalid_type',
          message: `Expected bigint, received ${typeOf(input)}`,
          received: typeOf(input),
          expected: 'bigint',
        });
        return undefined;
      }
      value = input;
    }

    for (const check of this._checks) {
      switch (check.kind) {
        case 'min':
          if (value < check.value) {
            ctx.addIssue({
              code: 'too_small',
              message: check.message ?? `BigInt must be at least ${check.value}`,
              expected: check.value,
              received: value,
            });
          }
          break;
        case 'max':
          if (value > check.value) {
            ctx.addIssue({
              code: 'too_big',
              message: check.message ?? `BigInt must be at most ${check.value}`,
              expected: check.value,
              received: value,
            });
          }
          break;
      }
    }

    return ctx.issues.length > 0 ? undefined : value;
  }

  private _addCheck(check: BigIntCheck): this {
    const clone = this._clone();
    clone._checks = [...this._checks, check];
    return clone;
  }

  min(value: bigint, message?: string): this {
    return this._addCheck({ kind: 'min', value, message });
  }

  max(value: bigint, message?: string): this {
    return this._addCheck({ kind: 'max', value, message });
  }

  describe_schema(): SchemaDescription {
    return { type: 'bigint', coerce: this._coerce };
  }

  protected _clone(): this {
    const clone = super._clone() as this;
    clone._checks = [...this._checks];
    return clone;
  }
}

// ---------------------------------------------------------------------------
// LiteralSchema
// ---------------------------------------------------------------------------

export type Primitive = string | number | boolean | bigint | null | undefined;

export class LiteralSchema<T extends Primitive> extends Schema<T> {
  private _value: T;

  constructor(value: T) {
    super();
    this._value = value;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    if (input !== this._value) {
      ctx.addIssue({
        code: 'invalid_literal',
        message: `Expected literal ${String(this._value)}, received ${String(input)}`,
        expected: this._value,
        received: input,
      });
      return undefined;
    }
    return input;
  }

  describe_schema(): SchemaDescription {
    return { type: 'literal', value: this._value };
  }
}

// ---------------------------------------------------------------------------
// EnumSchema
// ---------------------------------------------------------------------------

export class EnumSchema<T extends string> extends Schema<T> {
  readonly values: readonly T[];
  // Enum-like object for `.enum.VALUE` access
  readonly enum: Record<T, T>;

  constructor(values: readonly T[]) {
    super();
    this.values = values;
    this.enum = Object.fromEntries(values.map((v) => [v, v])) as Record<T, T>;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    if (!this.values.includes(input as T)) {
      ctx.addIssue({
        code: 'invalid_enum_value',
        message: `Expected one of [${this.values.join(', ')}], received "${String(input)}"`,
        expected: this.values,
        received: input,
      });
      return undefined;
    }
    return input;
  }

  describe_schema(): SchemaDescription {
    return { type: 'enum', values: [...this.values] };
  }

  /** Exclude specific values from the enum */
  exclude<Excluded extends T>(
    excluded: readonly Excluded[]
  ): EnumSchema<Exclude<T, Excluded>> {
    return new EnumSchema(
      this.values.filter((v) => !excluded.includes(v as unknown as Excluded)) as Exclude<
        T,
        Excluded
      >[]
    );
  }

  /** Extract specific values into a new enum */
  extract<Included extends T>(
    included: readonly Included[]
  ): EnumSchema<Included> {
    return new EnumSchema(
      this.values.filter((v) => included.includes(v as unknown as Included)) as Included[]
    );
  }
}

// ---------------------------------------------------------------------------
// NullableSchema
// ---------------------------------------------------------------------------

export class NullableSchema<T> extends Schema<T | null> {
  private _inner: Schema<T>;

  constructor(inner: Schema<T>) {
    super();
    this._inner = inner;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    if (input === null) return null;
    return this._inner._parse(input, ctx);
  }

  unwrap(): Schema<T> {
    return this._inner;
  }

  describe_schema(): SchemaDescription {
    return { ...this._inner.describe_schema(), nullable: true };
  }
}

// ---------------------------------------------------------------------------
// OptionalSchema
// ---------------------------------------------------------------------------

export class OptionalSchema<T> extends Schema<T | undefined> {
  private _inner: Schema<T>;

  constructor(inner: Schema<T>) {
    super();
    this._inner = inner;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    if (input === undefined) return undefined;
    return this._inner._parse(input, ctx);
  }

  unwrap(): Schema<T> {
    return this._inner;
  }

  describe_schema(): SchemaDescription {
    return { ...this._inner.describe_schema(), optional: true };
  }
}
