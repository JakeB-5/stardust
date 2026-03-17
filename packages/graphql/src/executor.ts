/**
 * @stardust/graphql - Query Executor
 *
 * Resolves a validated GraphQL operation against a schema.
 * Supports parallel field resolution for queries and serial execution for mutations.
 * Implements per-field error isolation (partial results) and dataloader-compatible batching.
 */

import {
  GraphQLSchema,
  GraphQLObjectType,
  GraphQLScalarType,
  GraphQLEnumType,
  GraphQLUnionType,
  GraphQLInterfaceType,
  GraphQLList,
  GraphQLNonNull,
  GraphQLInputObjectType,
  type GraphQLType,
  type GraphQLNamedType,
  type FieldDefinition,
  type ResolveInfo,
  type Resolver,
  TypeKind,
  resolveTypeRef,
} from './types.js';
import type {
  DocumentNode,
  OperationDefinitionNode,
  SelectionSetNode,
  SelectionNode,
  FieldNode,
  FragmentSpreadNode,
  InlineFragmentNode,
  FragmentDefinitionNode,
  DirectiveNode,
  ArgumentNode,
  ValueNode,
} from './parser.js';

// ---------------------------------------------------------------------------
// Execution result types
// ---------------------------------------------------------------------------

export interface GraphQLError {
  message: string;
  locations?: Array<{ line: number; column: number }>;
  path?: Array<string | number>;
  extensions?: Record<string, unknown>;
}

export interface ExecutionResult {
  data?: Record<string, unknown> | null;
  errors?: GraphQLError[];
  extensions?: Record<string, unknown>;
}

export interface ExecutionArgs {
  schema: GraphQLSchema;
  document: DocumentNode;
  rootValue?: unknown;
  contextValue?: unknown;
  variableValues?: Record<string, unknown>;
  operationName?: string;
  fieldResolver?: Resolver;
}

// ---------------------------------------------------------------------------
// Dataloader-compatible batch interface
// ---------------------------------------------------------------------------

export interface DataLoader<K, V> {
  load(key: K): Promise<V>;
  loadMany(keys: K[]): Promise<Array<V | Error>>;
  clear(key: K): this;
  clearAll(): this;
  prime(key: K, value: V): this;
}

// ---------------------------------------------------------------------------
// Execution context
// ---------------------------------------------------------------------------

interface ExecutionContext {
  schema: GraphQLSchema;
  fragments: Record<string, FragmentDefinitionNode>;
  rootValue: unknown;
  contextValue: unknown;
  variableValues: Record<string, unknown>;
  operation: OperationDefinitionNode;
  errors: GraphQLError[];
  fieldResolver: Resolver;
}

// ---------------------------------------------------------------------------
// Executor class
// ---------------------------------------------------------------------------

export class Executor {
  /**
   * Execute a GraphQL operation.
   */
  async execute(args: ExecutionArgs): Promise<ExecutionResult> {
    const { schema, document, rootValue, contextValue, variableValues, operationName } = args;

    // Build execution context
    let operation: OperationDefinitionNode | undefined;
    const fragments: Record<string, FragmentDefinitionNode> = {};

    for (const def of document.definitions) {
      if (def.kind === 'FragmentDefinition') {
        fragments[def.name.value] = def;
      } else if (def.kind === 'OperationDefinition') {
        if (!operationName || def.name?.value === operationName) {
          if (operation) {
            return {
              errors: [{ message: 'Multiple operations found. Provide operationName.' }],
            };
          }
          operation = def;
        }
      }
    }

    if (!operation) {
      return { errors: [{ message: operationName ? `Operation "${operationName}" not found.` : 'No operations found.' }] };
    }

    // Coerce variables
    let coercedVariables: Record<string, unknown>;
    try {
      coercedVariables = coerceVariableValues(schema, operation, variableValues ?? {});
    } catch (err) {
      return { errors: [{ message: err instanceof Error ? err.message : String(err) }] };
    }

    const ctx: ExecutionContext = {
      schema,
      fragments,
      rootValue: rootValue ?? {},
      contextValue: contextValue ?? {},
      variableValues: coercedVariables,
      operation,
      errors: [],
      fieldResolver: args.fieldResolver ?? defaultFieldResolver,
    };

    try {
      const data = await this._executeOperation(ctx);
      const result: ExecutionResult = { data };
      if (ctx.errors.length > 0) result.errors = ctx.errors;
      return result;
    } catch (err) {
      return {
        data: null,
        errors: [{ message: err instanceof Error ? err.message : String(err) }],
      };
    }
  }

  private async _executeOperation(ctx: ExecutionContext): Promise<Record<string, unknown>> {
    const { operation, schema } = ctx;

    let rootType: GraphQLObjectType;
    if (operation.operation === 'query') {
      rootType = schema.query;
    } else if (operation.operation === 'mutation') {
      rootType = schema.mutation!;
      if (!rootType) throw new Error('Schema does not have a mutation type.');
    } else if (operation.operation === 'subscription') {
      rootType = schema.subscription!;
      if (!rootType) throw new Error('Schema does not have a subscription type.');
    } else {
      throw new Error(`Unknown operation type: ${String(operation.operation)}`);
    }

    const path: Array<string | number> = [];

    if (operation.operation === 'mutation') {
      // Serial execution for mutations
      return this._executeFieldsSerially(ctx, rootType, ctx.rootValue, operation.selectionSet, path);
    }
    // Parallel execution for queries/subscriptions
    return this._executeFields(ctx, rootType, ctx.rootValue, operation.selectionSet, path);
  }

  private async _executeFields(
    ctx: ExecutionContext,
    parentType: GraphQLObjectType,
    sourceValue: unknown,
    selectionSet: SelectionSetNode,
    path: Array<string | number>,
  ): Promise<Record<string, unknown>> {
    const fields = collectFields(ctx, parentType, selectionSet);
    const results: Record<string, unknown> = {};

    // Execute all fields in parallel
    await Promise.all(
      Array.from(fields.entries()).map(async ([responseKey, fieldNodes]) => {
        const result = await this._resolveField(ctx, parentType, sourceValue, fieldNodes, [...path, responseKey]);
        results[responseKey] = result;
      }),
    );

    return results;
  }

  private async _executeFieldsSerially(
    ctx: ExecutionContext,
    parentType: GraphQLObjectType,
    sourceValue: unknown,
    selectionSet: SelectionSetNode,
    path: Array<string | number>,
  ): Promise<Record<string, unknown>> {
    const fields = collectFields(ctx, parentType, selectionSet);
    const results: Record<string, unknown> = {};

    // Execute fields one at a time (serial)
    for (const [responseKey, fieldNodes] of fields.entries()) {
      const result = await this._resolveField(ctx, parentType, sourceValue, fieldNodes, [...path, responseKey]);
      results[responseKey] = result;
    }

    return results;
  }

  private async _resolveField(
    ctx: ExecutionContext,
    parentType: GraphQLObjectType,
    sourceValue: unknown,
    fieldNodes: FieldNode[],
    path: Array<string | number>,
  ): Promise<unknown> {
    const fieldNode = fieldNodes[0]!;
    const fieldName = fieldNode.name.value;

    // Handle meta-fields
    if (fieldName === '__typename') {
      return parentType.name;
    }
    if (fieldName === '__schema' && parentType === ctx.schema.query) {
      return buildSchemaIntrospection(ctx.schema);
    }
    if (fieldName === '__type' && parentType === ctx.schema.query) {
      const args = coerceArgumentValues(ctx, {
        name: { type: () => import('./types.js').then(m => m.GraphQLString) } as FieldDefinition,
      } as Record<string, FieldDefinition>, fieldNode);
      const typeName = (args as Record<string, string>).name;
      return buildTypeIntrospection(ctx.schema.getType(typeName));
    }

    const fields = parentType.getFields();
    const fieldDef = fields[fieldName];

    if (!fieldDef) {
      // Field not found — not an error in partial results, just return undefined
      return undefined;
    }

    const args = coerceArgumentValues(ctx, fields, fieldNode);
    const info: ResolveInfo = {
      fieldName,
      fieldNodes,
      returnType: resolveTypeRef(fieldDef.type),
      parentType,
      schema: ctx.schema,
      fragments: ctx.fragments,
      rootValue: ctx.rootValue,
      operation: ctx.operation,
      variableValues: ctx.variableValues,
    };

    let resolvedValue: unknown;
    try {
      const resolveFn = fieldDef.resolve ?? ctx.fieldResolver;
      resolvedValue = await resolveFn(sourceValue, args, ctx.contextValue, info);
    } catch (err) {
      const gqlErr: GraphQLError = {
        message: err instanceof Error ? err.message : String(err),
        path: [...path],
        locations: fieldNode.loc
          ? [{ line: fieldNode.loc.line, column: fieldNode.loc.column }]
          : undefined,
      };
      ctx.errors.push(gqlErr);
      return null;
    }

    try {
      return await this._completeValue(ctx, resolveTypeRef(fieldDef.type), fieldNodes, path, resolvedValue);
    } catch (err) {
      const gqlErr: GraphQLError = {
        message: err instanceof Error ? err.message : String(err),
        path: [...path],
        locations: fieldNode.loc
          ? [{ line: fieldNode.loc.line, column: fieldNode.loc.column }]
          : undefined,
      };
      ctx.errors.push(gqlErr);
      return null;
    }
  }

  private async _completeValue(
    ctx: ExecutionContext,
    returnType: GraphQLType,
    fieldNodes: FieldNode[],
    path: Array<string | number>,
    result: unknown,
  ): Promise<unknown> {
    // Handle NonNull
    if (returnType instanceof GraphQLNonNull) {
      const completed = await this._completeValue(ctx, returnType.ofType, fieldNodes, path, result);
      if (completed === null || completed === undefined) {
        throw new Error(`Cannot return null for non-nullable field at path: ${path.join('.')}`);
      }
      return completed;
    }

    // Null/undefined for nullable fields is fine
    if (result === null || result === undefined) {
      return null;
    }

    // Handle List
    if (returnType instanceof GraphQLList) {
      if (!Array.isArray(result)) {
        throw new Error(`Expected array for list type at path: ${path.join('.')}`);
      }
      return Promise.all(
        result.map((item, index) =>
          this._completeValue(ctx, returnType.ofType, fieldNodes, [...path, index], item),
        ),
      );
    }

    // Handle Scalar
    if (returnType instanceof GraphQLScalarType) {
      return returnType.serialize(result);
    }

    // Handle Enum
    if (returnType instanceof GraphQLEnumType) {
      return returnType.serialize(result);
    }

    // Handle abstract types (Union/Interface) — resolve concrete type
    if (returnType instanceof GraphQLUnionType || returnType instanceof GraphQLInterfaceType) {
      const concreteType = await this._resolveAbstractType(ctx, returnType, result);
      if (!concreteType) {
        throw new Error(`Could not determine concrete type for abstract type "${returnType.name}"`);
      }
      return this._completeObjectValue(ctx, concreteType, fieldNodes, path, result);
    }

    // Handle Object
    if (returnType instanceof GraphQLObjectType) {
      return this._completeObjectValue(ctx, returnType, fieldNodes, path, result);
    }

    throw new Error(`Unknown return type: ${String(returnType)}`);
  }

  private async _completeObjectValue(
    ctx: ExecutionContext,
    returnType: GraphQLObjectType,
    fieldNodes: FieldNode[],
    path: Array<string | number>,
    result: unknown,
  ): Promise<Record<string, unknown>> {
    // isTypeOf check if defined
    if (returnType.isTypeOf) {
      const isValid = await returnType.isTypeOf(result, ctx.contextValue);
      if (!isValid) {
        throw new Error(`Expected value to be of type "${returnType.name}"`);
      }
    }

    // Merge all selection sets from field nodes
    const selectionSet: SelectionSetNode = {
      kind: 'SelectionSet',
      selections: fieldNodes.flatMap((fn) => fn.selectionSet?.selections ?? []),
    };

    return this._executeFields(ctx, returnType, result, selectionSet, path);
  }

  private async _resolveAbstractType(
    ctx: ExecutionContext,
    abstractType: GraphQLUnionType | GraphQLInterfaceType,
    value: unknown,
  ): Promise<GraphQLObjectType | null> {
    // Use custom resolveType if present
    if (abstractType.resolveType) {
      const resolved = await abstractType.resolveType(value, ctx.contextValue);
      if (typeof resolved === 'string') {
        const t = ctx.schema.getType(resolved);
        return t instanceof GraphQLObjectType ? t : null;
      }
      return resolved;
    }

    // Fall back to isTypeOf on each possible type
    const possibleTypes = ctx.schema.getPossibleTypes(abstractType);
    for (const possibleType of possibleTypes) {
      if (possibleType.isTypeOf) {
        const matches = await possibleType.isTypeOf(value, ctx.contextValue);
        if (matches) return possibleType;
      }
    }

    // Last resort: check __typename property
    if (typeof value === 'object' && value !== null && '__typename' in value) {
      const typeName = (value as Record<string, unknown>).__typename;
      if (typeof typeName === 'string') {
        const t = ctx.schema.getType(typeName);
        return t instanceof GraphQLObjectType ? t : null;
      }
    }

    return null;
  }
}

// ---------------------------------------------------------------------------
// Default field resolver
// ---------------------------------------------------------------------------

export const defaultFieldResolver: Resolver = (source, args, context, info) => {
  if (typeof source === 'object' && source !== null) {
    const value = (source as Record<string, unknown>)[info.fieldName];
    if (typeof value === 'function') {
      return value.call(source, args, context, info);
    }
    return value;
  }
  return undefined;
};

// ---------------------------------------------------------------------------
// Field collection (handles fragments, directives, @skip, @include)
// ---------------------------------------------------------------------------

function collectFields(
  ctx: ExecutionContext,
  parentType: GraphQLObjectType,
  selectionSet: SelectionSetNode,
  visited: Set<string> = new Set(),
): Map<string, FieldNode[]> {
  const fields = new Map<string, FieldNode[]>();

  for (const selection of selectionSet.selections) {
    if (!shouldIncludeNode(ctx, selection)) continue;

    if (selection.kind === 'Field') {
      const responseKey = selection.alias?.value ?? selection.name.value;
      const existing = fields.get(responseKey);
      if (existing) {
        existing.push(selection);
      } else {
        fields.set(responseKey, [selection]);
      }
    } else if (selection.kind === 'InlineFragment') {
      if (selection.typeCondition) {
        const typeConditionName = selection.typeCondition.name.value;
        if (typeConditionName !== parentType.name) {
          // Check if parentType is a subtype
          const condType = ctx.schema.getType(typeConditionName);
          if (condType && (condType instanceof GraphQLUnionType || condType instanceof GraphQLInterfaceType)) {
            if (!ctx.schema.isSubType(condType, parentType)) continue;
          } else if (condType && condType.name !== parentType.name) {
            continue;
          }
        }
      }
      const subFields = collectFields(ctx, parentType, selection.selectionSet, visited);
      for (const [key, nodes] of subFields.entries()) {
        const existing = fields.get(key);
        if (existing) {
          existing.push(...nodes);
        } else {
          fields.set(key, nodes);
        }
      }
    } else if (selection.kind === 'FragmentSpread') {
      const fragName = selection.name.value;
      if (visited.has(fragName)) continue;
      visited.add(fragName);
      const fragment = ctx.fragments[fragName];
      if (!fragment) continue;
      if (fragment.typeCondition.name.value !== parentType.name) {
        const condType = ctx.schema.getType(fragment.typeCondition.name.value);
        if (condType && (condType instanceof GraphQLUnionType || condType instanceof GraphQLInterfaceType)) {
          if (!ctx.schema.isSubType(condType, parentType)) continue;
        } else if (condType && condType.name !== parentType.name) {
          continue;
        }
      }
      const subFields = collectFields(ctx, parentType, fragment.selectionSet, visited);
      for (const [key, nodes] of subFields.entries()) {
        const existing = fields.get(key);
        if (existing) {
          existing.push(...nodes);
        } else {
          fields.set(key, nodes);
        }
      }
    }
  }

  return fields;
}

function shouldIncludeNode(
  ctx: ExecutionContext,
  node: { directives: DirectiveNode[] },
): boolean {
  for (const directive of node.directives) {
    if (directive.name.value === 'skip') {
      const args = resolveDirectiveArgs(ctx, directive);
      if (args.if === true) return false;
    }
    if (directive.name.value === 'include') {
      const args = resolveDirectiveArgs(ctx, directive);
      if (args.if === false) return false;
    }
  }
  return true;
}

function resolveDirectiveArgs(
  ctx: ExecutionContext,
  directive: DirectiveNode,
): Record<string, unknown> {
  const args: Record<string, unknown> = {};
  for (const arg of directive.arguments) {
    args[arg.name.value] = valueFromAst(arg.value, ctx.variableValues);
  }
  return args;
}

// ---------------------------------------------------------------------------
// Argument coercion
// ---------------------------------------------------------------------------

function coerceArgumentValues(
  ctx: ExecutionContext,
  fields: Record<string, FieldDefinition>,
  fieldNode: FieldNode,
): Record<string, unknown> {
  const fieldDef = fields[fieldNode.name.value];
  if (!fieldDef || !fieldDef.args) return {};

  const coerced: Record<string, unknown> = {};
  for (const [argName, argDef] of Object.entries(fieldDef.args)) {
    const argNode = fieldNode.arguments.find((a) => a.name.value === argName);
    if (argNode) {
      coerced[argName] = valueFromAst(argNode.value, ctx.variableValues);
    } else if (argDef.defaultValue !== undefined) {
      coerced[argName] = argDef.defaultValue;
    }
  }
  return coerced;
}

// ---------------------------------------------------------------------------
// Variable coercion
// ---------------------------------------------------------------------------

function coerceVariableValues(
  schema: GraphQLSchema,
  operation: OperationDefinitionNode,
  variableValues: Record<string, unknown>,
): Record<string, unknown> {
  const coerced: Record<string, unknown> = {};
  for (const varDef of operation.variableDefinitions) {
    const varName = varDef.variable.name.value;
    const value = variableValues[varName];
    const type = resolveAstType(varDef.type, schema);

    if (value === undefined || value === null) {
      if (varDef.defaultValue !== undefined) {
        coerced[varName] = valueFromAst(varDef.defaultValue, {});
        continue;
      }
      if (type instanceof GraphQLNonNull) {
        throw new Error(`Variable "$${varName}" of required type "${type.name}" was not provided.`);
      }
      coerced[varName] = null;
    } else {
      coerced[varName] = coerceInputValue(value, type);
    }
  }
  return coerced;
}

function resolveAstType(typeNode: import('./parser.js').TypeNode, schema: GraphQLSchema): GraphQLType {
  if (typeNode.kind === 'NonNullType') {
    return new GraphQLNonNull(resolveAstType(typeNode.type, schema) as Parameters<typeof GraphQLNonNull>[0]);
  }
  if (typeNode.kind === 'ListType') {
    return new GraphQLList(resolveAstType(typeNode.type, schema));
  }
  const typeName = typeNode.name.value;
  const t = schema.getType(typeName);
  if (!t) throw new Error(`Unknown type: ${typeName}`);
  return t;
}

function coerceInputValue(value: unknown, type: GraphQLType): unknown {
  if (type instanceof GraphQLNonNull) {
    if (value === null || value === undefined) throw new Error('Expected non-null value');
    return coerceInputValue(value, type.ofType);
  }
  if (value === null || value === undefined) return null;
  if (type instanceof GraphQLList) {
    if (Array.isArray(value)) {
      return value.map((item) => coerceInputValue(item, type.ofType));
    }
    return [coerceInputValue(value, type.ofType)];
  }
  if (type instanceof GraphQLScalarType) {
    return type.parseValue(value);
  }
  if (type instanceof GraphQLEnumType) {
    return type.parseValue(value);
  }
  if (type instanceof GraphQLInputObjectType) {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new Error(`Expected object for input type ${type.name}`);
    }
    const inputFields = type.getFields();
    const coerced: Record<string, unknown> = {};
    for (const [fieldName, fieldDef] of Object.entries(inputFields)) {
      const fieldValue = (value as Record<string, unknown>)[fieldName];
      const fieldType = resolveTypeRef(fieldDef.type);
      if (fieldValue === undefined) {
        if (fieldDef.defaultValue !== undefined) {
          coerced[fieldName] = fieldDef.defaultValue;
        } else if (fieldType instanceof GraphQLNonNull) {
          throw new Error(`Input field "${fieldName}" is required for type "${type.name}"`);
        } else {
          coerced[fieldName] = null;
        }
      } else {
        coerced[fieldName] = coerceInputValue(fieldValue, fieldType);
      }
    }
    return coerced;
  }
  return value;
}

// ---------------------------------------------------------------------------
// Value-from-AST (resolve ValueNode to JS value)
// ---------------------------------------------------------------------------

export function valueFromAst(valueNode: ValueNode, variables: Record<string, unknown>): unknown {
  switch (valueNode.kind) {
    case 'NullValue': return null;
    case 'BooleanValue': return valueNode.value;
    case 'IntValue': return parseInt(valueNode.value, 10);
    case 'FloatValue': return parseFloat(valueNode.value);
    case 'StringValue': return valueNode.value;
    case 'EnumValue': return valueNode.value;
    case 'Variable': {
      const varName = valueNode.name.value;
      return Object.prototype.hasOwnProperty.call(variables, varName) ? variables[varName] : undefined;
    }
    case 'ListValue':
      return valueNode.values.map((v) => valueFromAst(v, variables));
    case 'ObjectValue': {
      const obj: Record<string, unknown> = {};
      for (const f of valueNode.fields) {
        obj[f.name.value] = valueFromAst(f.value, variables);
      }
      return obj;
    }
  }
}

// ---------------------------------------------------------------------------
// Simple introspection helpers
// ---------------------------------------------------------------------------

function buildSchemaIntrospection(schema: GraphQLSchema): Record<string, unknown> {
  const types: unknown[] = [];
  for (const [, type] of schema.getTypeMap()) {
    types.push(buildTypeIntrospection(type));
  }
  return {
    types,
    queryType: { name: schema.query.name },
    mutationType: schema.mutation ? { name: schema.mutation.name } : null,
    subscriptionType: schema.subscription ? { name: schema.subscription.name } : null,
    directives: schema.directives.map((d) => ({
      name: d.name,
      description: d.description ?? null,
      locations: d.locations,
      args: d.args
        ? Object.entries(d.args).map(([name, arg]) => ({
            name,
            description: arg.description ?? null,
            type: buildTypeRef(resolveTypeRef(arg.type)),
            defaultValue: arg.defaultValue ?? null,
          }))
        : [],
    })),
  };
}

function buildTypeIntrospection(type: GraphQLNamedType | undefined): Record<string, unknown> | null {
  if (!type) return null;
  const base: Record<string, unknown> = { name: type.name, description: (type as { description?: string }).description ?? null };

  if (type instanceof GraphQLObjectType) {
    base.kind = 'OBJECT';
    base.fields = Object.entries(type.getFields()).map(([name, field]) => ({
      name,
      description: field.description ?? null,
      args: field.args
        ? Object.entries(field.args).map(([aName, arg]) => ({
            name: aName,
            description: arg.description ?? null,
            type: buildTypeRef(resolveTypeRef(arg.type)),
            defaultValue: arg.defaultValue ?? null,
          }))
        : [],
      type: buildTypeRef(resolveTypeRef(field.type)),
      isDeprecated: !!field.deprecationReason,
      deprecationReason: field.deprecationReason ?? null,
    }));
    base.interfaces = type.getInterfaces().map((i) => ({ name: i.name }));
  } else if (type instanceof GraphQLScalarType) {
    base.kind = 'SCALAR';
  } else if (type instanceof GraphQLEnumType) {
    base.kind = 'ENUM';
    base.enumValues = type.getValues().map((v) => ({
      name: v.name,
      description: v.description ?? null,
      isDeprecated: !!v.deprecationReason,
      deprecationReason: v.deprecationReason ?? null,
    }));
  } else if (type instanceof GraphQLUnionType) {
    base.kind = 'UNION';
    base.possibleTypes = type.getTypes().map((t) => ({ name: t.name }));
  } else if (type instanceof GraphQLInterfaceType) {
    base.kind = 'INTERFACE';
    base.fields = Object.entries(type.getFields()).map(([name, field]) => ({
      name,
      description: field.description ?? null,
      type: buildTypeRef(resolveTypeRef(field.type)),
    }));
    base.possibleTypes = [];
  } else if (type instanceof GraphQLInputObjectType) {
    base.kind = 'INPUT_OBJECT';
    base.inputFields = Object.entries(type.getFields()).map(([name, field]) => ({
      name,
      description: field.description ?? null,
      type: buildTypeRef(resolveTypeRef(field.type)),
      defaultValue: field.defaultValue ?? null,
    }));
  }
  return base;
}

function buildTypeRef(type: GraphQLType): Record<string, unknown> {
  if (type instanceof GraphQLNonNull) {
    return { kind: 'NON_NULL', ofType: buildTypeRef(type.ofType) };
  }
  if (type instanceof GraphQLList) {
    return { kind: 'LIST', ofType: buildTypeRef(type.ofType) };
  }
  return { kind: (type as GraphQLNamedType).kind, name: type.name };
}

// ---------------------------------------------------------------------------
// Public execute function
// ---------------------------------------------------------------------------

const _executor = new Executor();

/**
 * Execute a GraphQL operation against a schema.
 *
 * @example
 * const result = await execute({ schema, document: parse(query), variableValues: { id: '1' } });
 */
export async function execute(args: ExecutionArgs): Promise<ExecutionResult> {
  return _executor.execute(args);
}
