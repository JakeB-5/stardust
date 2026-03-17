/**
 * @stardust/graphql - Query Validator
 *
 * Validates a parsed GraphQL document against a schema.
 * Checks field existence, argument types, fragment validity,
 * variable usage, depth limits, and query complexity.
 */

import {
  GraphQLSchema,
  GraphQLObjectType,
  GraphQLInterfaceType,
  GraphQLUnionType,
  GraphQLInputObjectType,
  GraphQLScalarType,
  GraphQLEnumType,
  GraphQLList,
  GraphQLNonNull,
  type GraphQLType,
  type GraphQLNamedType,
  resolveTypeRef,
} from './types.js';
import type {
  DocumentNode,
  OperationDefinitionNode,
  FragmentDefinitionNode,
  SelectionSetNode,
  SelectionNode,
  FieldNode,
  FragmentSpreadNode,
  InlineFragmentNode,
  ArgumentNode,
  DirectiveNode,
  VariableDefinitionNode,
  TypeNode,
  ValueNode,
} from './parser.js';

// ---------------------------------------------------------------------------
// Validation error
// ---------------------------------------------------------------------------

export interface ValidationError {
  message: string;
  locations?: Array<{ line: number; column: number }>;
  path?: string[];
}

export class GraphQLValidationError extends Error {
  readonly errors: ValidationError[];

  constructor(errors: ValidationError[]) {
    super(errors.map((e) => e.message).join('\n'));
    this.name = 'GraphQLValidationError';
    this.errors = errors;
  }
}

// ---------------------------------------------------------------------------
// Validator options
// ---------------------------------------------------------------------------

export interface ValidatorOptions {
  /** Maximum query depth (default: unlimited) */
  maxDepth?: number;
  /** Maximum query complexity (default: unlimited) */
  maxComplexity?: number;
  /** Complexity cost per field (default: 1) */
  fieldComplexity?: number | ((fieldName: string, parentType: string) => number);
}

// ---------------------------------------------------------------------------
// Validation context
// ---------------------------------------------------------------------------

interface ValidationContext {
  schema: GraphQLSchema;
  document: DocumentNode;
  fragments: Record<string, FragmentDefinitionNode>;
  operations: OperationDefinitionNode[];
  errors: ValidationError[];
  options: Required<ValidatorOptions>;
}

// ---------------------------------------------------------------------------
// Validator class
// ---------------------------------------------------------------------------

export class Validator {
  /**
   * Validate a document against a schema.
   * Returns an array of validation errors (empty means valid).
   */
  validate(schema: GraphQLSchema, document: DocumentNode, options?: ValidatorOptions): ValidationError[] {
    const fragments: Record<string, FragmentDefinitionNode> = {};
    const operations: OperationDefinitionNode[] = [];

    for (const def of document.definitions) {
      if (def.kind === 'FragmentDefinition') {
        fragments[def.name.value] = def;
      } else if (def.kind === 'OperationDefinition') {
        operations.push(def);
      }
    }

    const ctx: ValidationContext = {
      schema,
      document,
      fragments,
      operations,
      errors: [],
      options: {
        maxDepth: options?.maxDepth ?? Infinity,
        maxComplexity: options?.maxComplexity ?? Infinity,
        fieldComplexity: options?.fieldComplexity ?? 1,
      },
    };

    // Run all validation rules
    this._validateOperations(ctx);
    this._validateFragments(ctx);
    this._validateFragmentCycles(ctx);
    this._validateOperationNames(ctx);

    if (ctx.options.maxComplexity < Infinity) {
      this._validateComplexity(ctx);
    }

    return ctx.errors;
  }

  // -------------------------------------------------------------------------
  // Operations
  // -------------------------------------------------------------------------

  private _validateOperations(ctx: ValidationContext): void {
    for (const op of ctx.operations) {
      const rootType = this._getRootType(ctx, op);
      if (!rootType) {
        ctx.errors.push({
          message: `Schema does not define a ${op.operation} type.`,
          locations: op.loc ? [{ line: op.loc.line, column: op.loc.column }] : undefined,
        });
        continue;
      }
      // Validate variable definitions
      const varTypes = this._validateVariableDefinitions(ctx, op);
      // Validate selection set
      this._validateSelectionSet(ctx, rootType, op.selectionSet, [], 0, varTypes, new Set());
    }
  }

  private _getRootType(ctx: ValidationContext, op: OperationDefinitionNode): GraphQLObjectType | null {
    switch (op.operation) {
      case 'query': return ctx.schema.query;
      case 'mutation': return ctx.schema.mutation ?? null;
      case 'subscription': return ctx.schema.subscription ?? null;
    }
  }

  private _validateVariableDefinitions(
    ctx: ValidationContext,
    op: OperationDefinitionNode,
  ): Map<string, GraphQLType> {
    const varTypes = new Map<string, GraphQLType>();
    for (const varDef of op.variableDefinitions) {
      const varName = varDef.variable.name.value;
      const type = this._resolveTypeNode(ctx, varDef.type);
      if (!type) {
        ctx.errors.push({
          message: `Unknown type for variable "$${varName}".`,
          locations: varDef.loc ? [{ line: varDef.loc.line, column: varDef.loc.column }] : undefined,
        });
        continue;
      }
      // Variable types must be input types
      if (!isInputType(type)) {
        ctx.errors.push({
          message: `Variable "$${varName}" must be an input type, got "${type.name}".`,
          locations: varDef.loc ? [{ line: varDef.loc.line, column: varDef.loc.column }] : undefined,
        });
        continue;
      }
      varTypes.set(varName, type);
    }
    return varTypes;
  }

  private _resolveTypeNode(ctx: ValidationContext, typeNode: TypeNode): GraphQLType | null {
    if (typeNode.kind === 'NonNullType') {
      const inner = this._resolveTypeNode(ctx, typeNode.type);
      return inner ? new GraphQLNonNull(inner as Parameters<typeof GraphQLNonNull>[0]) : null;
    }
    if (typeNode.kind === 'ListType') {
      const inner = this._resolveTypeNode(ctx, typeNode.type);
      return inner ? new GraphQLList(inner) : null;
    }
    return ctx.schema.getType(typeNode.name.value) ?? null;
  }

  // -------------------------------------------------------------------------
  // Selection sets
  // -------------------------------------------------------------------------

  private _validateSelectionSet(
    ctx: ValidationContext,
    parentType: GraphQLObjectType | GraphQLInterfaceType | GraphQLUnionType,
    selectionSet: SelectionSetNode,
    path: string[],
    depth: number,
    varTypes: Map<string, GraphQLType>,
    visitedFragments: Set<string>,
  ): void {
    if (depth > ctx.options.maxDepth) {
      ctx.errors.push({ message: `Query depth ${depth} exceeds maximum allowed depth ${ctx.options.maxDepth}.`, path });
      return;
    }

    for (const selection of selectionSet.selections) {
      this._validateSelection(ctx, parentType, selection, path, depth, varTypes, visitedFragments);
    }
  }

  private _validateSelection(
    ctx: ValidationContext,
    parentType: GraphQLObjectType | GraphQLInterfaceType | GraphQLUnionType,
    selection: SelectionNode,
    path: string[],
    depth: number,
    varTypes: Map<string, GraphQLType>,
    visitedFragments: Set<string>,
  ): void {
    if (selection.kind === 'Field') {
      this._validateField(ctx, parentType, selection, path, depth, varTypes, visitedFragments);
    } else if (selection.kind === 'FragmentSpread') {
      this._validateFragmentSpread(ctx, parentType, selection, path, depth, varTypes, visitedFragments);
    } else if (selection.kind === 'InlineFragment') {
      this._validateInlineFragment(ctx, parentType, selection, path, depth, varTypes, visitedFragments);
    }
  }

  private _validateField(
    ctx: ValidationContext,
    parentType: GraphQLObjectType | GraphQLInterfaceType | GraphQLUnionType,
    fieldNode: FieldNode,
    path: string[],
    depth: number,
    varTypes: Map<string, GraphQLType>,
    visitedFragments: Set<string>,
  ): void {
    const fieldName = fieldNode.name.value;

    // Meta-fields are always valid
    if (fieldName === '__typename' || fieldName === '__schema' || fieldName === '__type') {
      this._validateDirectives(ctx, fieldNode.directives, varTypes);
      return;
    }

    // Union types only allow __typename
    if (parentType instanceof GraphQLUnionType) {
      ctx.errors.push({
        message: `Cannot query field "${fieldName}" on type "${parentType.name}". Did you mean to use a fragment?`,
        path: [...path, fieldName],
        locations: fieldNode.loc ? [{ line: fieldNode.loc.line, column: fieldNode.loc.column }] : undefined,
      });
      return;
    }

    const fields = parentType.getFields();
    const fieldDef = fields[fieldName];

    if (!fieldDef) {
      ctx.errors.push({
        message: `Field "${fieldName}" does not exist on type "${parentType.name}".`,
        path: [...path, fieldName],
        locations: fieldNode.loc ? [{ line: fieldNode.loc.line, column: fieldNode.loc.column }] : undefined,
      });
      return;
    }

    // Validate arguments
    this._validateArguments(ctx, fieldNode, fieldDef.args ?? {}, varTypes, [...path, fieldName]);

    // Validate directives
    this._validateDirectives(ctx, fieldNode.directives, varTypes);

    // Recurse into selection set if present
    const returnType = resolveTypeRef(fieldDef.type);
    const namedType = returnType.unwrap();

    if (fieldNode.selectionSet) {
      if (
        namedType instanceof GraphQLObjectType ||
        namedType instanceof GraphQLInterfaceType ||
        namedType instanceof GraphQLUnionType
      ) {
        this._validateSelectionSet(
          ctx,
          namedType,
          fieldNode.selectionSet,
          [...path, fieldName],
          depth + 1,
          varTypes,
          visitedFragments,
        );
      } else {
        ctx.errors.push({
          message: `Field "${fieldName}" of type "${namedType.name}" must not have a selection (scalar/enum types have no sub-fields).`,
          path: [...path, fieldName],
          locations: fieldNode.selectionSet.loc
            ? [{ line: fieldNode.selectionSet.loc.line, column: fieldNode.selectionSet.loc.column }]
            : undefined,
        });
      }
    } else if (
      namedType instanceof GraphQLObjectType ||
      namedType instanceof GraphQLInterfaceType ||
      namedType instanceof GraphQLUnionType
    ) {
      ctx.errors.push({
        message: `Field "${fieldName}" of type "${namedType.name}" must have a selection of sub-fields.`,
        path: [...path, fieldName],
        locations: fieldNode.loc ? [{ line: fieldNode.loc.line, column: fieldNode.loc.column }] : undefined,
      });
    }
  }

  private _validateFragmentSpread(
    ctx: ValidationContext,
    parentType: GraphQLObjectType | GraphQLInterfaceType | GraphQLUnionType,
    spread: FragmentSpreadNode,
    path: string[],
    depth: number,
    varTypes: Map<string, GraphQLType>,
    visitedFragments: Set<string>,
  ): void {
    const fragName = spread.name.value;
    if (!ctx.fragments[fragName]) {
      ctx.errors.push({
        message: `Unknown fragment "${fragName}".`,
        path,
        locations: spread.loc ? [{ line: spread.loc.line, column: spread.loc.column }] : undefined,
      });
      return;
    }
    if (visitedFragments.has(fragName)) return; // cycle already detected elsewhere
    const fragment = ctx.fragments[fragName]!;
    const fragType = ctx.schema.getType(fragment.typeCondition.name.value);
    if (!fragType) {
      ctx.errors.push({
        message: `Unknown type condition "${fragment.typeCondition.name.value}" in fragment "${fragName}".`,
        path,
        locations: fragment.loc ? [{ line: fragment.loc.line, column: fragment.loc.column }] : undefined,
      });
      return;
    }
    if (
      fragType instanceof GraphQLObjectType ||
      fragType instanceof GraphQLInterfaceType ||
      fragType instanceof GraphQLUnionType
    ) {
      const newVisited = new Set(visitedFragments);
      newVisited.add(fragName);
      this._validateSelectionSet(ctx, fragType, fragment.selectionSet, path, depth, varTypes, newVisited);
    }
    this._validateDirectives(ctx, spread.directives, varTypes);
  }

  private _validateInlineFragment(
    ctx: ValidationContext,
    parentType: GraphQLObjectType | GraphQLInterfaceType | GraphQLUnionType,
    fragment: InlineFragmentNode,
    path: string[],
    depth: number,
    varTypes: Map<string, GraphQLType>,
    visitedFragments: Set<string>,
  ): void {
    let fragmentType: GraphQLObjectType | GraphQLInterfaceType | GraphQLUnionType = parentType;
    if (fragment.typeCondition) {
      const condType = ctx.schema.getType(fragment.typeCondition.name.value);
      if (!condType) {
        ctx.errors.push({
          message: `Unknown type condition "${fragment.typeCondition.name.value}".`,
          path,
          locations: fragment.loc ? [{ line: fragment.loc.line, column: fragment.loc.column }] : undefined,
        });
        return;
      }
      if (
        condType instanceof GraphQLObjectType ||
        condType instanceof GraphQLInterfaceType ||
        condType instanceof GraphQLUnionType
      ) {
        fragmentType = condType;
      } else {
        ctx.errors.push({
          message: `Type condition "${condType.name}" must be a composite type.`,
          path,
          locations: fragment.loc ? [{ line: fragment.loc.line, column: fragment.loc.column }] : undefined,
        });
        return;
      }
    }
    this._validateDirectives(ctx, fragment.directives, varTypes);
    this._validateSelectionSet(ctx, fragmentType, fragment.selectionSet, path, depth, varTypes, visitedFragments);
  }

  // -------------------------------------------------------------------------
  // Arguments
  // -------------------------------------------------------------------------

  private _validateArguments(
    ctx: ValidationContext,
    fieldNode: FieldNode,
    argDefs: Record<string, { type: import('./types.js').TypeRef; defaultValue?: unknown; description?: string }>,
    varTypes: Map<string, GraphQLType>,
    path: string[],
  ): void {
    // Check for unknown arguments
    for (const argNode of fieldNode.arguments) {
      if (!argDefs[argNode.name.value]) {
        ctx.errors.push({
          message: `Unknown argument "${argNode.name.value}" on field "${fieldNode.name.value}".`,
          path,
          locations: argNode.loc ? [{ line: argNode.loc.line, column: argNode.loc.column }] : undefined,
        });
      }
    }

    // Check required arguments are present
    for (const [argName, argDef] of Object.entries(argDefs)) {
      const type = resolveTypeRef(argDef.type);
      const argNode = fieldNode.arguments.find((a) => a.name.value === argName);
      if (!argNode) {
        if (type instanceof GraphQLNonNull && argDef.defaultValue === undefined) {
          ctx.errors.push({
            message: `Required argument "${argName}" was not provided for field "${fieldNode.name.value}".`,
            path,
            locations: fieldNode.loc ? [{ line: fieldNode.loc.line, column: fieldNode.loc.column }] : undefined,
          });
        }
      } else {
        // Validate argument value type
        this._validateValueType(ctx, argNode.value, type, varTypes, [...path, argName]);
      }
    }
  }

  private _validateValueType(
    ctx: ValidationContext,
    valueNode: ValueNode,
    expectedType: GraphQLType,
    varTypes: Map<string, GraphQLType>,
    path: string[],
  ): void {
    if (expectedType instanceof GraphQLNonNull) {
      if (valueNode.kind === 'NullValue') {
        ctx.errors.push({
          message: `Cannot pass null for non-nullable argument at path: ${path.join('.')}.`,
          path,
        });
        return;
      }
      this._validateValueType(ctx, valueNode, expectedType.ofType, varTypes, path);
      return;
    }

    if (valueNode.kind === 'NullValue') return; // null is valid for nullable
    if (valueNode.kind === 'Variable') {
      const varType = varTypes.get(valueNode.name.value);
      if (!varType) {
        ctx.errors.push({
          message: `Variable "$${valueNode.name.value}" is not defined.`,
          path,
          locations: valueNode.loc ? [{ line: valueNode.loc.line, column: valueNode.loc.column }] : undefined,
        });
      }
      return; // Type compatibility of variable will be checked at runtime
    }

    if (expectedType instanceof GraphQLList) {
      if (valueNode.kind === 'ListValue') {
        for (const item of valueNode.values) {
          this._validateValueType(ctx, item, expectedType.ofType, varTypes, path);
        }
      } else {
        // Coercion: single value treated as list
        this._validateValueType(ctx, valueNode, expectedType.ofType, varTypes, path);
      }
      return;
    }

    if (expectedType instanceof GraphQLScalarType) return; // Trust scalar parsing
    if (expectedType instanceof GraphQLEnumType) {
      if (valueNode.kind !== 'EnumValue') {
        ctx.errors.push({ message: `Expected enum value at path: ${path.join('.')}.`, path });
      }
      return;
    }
    if (expectedType instanceof GraphQLInputObjectType) {
      if (valueNode.kind !== 'ObjectValue') {
        ctx.errors.push({ message: `Expected object value for input type "${expectedType.name}" at path: ${path.join('.')}.`, path });
        return;
      }
      const inputFields = expectedType.getFields();
      for (const field of valueNode.fields) {
        if (!inputFields[field.name.value]) {
          ctx.errors.push({
            message: `Unknown field "${field.name.value}" on input type "${expectedType.name}".`,
            path: [...path, field.name.value],
          });
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Directives
  // -------------------------------------------------------------------------

  private _validateDirectives(
    ctx: ValidationContext,
    directives: DirectiveNode[],
    varTypes: Map<string, GraphQLType>,
  ): void {
    for (const directive of directives) {
      const name = directive.name.value;
      const schemaDef = ctx.schema.directives.find((d) => d.name === name);
      if (!schemaDef) {
        ctx.errors.push({
          message: `Unknown directive "@${name}".`,
          locations: directive.loc ? [{ line: directive.loc.line, column: directive.loc.column }] : undefined,
        });
        continue;
      }
      // Validate directive arguments
      if (schemaDef.args) {
        for (const [argName, argDef] of Object.entries(schemaDef.args)) {
          const argNode = directive.arguments.find((a) => a.name.value === argName);
          const argType = resolveTypeRef(argDef.type);
          if (!argNode && argType instanceof GraphQLNonNull && argDef.defaultValue === undefined) {
            ctx.errors.push({
              message: `Required argument "${argName}" on directive "@${name}" was not provided.`,
              locations: directive.loc ? [{ line: directive.loc.line, column: directive.loc.column }] : undefined,
            });
          }
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // Fragments
  // -------------------------------------------------------------------------

  private _validateFragments(ctx: ValidationContext): void {
    for (const [fragName, fragment] of Object.entries(ctx.fragments)) {
      const condType = ctx.schema.getType(fragment.typeCondition.name.value);
      if (!condType) {
        ctx.errors.push({
          message: `Unknown type "${fragment.typeCondition.name.value}" in fragment "${fragName}".`,
          locations: fragment.loc ? [{ line: fragment.loc.line, column: fragment.loc.column }] : undefined,
        });
      }
    }

    // Check for unused fragments
    const usedFragments = new Set<string>();
    for (const op of ctx.operations) {
      collectUsedFragments(op.selectionSet, ctx.fragments, usedFragments);
    }
    for (const fragName of Object.keys(ctx.fragments)) {
      if (!usedFragments.has(fragName)) {
        ctx.errors.push({
          message: `Fragment "${fragName}" is defined but never used.`,
          locations: ctx.fragments[fragName]!.loc
            ? [{ line: ctx.fragments[fragName]!.loc!.line, column: ctx.fragments[fragName]!.loc!.column }]
            : undefined,
        });
      }
    }
  }

  private _validateFragmentCycles(ctx: ValidationContext): void {
    const visited = new Set<string>();
    const onPath = new Set<string>();

    const visit = (fragName: string): boolean => {
      if (onPath.has(fragName)) {
        ctx.errors.push({ message: `Fragment "${fragName}" contains a circular reference.` });
        return true;
      }
      if (visited.has(fragName)) return false;
      visited.add(fragName);
      onPath.add(fragName);
      const fragment = ctx.fragments[fragName];
      if (fragment) {
        const nested = getFragmentSpreads(fragment.selectionSet);
        for (const name of nested) {
          if (visit(name)) {
            onPath.delete(fragName);
            return true;
          }
        }
      }
      onPath.delete(fragName);
      return false;
    };

    for (const fragName of Object.keys(ctx.fragments)) {
      visit(fragName);
    }
  }

  // -------------------------------------------------------------------------
  // Operation name uniqueness
  // -------------------------------------------------------------------------

  private _validateOperationNames(ctx: ValidationContext): void {
    const names = new Map<string, number>();
    for (const op of ctx.operations) {
      if (op.name) {
        const count = names.get(op.name.value) ?? 0;
        names.set(op.name.value, count + 1);
      }
    }
    for (const [name, count] of names.entries()) {
      if (count > 1) {
        ctx.errors.push({ message: `Operation "${name}" is defined more than once.` });
      }
    }

    // Multiple anonymous operations are not allowed
    const anonymous = ctx.operations.filter((op) => !op.name);
    if (anonymous.length > 1) {
      ctx.errors.push({ message: 'This document contains multiple anonymous operations. Operations must each be uniquely named.' });
    }
    if (anonymous.length === 1 && ctx.operations.length > 1) {
      ctx.errors.push({ message: 'An anonymous operation must be the only operation in a document.' });
    }
  }

  // -------------------------------------------------------------------------
  // Complexity
  // -------------------------------------------------------------------------

  private _validateComplexity(ctx: ValidationContext): void {
    for (const op of ctx.operations) {
      const rootType = this._getRootType(ctx, op);
      if (!rootType) continue;
      const complexity = this._computeComplexity(ctx, rootType, op.selectionSet, new Set());
      if (complexity > ctx.options.maxComplexity) {
        ctx.errors.push({
          message: `Query complexity ${complexity} exceeds maximum allowed complexity ${ctx.options.maxComplexity}.`,
          locations: op.loc ? [{ line: op.loc.line, column: op.loc.column }] : undefined,
        });
      }
    }
  }

  private _computeComplexity(
    ctx: ValidationContext,
    parentType: GraphQLObjectType | GraphQLInterfaceType | GraphQLUnionType,
    selectionSet: SelectionSetNode,
    visitedFragments: Set<string>,
  ): number {
    let total = 0;
    for (const selection of selectionSet.selections) {
      if (selection.kind === 'Field') {
        const cost =
          typeof ctx.options.fieldComplexity === 'function'
            ? ctx.options.fieldComplexity(selection.name.value, parentType.name)
            : ctx.options.fieldComplexity;
        total += cost;
        if (selection.selectionSet && !(parentType instanceof GraphQLUnionType)) {
          const fieldDef = (parentType as GraphQLObjectType | GraphQLInterfaceType).getFields()[selection.name.value];
          if (fieldDef) {
            const returnType = resolveTypeRef(fieldDef.type).unwrap();
            if (
              returnType instanceof GraphQLObjectType ||
              returnType instanceof GraphQLInterfaceType ||
              returnType instanceof GraphQLUnionType
            ) {
              total += this._computeComplexity(ctx, returnType, selection.selectionSet, visitedFragments);
            }
          }
        }
      } else if (selection.kind === 'FragmentSpread') {
        const fragName = selection.name.value;
        if (!visitedFragments.has(fragName) && ctx.fragments[fragName]) {
          const newVisited = new Set(visitedFragments);
          newVisited.add(fragName);
          const fragType = ctx.schema.getType(ctx.fragments[fragName]!.typeCondition.name.value);
          if (
            fragType instanceof GraphQLObjectType ||
            fragType instanceof GraphQLInterfaceType ||
            fragType instanceof GraphQLUnionType
          ) {
            total += this._computeComplexity(ctx, fragType, ctx.fragments[fragName]!.selectionSet, newVisited);
          }
        }
      } else if (selection.kind === 'InlineFragment') {
        if (selection.typeCondition) {
          const condType = ctx.schema.getType(selection.typeCondition.name.value);
          if (
            condType instanceof GraphQLObjectType ||
            condType instanceof GraphQLInterfaceType ||
            condType instanceof GraphQLUnionType
          ) {
            total += this._computeComplexity(ctx, condType, selection.selectionSet, visitedFragments);
          }
        } else {
          total += this._computeComplexity(ctx, parentType, selection.selectionSet, visitedFragments);
        }
      }
    }
    return total;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function isInputType(type: GraphQLType): boolean {
  const named = type.unwrap();
  return (
    named instanceof GraphQLScalarType ||
    named instanceof GraphQLEnumType ||
    named instanceof GraphQLInputObjectType
  );
}

function collectUsedFragments(
  selectionSet: SelectionSetNode,
  fragments: Record<string, FragmentDefinitionNode>,
  used: Set<string>,
): void {
  for (const sel of selectionSet.selections) {
    if (sel.kind === 'FragmentSpread') {
      if (!used.has(sel.name.value)) {
        used.add(sel.name.value);
        const frag = fragments[sel.name.value];
        if (frag) collectUsedFragments(frag.selectionSet, fragments, used);
      }
    } else if (sel.kind === 'InlineFragment') {
      collectUsedFragments(sel.selectionSet, fragments, used);
    } else if (sel.kind === 'Field' && sel.selectionSet) {
      collectUsedFragments(sel.selectionSet, fragments, used);
    }
  }
}

function getFragmentSpreads(selectionSet: SelectionSetNode): string[] {
  const spreads: string[] = [];
  for (const sel of selectionSet.selections) {
    if (sel.kind === 'FragmentSpread') {
      spreads.push(sel.name.value);
    } else if (sel.kind === 'InlineFragment') {
      spreads.push(...getFragmentSpreads(sel.selectionSet));
    } else if (sel.kind === 'Field' && sel.selectionSet) {
      spreads.push(...getFragmentSpreads(sel.selectionSet));
    }
  }
  return spreads;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

const _validator = new Validator();

/**
 * Validate a parsed document against a schema.
 * Returns an array of validation errors (empty = valid).
 *
 * @example
 * const errors = validate(schema, document);
 * if (errors.length > 0) throw new GraphQLValidationError(errors);
 */
export function validate(
  schema: GraphQLSchema,
  document: DocumentNode,
  options?: ValidatorOptions,
): ValidationError[] {
  return _validator.validate(schema, document, options);
}

/**
 * Calculate the complexity score of a document.
 */
export function calculateComplexity(
  schema: GraphQLSchema,
  document: DocumentNode,
  fieldComplexity?: number | ((fieldName: string, parentType: string) => number),
): number {
  const v = new Validator();
  let maxScore = 0;
  const fragments: Record<string, FragmentDefinitionNode> = {};
  const operations: OperationDefinitionNode[] = [];

  for (const def of document.definitions) {
    if (def.kind === 'FragmentDefinition') fragments[def.name.value] = def;
    else if (def.kind === 'OperationDefinition') operations.push(def);
  }

  for (const op of operations) {
    const rootType =
      op.operation === 'query'
        ? schema.query
        : op.operation === 'mutation'
          ? schema.mutation
          : schema.subscription;
    if (!rootType) continue;
    const ctx = {
      schema,
      document,
      fragments,
      operations,
      errors: [],
      options: {
        maxDepth: Infinity,
        maxComplexity: Infinity,
        fieldComplexity: fieldComplexity ?? 1,
      },
    };
    const score = (v as unknown as {
      _computeComplexity(ctx: typeof ctx, parentType: GraphQLObjectType, selectionSet: import('./parser.js').SelectionSetNode, visited: Set<string>): number;
    })._computeComplexity(ctx, rootType, op.selectionSet, new Set());
    if (score > maxScore) maxScore = score;
  }
  return maxScore;
}

export type { OperationDefinitionNode, FragmentDefinitionNode };
