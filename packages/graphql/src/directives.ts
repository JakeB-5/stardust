/**
 * @stardust/graphql - Directives
 *
 * Built-in directives (@skip, @include, @deprecated) and custom directive support.
 * Schema directives can transform type definitions at build time.
 */

import {
  GraphQLSchema,
  GraphQLObjectType,
  GraphQLInterfaceType,
  GraphQLInputObjectType,
  GraphQLEnumType,
  GraphQLScalarType,
  GraphQLUnionType,
  type GraphQLNamedType,
  type GraphQLDirectiveType,
  type ArgumentDefinition,
  GraphQLBoolean,
  GraphQLString,
  GraphQLNonNull,
  resolveTypeRef,
} from './types.js';
import type { DocumentNode, DirectiveNode, ValueNode } from './parser.js';

// ---------------------------------------------------------------------------
// Directive location constants
// ---------------------------------------------------------------------------

export const DirectiveLocation = {
  // Executable directive locations
  QUERY: 'QUERY',
  MUTATION: 'MUTATION',
  SUBSCRIPTION: 'SUBSCRIPTION',
  FIELD: 'FIELD',
  FRAGMENT_DEFINITION: 'FRAGMENT_DEFINITION',
  FRAGMENT_SPREAD: 'FRAGMENT_SPREAD',
  INLINE_FRAGMENT: 'INLINE_FRAGMENT',
  VARIABLE_DEFINITION: 'VARIABLE_DEFINITION',

  // Type system directive locations
  SCHEMA: 'SCHEMA',
  SCALAR: 'SCALAR',
  OBJECT: 'OBJECT',
  FIELD_DEFINITION: 'FIELD_DEFINITION',
  ARGUMENT_DEFINITION: 'ARGUMENT_DEFINITION',
  INTERFACE: 'INTERFACE',
  UNION: 'UNION',
  ENUM: 'ENUM',
  ENUM_VALUE: 'ENUM_VALUE',
  INPUT_OBJECT: 'INPUT_OBJECT',
  INPUT_FIELD_DEFINITION: 'INPUT_FIELD_DEFINITION',
} as const;

export type DirectiveLocationValue = (typeof DirectiveLocation)[keyof typeof DirectiveLocation];

// ---------------------------------------------------------------------------
// Built-in directive definitions
// ---------------------------------------------------------------------------

export const SkipDirective: GraphQLDirectiveType = {
  name: 'skip',
  description: 'Directs the executor to skip this field or fragment when the `if` argument is true.',
  locations: [DirectiveLocation.FIELD, DirectiveLocation.FRAGMENT_SPREAD, DirectiveLocation.INLINE_FRAGMENT],
  args: {
    if: {
      type: new GraphQLNonNull(GraphQLBoolean),
      description: 'Skipped when true.',
    },
  },
};

export const IncludeDirective: GraphQLDirectiveType = {
  name: 'include',
  description: 'Directs the executor to include this field or fragment only when the `if` argument is true.',
  locations: [DirectiveLocation.FIELD, DirectiveLocation.FRAGMENT_SPREAD, DirectiveLocation.INLINE_FRAGMENT],
  args: {
    if: {
      type: new GraphQLNonNull(GraphQLBoolean),
      description: 'Included when true.',
    },
  },
};

export const DeprecatedDirective: GraphQLDirectiveType = {
  name: 'deprecated',
  description: 'Marks an element of a GraphQL schema as no longer supported.',
  locations: [
    DirectiveLocation.FIELD_DEFINITION,
    DirectiveLocation.ARGUMENT_DEFINITION,
    DirectiveLocation.INPUT_FIELD_DEFINITION,
    DirectiveLocation.ENUM_VALUE,
  ],
  args: {
    reason: {
      type: GraphQLString,
      description: 'Explains why this element was deprecated.',
      defaultValue: 'No longer supported',
    },
  },
};

export const SpecifiedByDirective: GraphQLDirectiveType = {
  name: 'specifiedBy',
  description: 'Exposes a URL that specifies the behaviour of this scalar.',
  locations: [DirectiveLocation.SCALAR],
  args: {
    url: {
      type: new GraphQLNonNull(GraphQLString),
      description: 'The URL that specifies the behaviour of this scalar.',
    },
  },
};

export const builtInDirectives: GraphQLDirectiveType[] = [
  SkipDirective,
  IncludeDirective,
  DeprecatedDirective,
  SpecifiedByDirective,
];

// ---------------------------------------------------------------------------
// Custom directive definition builder
// ---------------------------------------------------------------------------

export interface CustomDirectiveConfig {
  name: string;
  description?: string;
  locations: DirectiveLocationValue[];
  args?: Record<string, ArgumentDefinition>;
  isRepeatable?: boolean;
}

/**
 * Create a custom directive definition.
 *
 * @example
 * const authDirective = createDirective({
 *   name: 'auth',
 *   locations: [DirectiveLocation.FIELD_DEFINITION],
 *   args: {
 *     requires: { type: RoleEnum }
 *   }
 * });
 */
export function createDirective(config: CustomDirectiveConfig): GraphQLDirectiveType {
  return {
    name: config.name,
    description: config.description,
    locations: config.locations,
    args: config.args,
    isRepeatable: config.isRepeatable,
  };
}

// ---------------------------------------------------------------------------
// Schema directive transformer
// ---------------------------------------------------------------------------

export interface SchemaDirectiveTransformer {
  /** Directive name this transformer handles */
  directiveName: string;
  /**
   * Called for each type that has this directive applied.
   * Return the (potentially modified) type or undefined to keep original.
   */
  visitObject?: (type: GraphQLObjectType, args: Record<string, unknown>) => GraphQLObjectType | void;
  visitInterface?: (type: GraphQLInterfaceType, args: Record<string, unknown>) => GraphQLInterfaceType | void;
  visitInputObject?: (type: GraphQLInputObjectType, args: Record<string, unknown>) => GraphQLInputObjectType | void;
  visitEnum?: (type: GraphQLEnumType, args: Record<string, unknown>) => GraphQLEnumType | void;
  visitScalar?: (type: GraphQLScalarType, args: Record<string, unknown>) => GraphQLScalarType | void;
  visitUnion?: (type: GraphQLUnionType, args: Record<string, unknown>) => GraphQLUnionType | void;
}

/**
 * Apply schema-level directive transformers to a schema.
 * This is a hook point for tools like auth, caching, etc.
 *
 * @example
 * const schema = applySchemaDirectives(schema, [authTransformer]);
 */
export function applySchemaDirectives(
  schema: GraphQLSchema,
  transformers: SchemaDirectiveTransformer[],
): GraphQLSchema {
  // This is a no-op for now — schema directives in SDL are not parsed at runtime
  // by this code-first builder. This hook exists for programmatic transforms.
  return schema;
}

// ---------------------------------------------------------------------------
// Directive argument resolver (for runtime use)
// ---------------------------------------------------------------------------

/**
 * Extract argument values from a directive node in a parsed document.
 */
export function getDirectiveArgs(
  directive: DirectiveNode,
  variableValues: Record<string, unknown> = {},
): Record<string, unknown> {
  const args: Record<string, unknown> = {};
  for (const arg of directive.arguments) {
    args[arg.name.value] = resolveValueNode(arg.value, variableValues);
  }
  return args;
}

function resolveValueNode(node: ValueNode, variables: Record<string, unknown>): unknown {
  switch (node.kind) {
    case 'NullValue': return null;
    case 'BooleanValue': return node.value;
    case 'IntValue': return parseInt(node.value, 10);
    case 'FloatValue': return parseFloat(node.value);
    case 'StringValue': return node.value;
    case 'EnumValue': return node.value;
    case 'Variable': return variables[node.name.value];
    case 'ListValue': return node.values.map((v) => resolveValueNode(v, variables));
    case 'ObjectValue': {
      const obj: Record<string, unknown> = {};
      for (const f of node.fields) obj[f.name.value] = resolveValueNode(f.value, variables);
      return obj;
    }
  }
}

// ---------------------------------------------------------------------------
// Directive visitor (for document traversal)
// ---------------------------------------------------------------------------

export interface DirectiveVisitor {
  onField?: (fieldName: string, parentTypeName: string, args: Record<string, unknown>) => void;
  onFragment?: (fragmentName: string, args: Record<string, unknown>) => void;
  onInlineFragment?: (typeCondition: string | undefined, args: Record<string, unknown>) => void;
}

/**
 * Walk a document and call visitor hooks for each occurrence of directiveName.
 */
export function visitDirectives(
  document: DocumentNode,
  directiveName: string,
  visitor: DirectiveVisitor,
): void {
  for (const def of document.definitions) {
    if (def.kind === 'OperationDefinition') {
      walkSelections(def.selectionSet.selections, directiveName, visitor, '');
    } else if (def.kind === 'FragmentDefinition') {
      for (const dir of def.directives) {
        if (dir.name.value === directiveName) {
          visitor.onFragment?.(def.name.value, getDirectiveArgs(dir));
        }
      }
      walkSelections(def.selectionSet.selections, directiveName, visitor, def.typeCondition.name.value);
    }
  }
}

function walkSelections(
  selections: import('./parser.js').SelectionNode[],
  directiveName: string,
  visitor: DirectiveVisitor,
  parentType: string,
): void {
  for (const sel of selections) {
    if (sel.kind === 'Field') {
      for (const dir of sel.directives) {
        if (dir.name.value === directiveName) {
          visitor.onField?.(sel.name.value, parentType, getDirectiveArgs(dir));
        }
      }
      if (sel.selectionSet) {
        walkSelections(sel.selectionSet.selections, directiveName, visitor, parentType);
      }
    } else if (sel.kind === 'FragmentSpread') {
      for (const dir of sel.directives) {
        if (dir.name.value === directiveName) {
          visitor.onFragment?.(sel.name.value, getDirectiveArgs(dir));
        }
      }
    } else if (sel.kind === 'InlineFragment') {
      for (const dir of sel.directives) {
        if (dir.name.value === directiveName) {
          visitor.onInlineFragment?.(sel.typeCondition?.name.value, getDirectiveArgs(dir));
        }
      }
      walkSelections(sel.selectionSet.selections, directiveName, visitor, sel.typeCondition?.name.value ?? parentType);
    }
  }
}
