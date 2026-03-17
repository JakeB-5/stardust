/**
 * Builder/factory utilities for @stardust/validation
 * The `s` namespace with all shorthand constructors
 */

import {
  StringSchema,
  NumberSchema,
  BooleanSchema,
  DateSchema,
  BigIntSchema,
  LiteralSchema,
  EnumSchema,
  NullableSchema,
  OptionalSchema,
  type Primitive,
} from './primitives.js';

import {
  ObjectSchema,
  ArraySchema,
  TupleSchema,
  UnionSchema,
  DiscriminatedUnionSchema,
  IntersectionSchema,
  RecordSchema,
  MapSchema,
  SetSchema,
  type ObjectShape,
  type TupleSchemas,
  type UnionSchemas,
} from './composites.js';

import {
  AnySchema,
  UnknownSchema,
  NeverSchema,
  VoidSchema,
  NullSchema,
  UndefinedSchema,
  LazySchema,
  PipelineSchema,
  CustomSchema,
  InstanceOfSchema,
  PromiseSchema,
  type Constructor,
} from './special.js';

import { Schema, PreprocessSchema } from './schema.js';

// ---------------------------------------------------------------------------
// Primitive builders
// ---------------------------------------------------------------------------

/** Create a string schema */
function string(): StringSchema {
  return new StringSchema();
}

/** Create a number schema */
function number(): NumberSchema {
  return new NumberSchema();
}

/** Create a boolean schema */
function boolean(): BooleanSchema {
  return new BooleanSchema();
}

/** Create a Date schema */
function date(): DateSchema {
  return new DateSchema();
}

/** Create a bigint schema */
function bigint(): BigIntSchema {
  return new BigIntSchema();
}

/** Create a literal schema for a specific value */
function literal<T extends Primitive>(value: T): LiteralSchema<T> {
  return new LiteralSchema(value);
}

/** Create an enum schema from an array of string values */
function enumType<T extends string>(values: readonly T[]): EnumSchema<T> {
  return new EnumSchema(values);
}

// ---------------------------------------------------------------------------
// Wrapper builders
// ---------------------------------------------------------------------------

/** Make a schema nullable (allows null) */
function nullable<T>(schema: Schema<T>): NullableSchema<T> {
  return new NullableSchema(schema);
}

/** Make a schema optional (allows undefined) */
function optional<T>(schema: Schema<T>): OptionalSchema<T> {
  return new OptionalSchema(schema);
}

// ---------------------------------------------------------------------------
// Composite builders
// ---------------------------------------------------------------------------

/** Create an object schema */
function object<T extends ObjectShape>(shape: T): ObjectSchema<T> {
  return new ObjectSchema(shape);
}

/** Create an array schema */
function array<T>(element: Schema<T>): ArraySchema<T> {
  return new ArraySchema(element);
}

/** Create a tuple schema */
function tuple<T extends TupleSchemas>(items: T): TupleSchema<T> {
  return new TupleSchema(items);
}

/** Create a union schema */
function union<T extends UnionSchemas>(options: T): UnionSchema<T> {
  return new UnionSchema(options);
}

/**
 * Create a discriminated union schema.
 * All options must be ObjectSchema instances with a literal discriminator field.
 */
function discriminatedUnion<Disc extends string, T extends ObjectShape>(
  discriminator: Disc,
  options: ObjectSchema<T>[]
): DiscriminatedUnionSchema<Disc, T> {
  const map = new Map<string | number | boolean, ObjectSchema<T>>();
  for (const option of options) {
    const discSchema = option.shape[discriminator];
    if (!discSchema) {
      throw new Error(
        `Discriminated union option missing field "${discriminator}"`
      );
    }
    // Try to parse the discriminator key from a LiteralSchema
    const desc = discSchema.describe_schema();
    if (desc['value'] !== undefined) {
      map.set(desc['value'] as string | number | boolean, option);
    } else if (desc['values'] !== undefined) {
      // EnumSchema — map each value
      for (const val of desc['values'] as (string | number | boolean)[]) {
        map.set(val, option);
      }
    }
  }
  return new DiscriminatedUnionSchema(discriminator, options, map);
}

/** Create an intersection schema (A & B) */
function intersection<A, B>(
  left: Schema<A>,
  right: Schema<B>
): IntersectionSchema<A, B> {
  return new IntersectionSchema(left, right);
}

/** Create a record schema */
function record<K extends string, V>(
  key: Schema<K>,
  value: Schema<V>
): RecordSchema<K, V>;
function record<V>(value: Schema<V>): RecordSchema<string, V>;
function record<K extends string, V>(
  keyOrValue: Schema<K> | Schema<V>,
  value?: Schema<V>
): RecordSchema<K, V> | RecordSchema<string, V> {
  if (value === undefined) {
    // record(valueSchema) — key defaults to string
    return new RecordSchema<string, V>(new StringSchema() as unknown as Schema<string>, keyOrValue as Schema<V>);
  }
  return new RecordSchema(keyOrValue as Schema<K>, value);
}

/** Create a Map schema */
function map<K, V>(key: Schema<K>, value: Schema<V>): MapSchema<K, V> {
  return new MapSchema(key, value);
}

/** Create a Set schema */
function set<T>(element: Schema<T>): SetSchema<T> {
  return new SetSchema(element);
}

// ---------------------------------------------------------------------------
// Special builders
// ---------------------------------------------------------------------------

/** Accept any value */
function any(): AnySchema {
  return new AnySchema();
}

/** Accept any value as unknown */
function unknown(): UnknownSchema {
  return new UnknownSchema();
}

/** Always fail */
function never(): NeverSchema {
  return new NeverSchema();
}

/** Accept void (undefined) */
function voidType(): VoidSchema {
  return new VoidSchema();
}

/** Accept null */
function nullType(): NullSchema {
  return new NullSchema();
}

/** Accept undefined */
function undefinedType(): UndefinedSchema {
  return new UndefinedSchema();
}

/** Create a lazy (recursive) schema */
function lazy<T>(getter: () => Schema<T>): LazySchema<T> {
  return new LazySchema(getter);
}

/** Create a pipeline schema starting from the given schema */
function pipeline<T>(schema: Schema<T>): PipelineSchema<T> {
  return new PipelineSchema<T>([schema as Schema<unknown>]);
}

/** Create a custom validation schema */
function custom<T>(
  validator: (input: unknown, ctx: import('./schema.js').ValidationContext) => boolean | void,
  typeName?: string
): CustomSchema<T> {
  return new CustomSchema<T>(validator, typeName);
}

/** Create an instanceof schema */
function instanceOf<T>(ctor: Constructor<T>): InstanceOfSchema<T> {
  return new InstanceOfSchema(ctor);
}

/** Create a promise schema */
function promise<T>(inner: Schema<T>): PromiseSchema<T> {
  return new PromiseSchema(inner);
}

/** Preprocess input before passing to a schema */
function preprocess<T, Input = unknown>(
  fn: (input: Input) => unknown,
  schema: Schema<T>
): PreprocessSchema<T, Input> {
  return new PreprocessSchema<T, Input>(schema, fn as (input: unknown) => unknown);
}

// ---------------------------------------------------------------------------
// Coerce namespace
// ---------------------------------------------------------------------------

const coerce = {
  /** Coerce input to string */
  string(): StringSchema {
    return new StringSchema(true);
  },

  /** Coerce input to number */
  number(): NumberSchema {
    return new NumberSchema(true);
  },

  /** Coerce input to boolean */
  boolean(): BooleanSchema {
    return new BooleanSchema(true);
  },

  /** Coerce input to Date */
  date(): DateSchema {
    return new DateSchema(true);
  },

  /** Coerce input to bigint */
  bigint(): BigIntSchema {
    return new BigIntSchema(true);
  },
};

// ---------------------------------------------------------------------------
// s namespace — the main public API
// ---------------------------------------------------------------------------

export const s = {
  // Primitives
  string,
  number,
  boolean,
  date,
  bigint,
  literal,
  enum: enumType,

  // Wrappers
  nullable,
  optional,

  // Composites
  object,
  array,
  tuple,
  union,
  discriminatedUnion,
  intersection,
  record,
  map,
  set,

  // Special
  any,
  unknown,
  never,
  void: voidType,
  null: nullType,
  undefined: undefinedType,
  lazy,
  pipeline,
  custom,
  instanceOf,
  promise,
  preprocess,

  // Coerce
  coerce,
};

export type SNamespace = typeof s;

// Also export individual builders for named imports
export {
  string,
  number,
  boolean,
  date,
  bigint,
  literal,
  enumType,
  nullable,
  optional,
  object,
  array,
  tuple,
  union,
  discriminatedUnion,
  intersection,
  record,
  map,
  set,
  any,
  unknown,
  never,
  voidType,
  nullType,
  undefinedType,
  lazy,
  pipeline,
  custom,
  instanceOf,
  promise,
  preprocess,
  coerce,
};
