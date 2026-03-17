/**
 * @stardust/graphql - Schema Builder
 *
 * Code-first GraphQL schema definition API. Build schemas programmatically
 * using objectType, inputType, enumType, unionType, interfaceType, scalarType.
 */

import {
  GraphQLSchema,
  GraphQLObjectType,
  GraphQLInputObjectType,
  GraphQLEnumType,
  GraphQLUnionType,
  GraphQLInterfaceType,
  GraphQLScalarType,
  GraphQLList,
  GraphQLNonNull,
  GraphQLString,
  GraphQLInt,
  GraphQLFloat,
  GraphQLBoolean,
  GraphQLID,
  GraphQLDateTime,
  GraphQLJSON,
  type FieldDefinition,
  type InputFieldDefinition,
  type ArgumentDefinition,
  type ObjectTypeConfig,
  type InputObjectTypeConfig,
  type UnionTypeConfig,
  type InterfaceTypeConfig,
  type ScalarConfig,
  type GraphQLNamedType,
  type TypeRef,
  type GraphQLDirectiveType,
  type Resolver,
} from './types.js';

// ---------------------------------------------------------------------------
// Field builder helpers
// ---------------------------------------------------------------------------

export interface FieldBuilderConfig<TSource = unknown, TArgs = Record<string, unknown>, TContext = unknown> {
  type: TypeRef;
  description?: string;
  deprecationReason?: string;
  args?: Record<string, ArgumentDefinition>;
  resolve?: Resolver<TSource, TArgs, TContext>;
  subscribe?: Resolver<TSource, TArgs, TContext, AsyncIterator<unknown>>;
}

export interface InputFieldBuilderConfig {
  type: TypeRef;
  description?: string;
  defaultValue?: unknown;
  deprecationReason?: string;
}

// ---------------------------------------------------------------------------
// Schema Builder class
// ---------------------------------------------------------------------------

export class SchemaBuilder {
  private readonly _types: Map<string, GraphQLNamedType> = new Map();
  private readonly _directives: GraphQLDirectiveType[] = [];
  private _queryType?: GraphQLObjectType;
  private _mutationType?: GraphQLObjectType;
  private _subscriptionType?: GraphQLObjectType;

  // -------------------------------------------------------------------------
  // Object type
  // -------------------------------------------------------------------------

  objectType<TSource = unknown, TContext = unknown>(
    name: string,
    config: {
      description?: string;
      interfaces?: Array<GraphQLInterfaceType | (() => GraphQLInterfaceType)>;
      fields: () => Record<string, FieldBuilderConfig<TSource, Record<string, unknown>, TContext>>;
      isTypeOf?: (value: unknown, context: TContext) => boolean;
    },
  ): GraphQLObjectType {
    const type = new GraphQLObjectType(name, {
      description: config.description,
      interfaces: config.interfaces,
      fields: config.fields as ObjectTypeConfig['fields'],
      isTypeOf: config.isTypeOf as ((v: unknown, ctx: unknown) => boolean) | undefined,
    });
    this._types.set(name, type);
    return type;
  }

  // -------------------------------------------------------------------------
  // Input type
  // -------------------------------------------------------------------------

  inputType(
    name: string,
    config: {
      description?: string;
      fields: () => Record<string, InputFieldBuilderConfig>;
    },
  ): GraphQLInputObjectType {
    const type = new GraphQLInputObjectType(name, {
      description: config.description,
      fields: config.fields as InputObjectTypeConfig['fields'],
    });
    this._types.set(name, type);
    return type;
  }

  // -------------------------------------------------------------------------
  // Enum type
  // -------------------------------------------------------------------------

  enumType(
    name: string,
    values: Record<string, { description?: string; deprecationReason?: string; value?: unknown }>,
    description?: string,
  ): GraphQLEnumType {
    const type = new GraphQLEnumType(name, values, description);
    this._types.set(name, type);
    return type;
  }

  // -------------------------------------------------------------------------
  // Union type
  // -------------------------------------------------------------------------

  unionType(
    name: string,
    config: {
      description?: string;
      types: Array<GraphQLObjectType | (() => GraphQLObjectType)>;
      resolveType?: (value: unknown, context: unknown) => string | GraphQLObjectType | null;
    },
  ): GraphQLUnionType {
    const type = new GraphQLUnionType(name, config as UnionTypeConfig);
    this._types.set(name, type);
    return type;
  }

  // -------------------------------------------------------------------------
  // Interface type
  // -------------------------------------------------------------------------

  interfaceType(
    name: string,
    config: {
      description?: string;
      fields: () => Record<string, FieldBuilderConfig>;
      resolveType?: (value: unknown, context: unknown) => string | GraphQLObjectType | null;
    },
  ): GraphQLInterfaceType {
    const type = new GraphQLInterfaceType(name, config as InterfaceTypeConfig);
    this._types.set(name, type);
    return type;
  }

  // -------------------------------------------------------------------------
  // Scalar type
  // -------------------------------------------------------------------------

  scalarType(name: string, config: ScalarConfig): GraphQLScalarType {
    const type = new GraphQLScalarType(name, config);
    this._types.set(name, type);
    return type;
  }

  // -------------------------------------------------------------------------
  // Directive
  // -------------------------------------------------------------------------

  directive(config: GraphQLDirectiveType): this {
    this._directives.push(config);
    return this;
  }

  // -------------------------------------------------------------------------
  // Root type setters
  // -------------------------------------------------------------------------

  query(type: GraphQLObjectType): this {
    this._queryType = type;
    return this;
  }

  mutation(type: GraphQLObjectType): this {
    this._mutationType = type;
    return this;
  }

  subscription(type: GraphQLObjectType): this {
    this._subscriptionType = type;
    return this;
  }

  // -------------------------------------------------------------------------
  // Build schema
  // -------------------------------------------------------------------------

  build(): GraphQLSchema {
    if (!this._queryType) {
      throw new Error('Schema must have a query type. Call builder.query(queryType) before build().');
    }
    return new GraphQLSchema({
      query: this._queryType,
      mutation: this._mutationType,
      subscription: this._subscriptionType,
      types: Array.from(this._types.values()),
      directives: this._directives.length > 0 ? this._directives : undefined,
    });
  }

  // -------------------------------------------------------------------------
  // Registry access
  // -------------------------------------------------------------------------

  getType(name: string): GraphQLNamedType | undefined {
    return this._types.get(name);
  }

  getTypes(): GraphQLNamedType[] {
    return Array.from(this._types.values());
  }
}

// ---------------------------------------------------------------------------
// Type reference helpers — build type strings to wrappers
// ---------------------------------------------------------------------------

/**
 * Parse a type string like "String!", "[User]!", "[[Int!]]" into a TypeRef.
 * Used for shorthand type references.
 */
export function typeRef(typeStr: string, schema?: GraphQLSchema): TypeRef {
  return () => parseTypeString(typeStr, schema);
}

function parseTypeString(typeStr: string, schema?: GraphQLSchema): import('./types.js').GraphQLType {
  const s = typeStr.trim();

  // NonNull wrapper
  if (s.endsWith('!')) {
    const inner = parseTypeString(s.slice(0, -1), schema);
    return new GraphQLNonNull(inner);
  }

  // List wrapper
  if (s.startsWith('[') && s.endsWith(']')) {
    const inner = parseTypeString(s.slice(1, -1), schema);
    return new GraphQLList(inner);
  }

  // Named type — check built-ins first, then schema
  return resolveNamedType(s, schema);
}

function resolveNamedType(name: string, schema?: GraphQLSchema): GraphQLNamedType {
  const builtins: Record<string, GraphQLNamedType> = {
    String: GraphQLString,
    Int: GraphQLInt,
    Float: GraphQLFloat,
    Boolean: GraphQLBoolean,
    ID: GraphQLID,
    DateTime: GraphQLDateTime,
    JSON: GraphQLJSON,
  };
  if (builtins[name]) return builtins[name]!;
  if (schema) {
    const t = schema.getType(name);
    if (t) return t;
  }
  throw new Error(`Unknown type: ${name}`);
}

// ---------------------------------------------------------------------------
// Convenience wrappers for building fields
// ---------------------------------------------------------------------------

/** Wrap a type in NonNull */
export function nonNull<T extends import('./types.js').GraphQLType>(type: T): GraphQLNonNull<T> {
  return new GraphQLNonNull(type);
}

/** Wrap a type in a List */
export function list<T extends import('./types.js').GraphQLType>(type: T): GraphQLList<T> {
  return new GraphQLList(type);
}

// ---------------------------------------------------------------------------
// Stand-alone schema definition functions (functional API)
// ---------------------------------------------------------------------------

/**
 * Define an object type without needing a SchemaBuilder instance.
 *
 * @example
 * const UserType = objectType('User', {
 *   fields: () => ({
 *     id: { type: new GraphQLNonNull(GraphQLID) },
 *     name: { type: GraphQLString },
 *   }),
 * });
 */
export function objectType<TSource = unknown, TContext = unknown>(
  name: string,
  config: {
    description?: string;
    interfaces?: Array<GraphQLInterfaceType | (() => GraphQLInterfaceType)>;
    fields: () => Record<string, FieldBuilderConfig<TSource, Record<string, unknown>, TContext>>;
    isTypeOf?: (value: unknown, context: TContext) => boolean;
  },
): GraphQLObjectType {
  return new GraphQLObjectType(name, {
    description: config.description,
    interfaces: config.interfaces,
    fields: config.fields as ObjectTypeConfig['fields'],
    isTypeOf: config.isTypeOf as ((v: unknown, ctx: unknown) => boolean) | undefined,
  });
}

/**
 * Define an input type without needing a SchemaBuilder instance.
 */
export function inputType(
  name: string,
  config: {
    description?: string;
    fields: () => Record<string, InputFieldBuilderConfig>;
  },
): GraphQLInputObjectType {
  return new GraphQLInputObjectType(name, {
    description: config.description,
    fields: config.fields as InputObjectTypeConfig['fields'],
  });
}

/**
 * Define an enum type without needing a SchemaBuilder instance.
 */
export function enumType(
  name: string,
  values: Record<string, { description?: string; deprecationReason?: string; value?: unknown }>,
  description?: string,
): GraphQLEnumType {
  return new GraphQLEnumType(name, values, description);
}

/**
 * Define a union type without needing a SchemaBuilder instance.
 */
export function unionType(
  name: string,
  config: {
    description?: string;
    types: Array<GraphQLObjectType | (() => GraphQLObjectType)>;
    resolveType?: (value: unknown, context: unknown) => string | GraphQLObjectType | null;
  },
): GraphQLUnionType {
  return new GraphQLUnionType(name, config as UnionTypeConfig);
}

/**
 * Define an interface type without needing a SchemaBuilder instance.
 */
export function interfaceType(
  name: string,
  config: {
    description?: string;
    fields: () => Record<string, FieldBuilderConfig>;
    resolveType?: (value: unknown, context: unknown) => string | GraphQLObjectType | null;
  },
): GraphQLInterfaceType {
  return new GraphQLInterfaceType(name, config as InterfaceTypeConfig);
}

/**
 * Define a custom scalar type without needing a SchemaBuilder instance.
 */
export function scalarType(name: string, config: ScalarConfig): GraphQLScalarType {
  return new GraphQLScalarType(name, config);
}

// ---------------------------------------------------------------------------
// Schema creation shorthand
// ---------------------------------------------------------------------------

export interface BuildSchemaOptions {
  query: GraphQLObjectType;
  mutation?: GraphQLObjectType;
  subscription?: GraphQLObjectType;
  types?: GraphQLNamedType[];
  directives?: GraphQLDirectiveType[];
}

/**
 * Build a GraphQLSchema directly from root types.
 *
 * @example
 * const schema = buildSchema({ query: QueryType, mutation: MutationType });
 */
export function buildSchema(options: BuildSchemaOptions): GraphQLSchema {
  return new GraphQLSchema(options);
}

// ---------------------------------------------------------------------------
// Re-export built-in scalar types for convenience
// ---------------------------------------------------------------------------

export {
  GraphQLString,
  GraphQLInt,
  GraphQLFloat,
  GraphQLBoolean,
  GraphQLID,
  GraphQLDateTime,
  GraphQLJSON,
  GraphQLList,
  GraphQLNonNull,
  GraphQLObjectType,
  GraphQLInputObjectType,
  GraphQLEnumType,
  GraphQLUnionType,
  GraphQLInterfaceType,
  GraphQLScalarType,
  GraphQLSchema,
  type FieldDefinition,
  type InputFieldDefinition,
  type ArgumentDefinition,
  type TypeRef,
  type Resolver,
};
