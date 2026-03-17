/**
 * Core schema infrastructure for @stardust/validation
 * Base classes, error types, and validation context
 */

// ---------------------------------------------------------------------------
// Validation Issue
// ---------------------------------------------------------------------------

export type IssueCode =
  | 'invalid_type'
  | 'invalid_value'
  | 'too_small'
  | 'too_big'
  | 'invalid_string'
  | 'invalid_date'
  | 'not_finite'
  | 'not_multiple_of'
  | 'invalid_union'
  | 'invalid_intersection'
  | 'unrecognized_keys'
  | 'invalid_literal'
  | 'invalid_enum_value'
  | 'custom';

export interface ValidationIssue {
  path: (string | number)[];
  message: string;
  code: IssueCode;
  received?: unknown;
  expected?: unknown;
}

// ---------------------------------------------------------------------------
// Validation Error
// ---------------------------------------------------------------------------

export class ValidationError extends Error {
  readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[]) {
    const message = issues
      .map((i) => {
        const path = i.path.length > 0 ? i.path.join('.') + ': ' : '';
        return `${path}${i.message}`;
      })
      .join('; ');
    super(message);
    this.name = 'ValidationError';
    this.issues = issues;
    // Restore prototype chain in transpiled environments
    Object.setPrototypeOf(this, new.target.prototype);
  }

  /** Returns the first issue message for quick display */
  get firstMessage(): string {
    return this.issues[0]?.message ?? 'Validation failed';
  }

  /** Returns issues grouped by dot-joined path */
  groupByPath(): Record<string, ValidationIssue[]> {
    const result: Record<string, ValidationIssue[]> = {};
    for (const issue of this.issues) {
      const key = issue.path.join('.') || '__root__';
      if (!result[key]) result[key] = [];
      result[key]!.push(issue);
    }
    return result;
  }

  /** Flatten to a simple path→message map (first message per path) */
  flatten(): Record<string, string> {
    const grouped = this.groupByPath();
    const result: Record<string, string> = {};
    for (const [path, issues] of Object.entries(grouped)) {
      result[path] = issues[0]?.message ?? 'Invalid';
    }
    return result;
  }
}

// ---------------------------------------------------------------------------
// Validation Context
// ---------------------------------------------------------------------------

export interface ValidationContext {
  path: (string | number)[];
  issues: ValidationIssue[];
  parent?: unknown;
  /** Add an issue to the current context */
  addIssue(issue: Omit<ValidationIssue, 'path'> & { path?: (string | number)[] }): void;
  /** Create a child context for a nested path segment */
  child(key: string | number): ValidationContext;
}

export function createContext(
  path: (string | number)[] = [],
  issues: ValidationIssue[] = [],
  parent?: unknown
): ValidationContext {
  return {
    path,
    issues,
    parent,
    addIssue(issue) {
      issues.push({
        path: issue.path ?? [...path],
        message: issue.message,
        code: issue.code,
        received: issue.received,
        expected: issue.expected,
      });
    },
    child(key) {
      return createContext([...path, key], issues, parent);
    },
  };
}

// ---------------------------------------------------------------------------
// Parse results
// ---------------------------------------------------------------------------

export type ParseSuccess<T> = { success: true; data: T };
export type ParseFailure = { success: false; error: ValidationError };
export type ParseResult<T> = ParseSuccess<T> | ParseFailure;

// ---------------------------------------------------------------------------
// Schema base class
// ---------------------------------------------------------------------------

export type SchemaDescription = {
  type: string;
  nullable?: boolean;
  optional?: boolean;
  [key: string]: unknown;
};

export abstract class Schema<Output, Input = Output> {
  // Phantom type fields — never assigned at runtime, only used for type inference
  readonly _output!: Output;
  readonly _input!: Input;

  protected _description?: string;
  protected _meta: Record<string, unknown> = {};

  /**
   * Parse input and return Output or throw ValidationError
   */
  parse(input: unknown): Output {
    const ctx = createContext();
    const result = this._parse(input, ctx);
    if (ctx.issues.length > 0) {
      throw new ValidationError(ctx.issues);
    }
    return result as Output;
  }

  /**
   * Parse input without throwing — returns ParseResult
   */
  safeParse(input: unknown): ParseResult<Output> {
    const ctx = createContext();
    const result = this._parse(input, ctx);
    if (ctx.issues.length > 0) {
      return { success: false, error: new ValidationError(ctx.issues) };
    }
    return { success: true, data: result as Output };
  }

  /**
   * Returns true if input is valid
   */
  validate(input: unknown): boolean {
    return this.safeParse(input).success;
  }

  /**
   * Internal parse — subclasses implement this.
   * Should write issues to ctx.issues and return the (possibly transformed) value.
   * Returns undefined when validation fails.
   */
  abstract _parse(input: unknown, ctx: ValidationContext): unknown;

  /**
   * Attach a human-readable description
   */
  describe(description: string): this {
    const clone = this._clone();
    clone._description = description;
    return clone;
  }

  /**
   * Attach arbitrary metadata
   */
  meta(data: Record<string, unknown>): this {
    const clone = this._clone();
    clone._meta = { ...this._meta, ...data };
    return clone;
  }

  /**
   * Describe this schema's shape (for tooling / documentation)
   */
  abstract describe_schema(): SchemaDescription;

  /**
   * Produce a shallow clone of this schema so method chaining returns new instances
   */
  protected _clone(): this {
    const clone = Object.create(Object.getPrototypeOf(this)) as this;
    Object.assign(clone, this);
    // Deep-copy arrays/objects that are mutated by chainable methods
    clone._meta = { ...this._meta };
    return clone;
  }

  // -------------------------------------------------------------------------
  // Universal chainable decorators — defined here so all schemas have them
  // -------------------------------------------------------------------------

  /** Add a custom refinement predicate */
  refine<RefinedOutput extends Output>(
    predicate: (value: Output) => value is RefinedOutput,
    message?: string | ((val: Output) => string)
  ): RefinedSchema<RefinedOutput, Input>;
  refine(
    predicate: (value: Output) => unknown,
    message?: string | ((val: Output) => string)
  ): RefinedSchema<Output, Input>;
  refine(
    predicate: (value: Output) => unknown,
    message: string | ((val: Output) => string) = 'Invalid value'
  ): RefinedSchema<Output, Input> {
    return new RefinedSchema<Output, Input>(this as unknown as Schema<Output, Input>, [
      { predicate, message, kind: 'refine' },
    ]);
  }

  /** Advanced refinement with full context access */
  superRefine(
    fn: (value: Output, ctx: ValidationContext) => void
  ): RefinedSchema<Output, Input> {
    return new RefinedSchema<Output, Input>(this as unknown as Schema<Output, Input>, [
      { fn, kind: 'superRefine' },
    ]);
  }

  /** Transform output value */
  transform<NewOutput>(
    fn: (value: Output, ctx: ValidationContext) => NewOutput
  ): TransformSchema<NewOutput, Input> {
    return new TransformSchema<NewOutput, Input>(
      this as unknown as Schema<Output, Input>,
      fn as (value: unknown, ctx: ValidationContext) => NewOutput
    );
  }

  /** Provide a default value when input is undefined */
  default(value: Output | (() => Output)): DefaultSchema<Output, Input> {
    return new DefaultSchema<Output, Input>(
      this as unknown as Schema<Output, Input>,
      value
    );
  }

  /** Provide a fallback when parsing fails */
  catch(value: Output | ((err: ValidationError) => Output)): CatchSchema<Output, Input> {
    return new CatchSchema<Output, Input>(
      this as unknown as Schema<Output, Input>,
      value
    );
  }

  /** Transform input before validation */
  preprocess<NewInput>(
    fn: (input: NewInput) => unknown
  ): PreprocessSchema<Output, NewInput> {
    return new PreprocessSchema<Output, NewInput>(
      this as unknown as Schema<Output, Input>,
      fn as (input: unknown) => unknown
    );
  }

  /** Brand the output type */
  brand<B extends string | symbol>(brand?: B): BrandedSchema<Output, B, Input> {
    return new BrandedSchema<Output, B, Input>(
      this as unknown as Schema<Output, Input>,
      brand
    );
  }

  /** Pipe into another schema */
  pipe<NewOutput>(schema: Schema<NewOutput, Output>): PipeSchema<NewOutput, Input> {
    return new PipeSchema<NewOutput, Input>(
      this as unknown as Schema<Output, Input>,
      schema as unknown as Schema<NewOutput, unknown>
    );
  }
}

// ---------------------------------------------------------------------------
// Refinement check types
// ---------------------------------------------------------------------------

type RefineCheck<T> =
  | { kind: 'refine'; predicate: (v: T) => unknown; message: string | ((v: T) => string) }
  | { kind: 'superRefine'; fn: (v: T, ctx: ValidationContext) => void };

// ---------------------------------------------------------------------------
// RefinedSchema
// ---------------------------------------------------------------------------

export class RefinedSchema<Output, Input = Output> extends Schema<Output, Input> {
  private _inner: Schema<Output, Input>;
  private _checks: RefineCheck<Output>[];

  constructor(inner: Schema<Output, Input>, checks: RefineCheck<Output>[]) {
    super();
    this._inner = inner;
    this._checks = checks;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    const result = this._inner._parse(input, ctx);
    if (ctx.issues.length > 0) return undefined;

    for (const check of this._checks) {
      if (check.kind === 'refine') {
        const ok = check.predicate(result as Output);
        if (!ok) {
          const msg =
            typeof check.message === 'function'
              ? check.message(result as Output)
              : check.message;
          ctx.addIssue({ code: 'custom', message: msg });
          return undefined;
        }
      } else {
        check.fn(result as Output, ctx);
      }
    }
    return result;
  }

  refine(
    predicate: (value: Output) => unknown,
    message: string | ((val: Output) => string) = 'Invalid value'
  ): RefinedSchema<Output, Input> {
    return new RefinedSchema<Output, Input>(this._inner, [
      ...this._checks,
      { kind: 'refine', predicate, message },
    ]);
  }

  superRefine(fn: (value: Output, ctx: ValidationContext) => void): RefinedSchema<Output, Input> {
    return new RefinedSchema<Output, Input>(this._inner, [
      ...this._checks,
      { kind: 'superRefine', fn },
    ]);
  }

  describe_schema(): SchemaDescription {
    return this._inner.describe_schema();
  }

  protected _clone(): this {
    const clone = super._clone() as this;
    clone._checks = [...this._checks];
    return clone;
  }
}

// ---------------------------------------------------------------------------
// TransformSchema
// ---------------------------------------------------------------------------

export class TransformSchema<Output, Input = unknown> extends Schema<Output, Input> {
  private _inner: Schema<unknown, Input>;
  private _fn: (value: unknown, ctx: ValidationContext) => Output;

  constructor(
    inner: Schema<unknown, Input>,
    fn: (value: unknown, ctx: ValidationContext) => Output
  ) {
    super();
    this._inner = inner;
    this._fn = fn;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    const result = this._inner._parse(input, ctx);
    if (ctx.issues.length > 0) return undefined;
    try {
      return this._fn(result, ctx);
    } catch (e) {
      ctx.addIssue({
        code: 'custom',
        message: e instanceof Error ? e.message : String(e),
      });
      return undefined;
    }
  }

  describe_schema(): SchemaDescription {
    return { ...this._inner.describe_schema(), transformed: true };
  }
}

// ---------------------------------------------------------------------------
// DefaultSchema
// ---------------------------------------------------------------------------

export class DefaultSchema<Output, Input = Output> extends Schema<Output, Input | undefined> {
  private _inner: Schema<Output, Input>;
  private _default: Output | (() => Output);

  constructor(inner: Schema<Output, Input>, defaultValue: Output | (() => Output)) {
    super();
    this._inner = inner;
    this._default = defaultValue;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    if (input === undefined) {
      return typeof this._default === 'function'
        ? (this._default as () => Output)()
        : this._default;
    }
    return this._inner._parse(input, ctx);
  }

  describe_schema(): SchemaDescription {
    return { ...this._inner.describe_schema(), hasDefault: true };
  }
}

// ---------------------------------------------------------------------------
// CatchSchema
// ---------------------------------------------------------------------------

export class CatchSchema<Output, Input = Output> extends Schema<Output, Input> {
  private _inner: Schema<Output, Input>;
  private _fallback: Output | ((err: ValidationError) => Output);

  constructor(
    inner: Schema<Output, Input>,
    fallback: Output | ((err: ValidationError) => Output)
  ) {
    super();
    this._inner = inner;
    this._fallback = fallback;
  }

  _parse(input: unknown, _ctx: ValidationContext): unknown {
    const innerCtx = createContext();
    const result = this._inner._parse(input, innerCtx);
    if (innerCtx.issues.length > 0) {
      const err = new ValidationError(innerCtx.issues);
      return typeof this._fallback === 'function'
        ? (this._fallback as (e: ValidationError) => Output)(err)
        : this._fallback;
    }
    return result;
  }

  describe_schema(): SchemaDescription {
    return { ...this._inner.describe_schema(), hasCatch: true };
  }
}

// ---------------------------------------------------------------------------
// PreprocessSchema
// ---------------------------------------------------------------------------

export class PreprocessSchema<Output, Input = unknown> extends Schema<Output, Input> {
  private _inner: Schema<Output, unknown>;
  private _fn: (input: unknown) => unknown;

  constructor(inner: Schema<Output, unknown>, fn: (input: unknown) => unknown) {
    super();
    this._inner = inner;
    this._fn = fn;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    let preprocessed: unknown;
    try {
      preprocessed = this._fn(input);
    } catch (e) {
      ctx.addIssue({
        code: 'custom',
        message: e instanceof Error ? e.message : 'Preprocessing failed',
      });
      return undefined;
    }
    return this._inner._parse(preprocessed, ctx);
  }

  describe_schema(): SchemaDescription {
    return { ...this._inner.describe_schema(), preprocessed: true };
  }
}

// ---------------------------------------------------------------------------
// BrandedSchema
// ---------------------------------------------------------------------------

export type Branded<T, B extends string | symbol> = T & { readonly __brand: B };

export class BrandedSchema<
  Output,
  B extends string | symbol,
  Input = Output,
> extends Schema<Branded<Output, B>, Input> {
  private _inner: Schema<Output, Input>;
  private _brand?: B;

  constructor(inner: Schema<Output, Input>, brand?: B) {
    super();
    this._inner = inner;
    this._brand = brand;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    // At runtime, branding is a no-op — types carry the brand
    return this._inner._parse(input, ctx);
  }

  describe_schema(): SchemaDescription {
    return { ...this._inner.describe_schema(), brand: this._brand ? String(this._brand) : true };
  }
}

// ---------------------------------------------------------------------------
// PipeSchema
// ---------------------------------------------------------------------------

export class PipeSchema<Output, Input = unknown> extends Schema<Output, Input> {
  private _first: Schema<unknown, Input>;
  private _second: Schema<Output, unknown>;

  constructor(first: Schema<unknown, Input>, second: Schema<Output, unknown>) {
    super();
    this._first = first;
    this._second = second;
  }

  _parse(input: unknown, ctx: ValidationContext): unknown {
    const firstResult = this._first._parse(input, ctx);
    if (ctx.issues.length > 0) return undefined;
    return this._second._parse(firstResult, ctx);
  }

  describe_schema(): SchemaDescription {
    return {
      type: 'pipe',
      from: this._first.describe_schema(),
      to: this._second.describe_schema(),
    };
  }
}
