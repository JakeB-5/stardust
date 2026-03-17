/**
 * @stardust/graphql - Type System
 *
 * Core GraphQL type classes. Implements scalar, object, input, enum,
 * union, interface, list, and non-null types with reference resolution.
 */

// ---------------------------------------------------------------------------
// Kind constants
// ---------------------------------------------------------------------------

export const TypeKind = {
  SCALAR: 'SCALAR',
  OBJECT: 'OBJECT',
  INPUT_OBJECT: 'INPUT_OBJECT',
  ENUM: 'ENUM',
  UNION: 'UNION',
  INTERFACE: 'INTERFACE',
  LIST: 'LIST',
  NON_NULL: 'NON_NULL',
} as const;

export type TypeKindValue = (typeof TypeKind)[keyof typeof TypeKind];

// ---------------------------------------------------------------------------
// Base type
// ---------------------------------------------------------------------------

export abstract class GraphQLType {
  abstract readonly kind: TypeKindValue;
  abstract readonly name: string;

  /** Returns true if this type is a named type (not List/NonNull wrapper). */
  isNamed(): boolean {
    return this.kind !== TypeKind.LIST && this.kind !== TypeKind.NON_NULL;
  }

  /** Unwrap NonNull/List wrappers, returning the innermost named type. */
  unwrap(): GraphQLNamedType {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    let t: GraphQLType = this;
    while (t.kind === TypeKind.NON_NULL || t.kind === TypeKind.LIST) {
      t = (t as GraphQLNonNull<GraphQLType> | GraphQLList<GraphQLType>).ofType;
    }
    return t as GraphQLNamedType;
  }

  toString(): string {
    return this.name;
  }
}

export type GraphQLNamedType =
  | GraphQLScalarType
  | GraphQLObjectType
  | GraphQLInputObjectType
  | GraphQLEnumType
  | GraphQLUnionType
  | GraphQLInterfaceType;

export type GraphQLOutputType =
  | GraphQLScalarType
  | GraphQLObjectType
  | GraphQLEnumType
  | GraphQLUnionType
  | GraphQLInterfaceType
  | GraphQLList<GraphQLOutputType>
  | GraphQLNonNull<GraphQLScalarType | GraphQLObjectType | GraphQLEnumType | GraphQLUnionType | GraphQLInterfaceType | GraphQLList<GraphQLOutputType>>;

export type GraphQLInputType =
  | GraphQLScalarType
  | GraphQLInputObjectType
  | GraphQLEnumType
  | GraphQLList<GraphQLInputType>
  | GraphQLNonNull<GraphQLScalarType | GraphQLInputObjectType | GraphQLEnumType | GraphQLList<GraphQLInputType>>;

// ---------------------------------------------------------------------------
// Scalar type
// ---------------------------------------------------------------------------

export interface ScalarConfig {
  description?: string;
  serialize(value: unknown): unknown;
  parseValue(value: unknown): unknown;
  parseLiteral(ast: { kind: string; value: string }): unknown;
}

export class GraphQLScalarType extends GraphQLType {
  readonly kind = TypeKind.SCALAR;
  readonly name: string;
  readonly description?: string;
  readonly serialize: (value: unknown) => unknown;
  readonly parseValue: (value: unknown) => unknown;
  readonly parseLiteral: (ast: { kind: string; value: string }) => unknown;

  constructor(name: string, config: ScalarConfig) {
    super();
    this.name = name;
    this.description = config.description;
    this.serialize = config.serialize;
    this.parseValue = config.parseValue;
    this.parseLiteral = config.parseLiteral;
  }
}

// ---------------------------------------------------------------------------
// Built-in scalars
// ---------------------------------------------------------------------------

export const GraphQLString = new GraphQLScalarType('String', {
  description: 'The `String` scalar type represents textual data.',
  serialize(v) {
    if (v === null || v === undefined) return null;
    return String(v);
  },
  parseValue(v) {
    if (typeof v !== 'string') throw new Error(`String cannot represent value: ${String(v)}`);
    return v;
  },
  parseLiteral(ast) {
    if (ast.kind !== 'StringValue') throw new Error('String literal must be a string');
    return ast.value;
  },
});

export const GraphQLInt = new GraphQLScalarType('Int', {
  description: 'The `Int` scalar type represents a signed 32-bit integer.',
  serialize(v) {
    if (v === null || v === undefined) return null;
    const n = Number(v);
    if (!Number.isInteger(n)) throw new Error(`Int cannot represent non-integer value: ${String(v)}`);
    if (n > 2147483647 || n < -2147483648) throw new Error(`Int overflow: ${n}`);
    return n;
  },
  parseValue(v) {
    const n = Number(v);
    if (!Number.isInteger(n)) throw new Error(`Int cannot represent value: ${String(v)}`);
    return n;
  },
  parseLiteral(ast) {
    if (ast.kind !== 'IntValue') throw new Error('Int literal must be an integer');
    return parseInt(ast.value, 10);
  },
});

export const GraphQLFloat = new GraphQLScalarType('Float', {
  description: 'The `Float` scalar type represents signed double-precision fractional values.',
  serialize(v) {
    if (v === null || v === undefined) return null;
    const n = Number(v);
    if (Number.isNaN(n)) throw new Error(`Float cannot represent value: ${String(v)}`);
    return n;
  },
  parseValue(v) {
    const n = Number(v);
    if (Number.isNaN(n)) throw new Error(`Float cannot represent value: ${String(v)}`);
    return n;
  },
  parseLiteral(ast) {
    if (ast.kind !== 'IntValue' && ast.kind !== 'FloatValue') throw new Error('Float literal must be numeric');
    return parseFloat(ast.value);
  },
});

export const GraphQLBoolean = new GraphQLScalarType('Boolean', {
  description: 'The `Boolean` scalar type represents `true` or `false`.',
  serialize(v) {
    if (v === null || v === undefined) return null;
    return Boolean(v);
  },
  parseValue(v) {
    if (typeof v !== 'boolean') throw new Error(`Boolean cannot represent value: ${String(v)}`);
    return v;
  },
  parseLiteral(ast) {
    if (ast.kind !== 'BooleanValue') throw new Error('Boolean literal must be a boolean');
    return ast.value === 'true';
  },
});

export const GraphQLID = new GraphQLScalarType('ID', {
  description: 'The `ID` scalar type represents a unique identifier.',
  serialize(v) {
    if (v === null || v === undefined) return null;
    return String(v);
  },
  parseValue(v) {
    if (typeof v !== 'string' && typeof v !== 'number') throw new Error(`ID cannot represent value: ${String(v)}`);
    return String(v);
  },
  parseLiteral(ast) {
    if (ast.kind !== 'StringValue' && ast.kind !== 'IntValue') throw new Error('ID literal must be string or int');
    return ast.value;
  },
});

export const GraphQLDateTime = new GraphQLScalarType('DateTime', {
  description: 'ISO-8601 date-time string.',
  serialize(v) {
    if (v === null || v === undefined) return null;
    if (v instanceof Date) return v.toISOString();
    if (typeof v === 'string') return v;
    throw new Error(`DateTime cannot represent value: ${String(v)}`);
  },
  parseValue(v) {
    if (typeof v !== 'string') throw new Error(`DateTime must be a string`);
    const d = new Date(v);
    if (isNaN(d.getTime())) throw new Error(`Invalid DateTime: ${v}`);
    return d;
  },
  parseLiteral(ast) {
    if (ast.kind !== 'StringValue') throw new Error('DateTime literal must be a string');
    const d = new Date(ast.value);
    if (isNaN(d.getTime())) throw new Error(`Invalid DateTime: ${ast.value}`);
    return d;
  },
});

export const GraphQLJSON = new GraphQLScalarType('JSON', {
  description: 'Arbitrary JSON value.',
  serialize(v) { return v; },
  parseValue(v) { return v; },
  parseLiteral(ast) { return ast.value; },
});

// ---------------------------------------------------------------------------
// Wrapper types
// ---------------------------------------------------------------------------

export class GraphQLList<T extends GraphQLType> extends GraphQLType {
  readonly kind = TypeKind.LIST;
  readonly ofType: T;

  constructor(ofType: T) {
    super();
    this.ofType = ofType;
  }

  get name(): string {
    return `[${this.ofType.name}]`;
  }

  toString(): string {
    return `[${this.ofType.toString()}]`;
  }
}

export class GraphQLNonNull<T extends GraphQLType> extends GraphQLType {
  readonly kind = TypeKind.NON_NULL;
  readonly ofType: T;

  constructor(ofType: T) {
    super();
    if (ofType instanceof GraphQLNonNull) {
      throw new Error('Cannot wrap NonNull in another NonNull');
    }
    this.ofType = ofType;
  }

  get name(): string {
    return `${this.ofType.name}!`;
  }

  toString(): string {
    return `${this.ofType.toString()}!`;
  }
}

// ---------------------------------------------------------------------------
// Field definitions
// ---------------------------------------------------------------------------

export type TypeRef = GraphQLType | (() => GraphQLType);

export type Resolver<TSource = unknown, TArgs = Record<string, unknown>, TContext = unknown, TReturn = unknown> =
  (source: TSource, args: TArgs, context: TContext, info: ResolveInfo) => TReturn | Promise<TReturn>;

export interface ResolveInfo {
  fieldName: string;
  fieldNodes: unknown[];
  returnType: GraphQLType;
  parentType: GraphQLObjectType;
  schema: GraphQLSchema;
  fragments: Record<string, unknown>;
  rootValue: unknown;
  operation: unknown;
  variableValues: Record<string, unknown>;
}

export interface ArgumentDefinition {
  type: TypeRef;
  description?: string;
  defaultValue?: unknown;
  deprecationReason?: string;
}

export interface FieldDefinition<TSource = unknown, TArgs = Record<string, unknown>, TContext = unknown> {
  type: TypeRef;
  description?: string;
  deprecationReason?: string;
  args?: Record<string, ArgumentDefinition>;
  resolve?: Resolver<TSource, TArgs, TContext>;
  subscribe?: Resolver<TSource, TArgs, TContext, AsyncIterator<unknown>>;
}

// ---------------------------------------------------------------------------
// Object type
// ---------------------------------------------------------------------------

export interface ObjectTypeConfig<TSource = unknown, TContext = unknown> {
  description?: string;
  interfaces?: Array<GraphQLInterfaceType | (() => GraphQLInterfaceType)>;
  fields: () => Record<string, FieldDefinition<TSource, Record<string, unknown>, TContext>>;
  isTypeOf?: (value: unknown, context: TContext) => boolean;
}

export class GraphQLObjectType extends GraphQLType {
  readonly kind = TypeKind.OBJECT;
  readonly name: string;
  readonly description?: string;
  readonly isTypeOf?: (value: unknown, context: unknown) => boolean;
  private readonly _fieldsThunk: () => Record<string, FieldDefinition>;
  private readonly _interfacesThunk?: () => GraphQLInterfaceType[];
  private _fields?: Record<string, FieldDefinition>;
  private _interfaces?: GraphQLInterfaceType[];

  constructor(name: string, config: ObjectTypeConfig) {
    super();
    this.name = name;
    this.description = config.description;
    this.isTypeOf = config.isTypeOf;
    this._fieldsThunk = config.fields;
    if (config.interfaces) {
      const ifaces = config.interfaces;
      this._interfacesThunk = () =>
        ifaces.map((i) => (typeof i === 'function' ? i() : i));
    }
  }

  getFields(): Record<string, FieldDefinition> {
    if (!this._fields) {
      this._fields = this._fieldsThunk();
    }
    return this._fields;
  }

  getInterfaces(): GraphQLInterfaceType[] {
    if (!this._interfaces) {
      this._interfaces = this._interfacesThunk ? this._interfacesThunk() : [];
    }
    return this._interfaces;
  }
}

// ---------------------------------------------------------------------------
// Input object type
// ---------------------------------------------------------------------------

export interface InputFieldDefinition {
  type: TypeRef;
  description?: string;
  defaultValue?: unknown;
  deprecationReason?: string;
}

export interface InputObjectTypeConfig {
  description?: string;
  fields: () => Record<string, InputFieldDefinition>;
}

export class GraphQLInputObjectType extends GraphQLType {
  readonly kind = TypeKind.INPUT_OBJECT;
  readonly name: string;
  readonly description?: string;
  private readonly _fieldsThunk: () => Record<string, InputFieldDefinition>;
  private _fields?: Record<string, InputFieldDefinition>;

  constructor(name: string, config: InputObjectTypeConfig) {
    super();
    this.name = name;
    this.description = config.description;
    this._fieldsThunk = config.fields;
  }

  getFields(): Record<string, InputFieldDefinition> {
    if (!this._fields) {
      this._fields = this._fieldsThunk();
    }
    return this._fields;
  }
}

// ---------------------------------------------------------------------------
// Enum type
// ---------------------------------------------------------------------------

export interface EnumValueConfig {
  description?: string;
  deprecationReason?: string;
  value?: unknown;
}

export class GraphQLEnumType extends GraphQLType {
  readonly kind = TypeKind.ENUM;
  readonly name: string;
  readonly description?: string;
  readonly values: Record<string, EnumValueConfig>;

  constructor(name: string, values: Record<string, EnumValueConfig>, description?: string) {
    super();
    this.name = name;
    this.description = description;
    this.values = values;
  }

  getValues(): Array<{ name: string } & EnumValueConfig> {
    return Object.entries(this.values).map(([name, config]) => ({ name, ...config }));
  }

  serialize(value: unknown): string {
    for (const [name, config] of Object.entries(this.values)) {
      if (config.value !== undefined ? config.value === value : name === value) {
        return name;
      }
    }
    throw new Error(`${this.name} cannot represent value: ${String(value)}`);
  }

  parseValue(value: unknown): unknown {
    if (typeof value !== 'string' || !(value in this.values)) {
      throw new Error(`${this.name} cannot represent value: ${String(value)}`);
    }
    const config = this.values[value]!;
    return config.value !== undefined ? config.value : value;
  }

  parseLiteral(ast: { kind: string; value: string }): unknown {
    if (ast.kind !== 'EnumValue') throw new Error(`${this.name} literal must be enum value`);
    return this.parseValue(ast.value);
  }
}

// ---------------------------------------------------------------------------
// Union type
// ---------------------------------------------------------------------------

export interface UnionTypeConfig {
  description?: string;
  types: Array<GraphQLObjectType | (() => GraphQLObjectType)>;
  resolveType?: (value: unknown, context: unknown) => string | GraphQLObjectType | null;
}

export class GraphQLUnionType extends GraphQLType {
  readonly kind = TypeKind.UNION;
  readonly name: string;
  readonly description?: string;
  readonly resolveType?: (value: unknown, context: unknown) => string | GraphQLObjectType | null;
  private readonly _typesThunk: () => GraphQLObjectType[];
  private _types?: GraphQLObjectType[];

  constructor(name: string, config: UnionTypeConfig) {
    super();
    this.name = name;
    this.description = config.description;
    this.resolveType = config.resolveType;
    const ts = config.types;
    this._typesThunk = () => ts.map((t) => (typeof t === 'function' ? t() : t));
  }

  getTypes(): GraphQLObjectType[] {
    if (!this._types) {
      this._types = this._typesThunk();
    }
    return this._types;
  }
}

// ---------------------------------------------------------------------------
// Interface type
// ---------------------------------------------------------------------------

export interface InterfaceTypeConfig {
  description?: string;
  fields: () => Record<string, FieldDefinition>;
  resolveType?: (value: unknown, context: unknown) => string | GraphQLObjectType | null;
}

export class GraphQLInterfaceType extends GraphQLType {
  readonly kind = TypeKind.INTERFACE;
  readonly name: string;
  readonly description?: string;
  readonly resolveType?: (value: unknown, context: unknown) => string | GraphQLObjectType | null;
  private readonly _fieldsThunk: () => Record<string, FieldDefinition>;
  private _fields?: Record<string, FieldDefinition>;

  constructor(name: string, config: InterfaceTypeConfig) {
    super();
    this.name = name;
    this.description = config.description;
    this.resolveType = config.resolveType;
    this._fieldsThunk = config.fields;
  }

  getFields(): Record<string, FieldDefinition> {
    if (!this._fields) {
      this._fields = this._fieldsThunk();
    }
    return this._fields;
  }
}

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

export interface GraphQLSchemaConfig {
  query: GraphQLObjectType;
  mutation?: GraphQLObjectType;
  subscription?: GraphQLObjectType;
  types?: GraphQLNamedType[];
  directives?: GraphQLDirectiveType[];
}

export interface GraphQLDirectiveType {
  name: string;
  description?: string;
  locations: string[];
  args?: Record<string, ArgumentDefinition>;
  isRepeatable?: boolean;
}

export class GraphQLSchema {
  readonly query: GraphQLObjectType;
  readonly mutation?: GraphQLObjectType;
  readonly subscription?: GraphQLObjectType;
  readonly directives: GraphQLDirectiveType[];
  private readonly _typeMap: Map<string, GraphQLNamedType>;

  constructor(config: GraphQLSchemaConfig) {
    this.query = config.query;
    this.mutation = config.mutation;
    this.subscription = config.subscription;
    this.directives = config.directives ?? defaultDirectives;
    this._typeMap = new Map();

    // Collect all types
    this._collectTypes(config.query);
    if (config.mutation) this._collectTypes(config.mutation);
    if (config.subscription) this._collectTypes(config.subscription);

    // Register built-in scalars
    for (const scalar of [GraphQLString, GraphQLInt, GraphQLFloat, GraphQLBoolean, GraphQLID, GraphQLDateTime, GraphQLJSON]) {
      this._typeMap.set(scalar.name, scalar);
    }

    // Register explicitly passed types
    if (config.types) {
      for (const t of config.types) {
        this._typeMap.set(t.name, t);
      }
    }
  }

  private _collectTypes(type: GraphQLType): void {
    const named = type instanceof GraphQLList || type instanceof GraphQLNonNull ? type.unwrap() : type as GraphQLNamedType;
    if (this._typeMap.has(named.name)) return;
    this._typeMap.set(named.name, named);

    if (named instanceof GraphQLObjectType) {
      for (const iface of named.getInterfaces()) {
        this._collectTypes(iface);
      }
      for (const field of Object.values(named.getFields())) {
        this._collectFieldType(field.type);
        if (field.args) {
          for (const arg of Object.values(field.args)) {
            this._collectFieldType(arg.type);
          }
        }
      }
    } else if (named instanceof GraphQLInterfaceType) {
      for (const field of Object.values(named.getFields())) {
        this._collectFieldType(field.type);
      }
    } else if (named instanceof GraphQLUnionType) {
      for (const t of named.getTypes()) {
        this._collectTypes(t);
      }
    } else if (named instanceof GraphQLInputObjectType) {
      for (const field of Object.values(named.getFields())) {
        this._collectFieldType(field.type);
      }
    }
  }

  private _collectFieldType(typeRef: TypeRef): void {
    const resolved = typeof typeRef === 'function' ? typeRef() : typeRef;
    const named = resolved instanceof GraphQLList || resolved instanceof GraphQLNonNull
      ? resolved.unwrap()
      : resolved as GraphQLNamedType;
    if (!this._typeMap.has(named.name)) {
      this._collectTypes(named);
    }
  }

  getType(name: string): GraphQLNamedType | undefined {
    return this._typeMap.get(name);
  }

  getTypeMap(): Map<string, GraphQLNamedType> {
    return new Map(this._typeMap);
  }

  getPossibleTypes(abstractType: GraphQLUnionType | GraphQLInterfaceType): GraphQLObjectType[] {
    if (abstractType instanceof GraphQLUnionType) {
      return abstractType.getTypes();
    }
    // For interfaces, find all object types that implement it
    const result: GraphQLObjectType[] = [];
    for (const type of this._typeMap.values()) {
      if (type instanceof GraphQLObjectType) {
        const ifaces = type.getInterfaces();
        if (ifaces.some((i) => i.name === abstractType.name)) {
          result.push(type);
        }
      }
    }
    return result;
  }

  isSubType(abstractType: GraphQLUnionType | GraphQLInterfaceType, maybeSubType: GraphQLObjectType): boolean {
    return this.getPossibleTypes(abstractType).some((t) => t.name === maybeSubType.name);
  }

  /** Resolve a TypeRef to a concrete GraphQLType */
  resolveTypeRef(typeRef: TypeRef): GraphQLType {
    return typeof typeRef === 'function' ? typeRef() : typeRef;
  }
}

// ---------------------------------------------------------------------------
// Default directives
// ---------------------------------------------------------------------------

export const defaultDirectives: GraphQLDirectiveType[] = [
  {
    name: 'skip',
    description: 'Directs the executor to skip this field or fragment when the `if` argument is true.',
    locations: ['FIELD', 'FRAGMENT_SPREAD', 'INLINE_FRAGMENT'],
    args: {
      if: { type: new GraphQLNonNull(GraphQLBoolean), description: 'Skipped when true.' },
    },
  },
  {
    name: 'include',
    description: 'Directs the executor to include this field or fragment only when the `if` argument is true.',
    locations: ['FIELD', 'FRAGMENT_SPREAD', 'INLINE_FRAGMENT'],
    args: {
      if: { type: new GraphQLNonNull(GraphQLBoolean), description: 'Included when true.' },
    },
  },
  {
    name: 'deprecated',
    description: 'Marks an element of a GraphQL schema as no longer supported.',
    locations: ['FIELD_DEFINITION', 'ARGUMENT_DEFINITION', 'INPUT_FIELD_DEFINITION', 'ENUM_VALUE'],
    args: {
      reason: {
        type: GraphQLString,
        description: 'Explains why this element was deprecated.',
        defaultValue: 'No longer supported',
      },
    },
  },
];

// ---------------------------------------------------------------------------
// Type guards
// ---------------------------------------------------------------------------

export function isScalarType(type: GraphQLType): type is GraphQLScalarType {
  return type.kind === TypeKind.SCALAR;
}

export function isObjectType(type: GraphQLType): type is GraphQLObjectType {
  return type.kind === TypeKind.OBJECT;
}

export function isInputObjectType(type: GraphQLType): type is GraphQLInputObjectType {
  return type.kind === TypeKind.INPUT_OBJECT;
}

export function isEnumType(type: GraphQLType): type is GraphQLEnumType {
  return type.kind === TypeKind.ENUM;
}

export function isUnionType(type: GraphQLType): type is GraphQLUnionType {
  return type.kind === TypeKind.UNION;
}

export function isInterfaceType(type: GraphQLType): type is GraphQLInterfaceType {
  return type.kind === TypeKind.INTERFACE;
}

export function isListType(type: GraphQLType): type is GraphQLList<GraphQLType> {
  return type.kind === TypeKind.LIST;
}

export function isNonNullType(type: GraphQLType): type is GraphQLNonNull<GraphQLType> {
  return type.kind === TypeKind.NON_NULL;
}

export function isAbstractType(type: GraphQLType): type is GraphQLUnionType | GraphQLInterfaceType {
  return type.kind === TypeKind.UNION || type.kind === TypeKind.INTERFACE;
}

export function isOutputType(type: GraphQLType): boolean {
  const named = type.unwrap();
  return named.kind !== TypeKind.INPUT_OBJECT;
}

export function isInputType(type: GraphQLType): boolean {
  const named = type.unwrap();
  return named.kind !== TypeKind.OBJECT && named.kind !== TypeKind.UNION && named.kind !== TypeKind.INTERFACE;
}

/** Resolve a TypeRef, unwrapping thunks */
export function resolveTypeRef(typeRef: TypeRef): GraphQLType {
  return typeof typeRef === 'function' ? typeRef() : typeRef;
}
