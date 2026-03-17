/**
 * Special schema types for @stardust/validation
 * Any, Unknown, Never, Void, Lazy, Pipeline, Custom, InstanceOf
 */

import {
  Schema,
  ValidationContext,
  SchemaDescription,
} from './schema.js';

// ---------------------------------------------------------------------------
// AnySchema
// ---------------------------------------------------------------------------

export class AnySchema extends Schema<unknown> {
  _parse(input: unknown, _ctx: ValidationContext): unknown {
    return input;
  }

  describe_schema(): SchemaDescription {
    return { type: 'any' };
  }
}

// ---------------------------------------------------------------------------
// UnknownSchema
// ---------------------------------------------------------------------------

export class UnknownSchema extends Schema<unknown> {
  _parse(input: unknown, _ctx: ValidationContext): unknown {
    return input;
  }

  describe_schema(): SchemaDescription {
    return { type: 'unknown' };
  }
}

// ---------------------------------------------------------------------------
// NeverSchema
// ---------------------------------------------------------------------------

export class NeverSchema extends Schema<never> {
  _parse(input: unknown, ctx: ValidationContext): unknown {
    ctx.addIssue({
      code: 'custom',
      message: 'This schema never accepts any value',
      received: input,
    });
    return undefined;
  }

  describe_schema(): SchemaDescription {
    return { type: 'never' };
  }
}

// ---------------------------------------------------------------------------
// VoidSchema
// ---------------------------------------------------------------------------

export class VoidSchema extends Schema<void> {
  _parse(input: unknown, ctx: ValidationContext): unknown {
    if (input !== undefined) {
      ctx.addIssue({
        code: 'invalid_type',
        message: `Expected void (undefined), received ${typeof input}`,
        received: typeof input,
        expected: 'undefined',
      });
      return undefined;
    }
    return undefined;
  }

  describe_schema(): SchemaDescription {
    return { type: 'void' };
  }
}

// ---------------------------------------------------------------------------
// NullSchema
// ---------------------------------------------------------------------------

export class NullSchema extends Schema<null> {
  _parse(input: unknown, ctx: ValidationContext): unknown {
    if (input !== null) {
      ctx.addIssue({
        code: 'invalid_type',
        message: `Expected null, received ${typeof input}`,
        received: typeof input,
        expected: 'null',
      });
      return undefined;
    }
    return null;
  }

  describe_schema(): SchemaDescription {
    return { type: 'null' };
  }
}

// ---------------------------------------------------------------------------
// UndefinedSchema
// ---------------------------------------------------------------------------

export class UndefinedSchema extends Schema<undefined> {
  _parse(input: unknown, ctx: ValidationContext): unknown {
    if (input !== undefined) {
      ctx.addIssue({
        code: 'invalid_type',
        message: `Expected undefined, received ${typeof input}`,
        received: typeof input,
        expected: 'undefined',
      });
      return undefined;
    }
    return undefined;
  }

  describe_schema(): SchemaDescription {
    return { type: 'undefined' };
  }
}

// ---------------------------------------------------------------------------
// LazySchema
// ---------------------------------------------------------------------------

export class LazySchema<T> extends Schema<T> {
  private _getter: () => Schema<T>;
  private _resolved?: Schema<T>;

  constructor(getter: () => Schema<T>) {
    super();
    this._getter = getter;
  }

  private _resolve(): Schema<T> {
    if (!this._resolved) {
      this._resolved = this._getter();
    }
    return this._resolved;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    return this._resolve()._parse(input, ctx);
  }

  describe_schema(): SchemaDescription {
    return { type: 'lazy' };
  }
}

// ---------------------------------------------------------------------------
// PipelineSchema
// ---------------------------------------------------------------------------

export class PipelineSchema<T> extends Schema<T> {
  private _stages: Schema<unknown>[];

  constructor(stages: Schema<unknown>[]) {
    super();
    this._stages = stages;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    let value: unknown = input;
    for (const stage of this._stages) {
      value = stage._parse(value, ctx);
      if (ctx.issues.length > 0) return undefined;
    }
    return value;
  }

  /** Add a stage to the pipeline */
  pipe<Next>(schema: Schema<Next>): PipelineSchema<Next> {
    return new PipelineSchema<Next>([...this._stages, schema as Schema<unknown>]);
  }

  describe_schema(): SchemaDescription {
    return {
      type: 'pipeline',
      stages: this._stages.map((s) => s.describe_schema()),
    };
  }
}

// ---------------------------------------------------------------------------
// CustomSchema
// ---------------------------------------------------------------------------

export type CustomValidator<T> = (
  input: unknown,
  ctx: ValidationContext
) => input is T;

export class CustomSchema<T> extends Schema<T> {
  private _validator: (input: unknown, ctx: ValidationContext) => boolean | void;
  private _typeName: string;

  constructor(
    validator: (input: unknown, ctx: ValidationContext) => boolean | void,
    typeName = 'custom'
  ) {
    super();
    this._validator = validator;
    this._typeName = typeName;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    const result = this._validator(input, ctx);
    // If validator returns explicit false, add a generic issue (unless issues already added)
    if (result === false && ctx.issues.length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Custom validation failed',
        received: input,
      });
      return undefined;
    }
    if (ctx.issues.length > 0) return undefined;
    return input;
  }

  describe_schema(): SchemaDescription {
    return { type: 'custom', typeName: this._typeName };
  }
}

// ---------------------------------------------------------------------------
// InstanceOfSchema
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Constructor<T> = new (...args: any[]) => T;

export class InstanceOfSchema<T> extends Schema<T> {
  private _constructor: Constructor<T>;

  constructor(ctor: Constructor<T>) {
    super();
    this._constructor = ctor;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    if (!(input instanceof this._constructor)) {
      ctx.addIssue({
        code: 'invalid_type',
        message: `Expected instance of ${this._constructor.name}, received ${
          input === null
            ? 'null'
            : Array.isArray(input)
              ? 'array'
              : typeof input === 'object' && input !== null
                ? (input as object).constructor?.name ?? 'object'
                : typeof input
        }`,
        received: typeof input,
        expected: this._constructor.name,
      });
      return undefined;
    }
    return input;
  }

  describe_schema(): SchemaDescription {
    return { type: 'instanceof', class: this._constructor.name };
  }
}

// ---------------------------------------------------------------------------
// PromiseSchema
// ---------------------------------------------------------------------------

export class PromiseSchema<T> extends Schema<Promise<T>> {
  private _inner: Schema<T>;

  constructor(inner: Schema<T>) {
    super();
    this._inner = inner;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    if (!(input instanceof Promise)) {
      ctx.addIssue({
        code: 'invalid_type',
        message: `Expected Promise, received ${typeof input}`,
        received: typeof input,
        expected: 'Promise',
      });
      return undefined;
    }
    // Return a promise that validates when resolved
    return input.then((val) => this._inner.parse(val));
  }

  describe_schema(): SchemaDescription {
    return { type: 'promise', inner: this._inner.describe_schema() };
  }
}
