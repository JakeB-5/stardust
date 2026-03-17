/**
 * @stardust/graphql - SDL Generation
 *
 * Generate GraphQL Schema Definition Language (SDL) from a code-first schema.
 * Includes descriptions, deprecation notices, and pretty-printing.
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
  type GraphQLType,
  type GraphQLNamedType,
  resolveTypeRef,
} from './types.js';

// ---------------------------------------------------------------------------
// Built-in type names to omit from SDL output
// ---------------------------------------------------------------------------

const BUILT_IN_SCALARS = new Set(['String', 'Int', 'Float', 'Boolean', 'ID', 'DateTime', 'JSON']);
const BUILT_IN_DIRECTIVES = new Set(['skip', 'include', 'deprecated', 'specifiedBy']);

// ---------------------------------------------------------------------------
// SDL printer options
// ---------------------------------------------------------------------------

export interface PrintSchemaOptions {
  /** Include description comments (default: true) */
  includeDescriptions?: boolean;
  /** Include deprecated fields/values (default: true) */
  includeDeprecated?: boolean;
  /** Include built-in scalar types (default: false) */
  includeBuiltInScalars?: boolean;
  /** Indent string (default: '  ') */
  indent?: string;
}

// ---------------------------------------------------------------------------
// Main print function
// ---------------------------------------------------------------------------

/**
 * Generate SDL string from a GraphQLSchema.
 *
 * @example
 * const sdl = printSchema(schema);
 * console.log(sdl);
 */
export function printSchema(schema: GraphQLSchema, options?: PrintSchemaOptions): string {
  const opts = resolveOptions(options);
  const parts: string[] = [];

  // Schema definition block (only if non-default names)
  const schemaBlock = printSchemaDefinition(schema, opts);
  if (schemaBlock) parts.push(schemaBlock);

  // Custom directives
  for (const directive of schema.directives) {
    if (!BUILT_IN_DIRECTIVES.has(directive.name)) {
      parts.push(printDirectiveDefinition(directive, opts));
    }
  }

  // All named types in a stable order
  const typeMap = schema.getTypeMap();
  const types = sortTypes(typeMap, schema);

  for (const type of types) {
    if (!opts.includeBuiltInScalars && BUILT_IN_SCALARS.has(type.name)) continue;
    if (type.name.startsWith('__')) continue; // skip introspection types

    const printed = printType(type, opts);
    if (printed) parts.push(printed);
  }

  return parts.join('\n\n') + '\n';
}

// ---------------------------------------------------------------------------
// Schema definition block
// ---------------------------------------------------------------------------

function printSchemaDefinition(schema: GraphQLSchema, opts: Required<PrintSchemaOptions>): string | null {
  const hasDefaultNames =
    schema.query.name === 'Query' &&
    (!schema.mutation || schema.mutation.name === 'Mutation') &&
    (!schema.subscription || schema.subscription.name === 'Subscription');

  if (hasDefaultNames) return null;

  const lines: string[] = ['schema {'];
  lines.push(`${opts.indent}query: ${schema.query.name}`);
  if (schema.mutation) lines.push(`${opts.indent}mutation: ${schema.mutation.name}`);
  if (schema.subscription) lines.push(`${opts.indent}subscription: ${schema.subscription.name}`);
  lines.push('}');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Per-type printer
// ---------------------------------------------------------------------------

export function printType(type: GraphQLNamedType, options?: PrintSchemaOptions): string {
  const opts = resolveOptions(options);
  if (type instanceof GraphQLScalarType) return printScalar(type, opts);
  if (type instanceof GraphQLObjectType) return printObject(type, opts);
  if (type instanceof GraphQLInterfaceType) return printInterface(type, opts);
  if (type instanceof GraphQLUnionType) return printUnion(type, opts);
  if (type instanceof GraphQLEnumType) return printEnum(type, opts);
  if (type instanceof GraphQLInputObjectType) return printInputObject(type, opts);
  return '';
}

function printScalar(type: GraphQLScalarType, opts: Required<PrintSchemaOptions>): string {
  const lines: string[] = [];
  if (opts.includeDescriptions && type.description) {
    lines.push(printDescription(type.description));
  }
  lines.push(`scalar ${type.name}`);
  return lines.join('\n');
}

function printObject(type: GraphQLObjectType, opts: Required<PrintSchemaOptions>): string {
  const lines: string[] = [];
  if (opts.includeDescriptions && type.description) {
    lines.push(printDescription(type.description));
  }

  const interfaces = type.getInterfaces();
  const implementsClause = interfaces.length > 0
    ? ` implements ${interfaces.map((i) => i.name).join(' & ')}`
    : '';

  lines.push(`type ${type.name}${implementsClause} {`);

  const fields = type.getFields();
  for (const [fieldName, field] of Object.entries(fields)) {
    if (!opts.includeDeprecated && field.deprecationReason) continue;
    if (opts.includeDescriptions && field.description) {
      lines.push(indentLines(printDescription(field.description), opts.indent));
    }
    const argsStr = printArgs(field.args ?? {}, opts);
    const typeStr = printTypeRef(resolveTypeRef(field.type));
    const deprecation = field.deprecationReason
      ? ` @deprecated(reason: ${JSON.stringify(field.deprecationReason)})`
      : '';
    lines.push(`${opts.indent}${fieldName}${argsStr}: ${typeStr}${deprecation}`);
  }

  lines.push('}');
  return lines.join('\n');
}

function printInterface(type: GraphQLInterfaceType, opts: Required<PrintSchemaOptions>): string {
  const lines: string[] = [];
  if (opts.includeDescriptions && type.description) {
    lines.push(printDescription(type.description));
  }
  lines.push(`interface ${type.name} {`);

  const fields = type.getFields();
  for (const [fieldName, field] of Object.entries(fields)) {
    if (!opts.includeDeprecated && field.deprecationReason) continue;
    if (opts.includeDescriptions && field.description) {
      lines.push(indentLines(printDescription(field.description), opts.indent));
    }
    const argsStr = printArgs(field.args ?? {}, opts);
    const typeStr = printTypeRef(resolveTypeRef(field.type));
    const deprecation = field.deprecationReason
      ? ` @deprecated(reason: ${JSON.stringify(field.deprecationReason)})`
      : '';
    lines.push(`${opts.indent}${fieldName}${argsStr}: ${typeStr}${deprecation}`);
  }

  lines.push('}');
  return lines.join('\n');
}

function printUnion(type: GraphQLUnionType, opts: Required<PrintSchemaOptions>): string {
  const lines: string[] = [];
  if (opts.includeDescriptions && type.description) {
    lines.push(printDescription(type.description));
  }
  const members = type.getTypes().map((t) => t.name).join(' | ');
  lines.push(`union ${type.name} = ${members}`);
  return lines.join('\n');
}

function printEnum(type: GraphQLEnumType, opts: Required<PrintSchemaOptions>): string {
  const lines: string[] = [];
  if (opts.includeDescriptions && type.description) {
    lines.push(printDescription(type.description));
  }
  lines.push(`enum ${type.name} {`);

  for (const value of type.getValues()) {
    if (!opts.includeDeprecated && value.deprecationReason) continue;
    if (opts.includeDescriptions && value.description) {
      lines.push(indentLines(printDescription(value.description), opts.indent));
    }
    const deprecation = value.deprecationReason
      ? ` @deprecated(reason: ${JSON.stringify(value.deprecationReason)})`
      : '';
    lines.push(`${opts.indent}${value.name}${deprecation}`);
  }

  lines.push('}');
  return lines.join('\n');
}

function printInputObject(type: GraphQLInputObjectType, opts: Required<PrintSchemaOptions>): string {
  const lines: string[] = [];
  if (opts.includeDescriptions && type.description) {
    lines.push(printDescription(type.description));
  }
  lines.push(`input ${type.name} {`);

  const fields = type.getFields();
  for (const [fieldName, field] of Object.entries(fields)) {
    if (!opts.includeDeprecated && field.deprecationReason) continue;
    if (opts.includeDescriptions && field.description) {
      lines.push(indentLines(printDescription(field.description), opts.indent));
    }
    const typeStr = printTypeRef(resolveTypeRef(field.type));
    const defaultStr = field.defaultValue !== undefined ? ` = ${printDefaultValue(field.defaultValue)}` : '';
    const deprecation = field.deprecationReason
      ? ` @deprecated(reason: ${JSON.stringify(field.deprecationReason)})`
      : '';
    lines.push(`${opts.indent}${fieldName}: ${typeStr}${defaultStr}${deprecation}`);
  }

  lines.push('}');
  return lines.join('\n');
}

function printDirectiveDefinition(
  directive: import('./types.js').GraphQLDirectiveType,
  opts: Required<PrintSchemaOptions>,
): string {
  const lines: string[] = [];
  if (opts.includeDescriptions && directive.description) {
    lines.push(printDescription(directive.description));
  }

  const argsStr = directive.args && Object.keys(directive.args).length > 0
    ? printArgs(directive.args, opts)
    : '';
  const repeatStr = directive.isRepeatable ? ' repeatable' : '';
  const locations = directive.locations.join(' | ');
  lines.push(`directive @${directive.name}${argsStr}${repeatStr} on ${locations}`);
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Field argument printing
// ---------------------------------------------------------------------------

function printArgs(
  args: Record<string, { type: import('./types.js').TypeRef; defaultValue?: unknown; description?: string; deprecationReason?: string }>,
  opts: Required<PrintSchemaOptions>,
): string {
  const entries = Object.entries(args);
  if (entries.length === 0) return '';

  // Single-line if all args are simple
  const argStrings = entries.map(([name, arg]) => {
    const typeStr = printTypeRef(resolveTypeRef(arg.type));
    const defaultStr = arg.defaultValue !== undefined ? ` = ${printDefaultValue(arg.defaultValue)}` : '';
    const deprecation = arg.deprecationReason
      ? ` @deprecated(reason: ${JSON.stringify(arg.deprecationReason)})`
      : '';
    return `${name}: ${typeStr}${defaultStr}${deprecation}`;
  });

  if (argStrings.length <= 2 && argStrings.every((s) => s.length < 40)) {
    return `(${argStrings.join(', ')})`;
  }

  // Multi-line
  const indented = argStrings.map((s) => `${opts.indent}${opts.indent}${s}`).join('\n');
  return `(\n${indented}\n${opts.indent})`;
}

// ---------------------------------------------------------------------------
// Type reference printing
// ---------------------------------------------------------------------------

export function printTypeRef(type: GraphQLType): string {
  if (type instanceof GraphQLNonNull) {
    return `${printTypeRef(type.ofType)}!`;
  }
  if (type instanceof GraphQLList) {
    return `[${printTypeRef(type.ofType)}]`;
  }
  return type.name;
}

// ---------------------------------------------------------------------------
// Description printing
// ---------------------------------------------------------------------------

function printDescription(description: string): string {
  const lines = description.split('\n');
  if (lines.length === 1 && !description.includes('"')) {
    return `"""${description}"""`;
  }
  const escaped = description.replace(/"""/g, '\\"""');
  return `"""\n${escaped}\n"""`;
}

// ---------------------------------------------------------------------------
// Default value printing
// ---------------------------------------------------------------------------

function printDefaultValue(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'boolean') return String(value);
  if (typeof value === 'number') return String(value);
  if (Array.isArray(value)) return `[${value.map(printDefaultValue).join(', ')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => `${k}: ${printDefaultValue(v)}`)
      .join(', ');
    return `{${entries}}`;
  }
  return String(value);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function resolveOptions(options?: PrintSchemaOptions): Required<PrintSchemaOptions> {
  return {
    includeDescriptions: options?.includeDescriptions ?? true,
    includeDeprecated: options?.includeDeprecated ?? true,
    includeBuiltInScalars: options?.includeBuiltInScalars ?? false,
    indent: options?.indent ?? '  ',
  };
}

function indentLines(text: string, indent: string): string {
  return text.split('\n').map((l) => `${indent}${l}`).join('\n');
}

function sortTypes(typeMap: Map<string, GraphQLNamedType>, schema: GraphQLSchema): GraphQLNamedType[] {
  const types = Array.from(typeMap.values());

  // Sort: root types first, then alphabetical by kind order
  const kindOrder: Record<string, number> = {
    OBJECT: 0,
    INTERFACE: 1,
    UNION: 2,
    ENUM: 3,
    INPUT_OBJECT: 4,
    SCALAR: 5,
  };

  return types.sort((a, b) => {
    // Root types go first
    const aIsRoot = a === schema.query || a === schema.mutation || a === schema.subscription;
    const bIsRoot = b === schema.query || b === schema.mutation || b === schema.subscription;
    if (aIsRoot && !bIsRoot) return -1;
    if (!aIsRoot && bIsRoot) return 1;

    // Then by kind
    const aOrder = kindOrder[a.kind] ?? 10;
    const bOrder = kindOrder[b.kind] ?? 10;
    if (aOrder !== bOrder) return aOrder - bOrder;

    // Then alphabetical
    return a.name.localeCompare(b.name);
  });
}

// ---------------------------------------------------------------------------
// Utility: print a single type to SDL
// ---------------------------------------------------------------------------

/**
 * Print a single named type to SDL string.
 *
 * @example
 * const sdl = printTypeToSDL(UserType);
 */
export function printTypeToSDL(type: GraphQLNamedType, options?: PrintSchemaOptions): string {
  return printType(type, options);
}

/**
 * Build a minimal schema from multiple types and print the SDL.
 * Useful for printing partial schemas.
 */
export function printTypes(types: GraphQLNamedType[], options?: PrintSchemaOptions): string {
  const opts = resolveOptions(options);
  const parts: string[] = [];
  for (const type of types) {
    if (type.name.startsWith('__')) continue;
    if (!opts.includeBuiltInScalars && BUILT_IN_SCALARS.has(type.name)) continue;
    const printed = printType(type, opts);
    if (printed) parts.push(printed);
  }
  return parts.join('\n\n') + (parts.length > 0 ? '\n' : '');
}
