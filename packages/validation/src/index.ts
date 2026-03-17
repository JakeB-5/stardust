/**
 * @stardust/validation
 * Schema validation and data transformation library
 */

// Core schema infrastructure
export {
  Schema,
  ValidationError,
  ValidationIssue,
  ValidationContext,
  IssueCode,
  ParseResult,
  ParseSuccess,
  ParseFailure,
  SchemaDescription,
  createContext,
  RefinedSchema,
  TransformSchema,
  DefaultSchema,
  CatchSchema,
  PreprocessSchema,
  BrandedSchema,
  PipeSchema,
  type Branded,
} from './schema.js';

// Primitives
export {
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

// Composites
export {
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
  type ObjectOutput,
  type TupleSchemas,
  type TupleOutput,
  type UnionSchemas,
  type UnionOutput,
} from './composites.js';

// Special
export {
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

// Type inference
export {
  type Infer,
  type Input,
  type Output,
  type DeepPartial,
  type DeepRequired,
  type Flatten,
} from './infer.js';

// Builder utilities and s namespace
export {
  s,
  coerce,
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
  type SNamespace,
} from './utils.js';

// Default export: the s namespace
export { s as default } from './utils.js';
