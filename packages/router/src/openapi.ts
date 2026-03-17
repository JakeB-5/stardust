/**
 * @stardust/router - OpenAPI 3.1 specification generator
 *
 * Converts registered routes and their validation schemas into a valid
 * OpenAPI 3.1 specification object. Supports:
 *   - Path parameters, query parameters, request body, response body
 *   - Schema conversion from @stardust/validation to JSON Schema
 *   - Tags, security schemes, server info
 *   - JSON and YAML output
 */

import type { Schema } from '@stardust/validation';
import type { Route } from './route.js';
import type {
  OpenAPISpec,
  OpenAPIPathItem,
  OpenAPIOperation,
  OpenAPIParameter,
  OpenAPIRequestBody,
  OpenAPIResponse,
  OpenAPISchema,
  OpenAPIGeneratorOptions,
  OpenAPIInfo,
  OpenAPIServer,
  OpenAPISecurityScheme,
} from './types.js';

// ---------------------------------------------------------------------------
// Schema description shape (from @stardust/validation)
// ---------------------------------------------------------------------------

interface SchemaDesc {
  type?: string;
  nullable?: boolean;
  optional?: boolean;
  coerce?: boolean;
  value?: unknown;
  values?: unknown[];
  hasDefault?: boolean;
  hasCatch?: boolean;
  transformed?: boolean;
  preprocessed?: boolean;
  brand?: string | boolean;
  from?: SchemaDesc;
  to?: SchemaDesc;
  shape?: Record<string, SchemaDesc>;
  element?: SchemaDesc;
  items?: SchemaDesc[];
  schemas?: SchemaDesc[];
  keySchema?: SchemaDesc;
  valueSchema?: SchemaDesc;
  [key: string]: unknown;
}

// ---------------------------------------------------------------------------
// OpenAPI Generator
// ---------------------------------------------------------------------------

export class OpenAPIGenerator {
  private _routes: Route[] = [];
  private _options: OpenAPIGeneratorOptions;

  constructor(options: OpenAPIGeneratorOptions) {
    this._options = options;
  }

  /**
   * Register routes for spec generation.
   */
  addRoutes(routes: Route[]): this {
    this._routes.push(...routes);
    return this;
  }

  /**
   * Add a single route.
   */
  addRoute(route: Route): this {
    this._routes.push(route);
    return this;
  }

  /**
   * Generate the OpenAPI 3.1 specification as a plain object.
   */
  toJSON(): OpenAPISpec {
    const paths: Record<string, OpenAPIPathItem> = {};
    const usedTags = new Set<string>();

    for (const route of this._routes) {
      // Skip internal routes
      if (route.meta.operationId === '__internal__') continue;

      const openApiPath = toOpenApiPath(route.path);
      if (!paths[openApiPath]) {
        paths[openApiPath] = {};
      }

      const pathItem = paths[openApiPath]!;
      const operation = this._buildOperation(route, usedTags);
      const method = route.method.toLowerCase() as keyof OpenAPIPathItem;

      // Only assign to valid operation methods
      const validMethods = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];
      if (validMethods.includes(method)) {
        (pathItem as Record<string, unknown>)[method] = operation;
      }
    }

    const spec: OpenAPISpec = {
      openapi: '3.1.0',
      info: this._options.info,
      paths,
    };

    if (this._options.servers?.length) {
      spec.servers = this._options.servers;
    }

    // Components
    const hasSecuritySchemes =
      this._options.securitySchemes &&
      Object.keys(this._options.securitySchemes).length > 0;

    if (hasSecuritySchemes) {
      spec.components = {
        securitySchemes: this._options.securitySchemes,
      };
    }

    // Tags: combine user-defined and auto-collected
    const tagDefs = [...(this._options.tags ?? [])];
    for (const tagName of usedTags) {
      if (!tagDefs.find((t) => t.name === tagName)) {
        tagDefs.push({ name: tagName });
      }
    }
    if (tagDefs.length > 0) {
      spec.tags = tagDefs;
    }

    if (this._options.security?.length) {
      spec.security = this._options.security;
    }

    return spec;
  }

  /**
   * Serialize the spec to a JSON string.
   */
  toJSONString(indent = 2): string {
    return JSON.stringify(this.toJSON(), null, indent);
  }

  /**
   * Serialize the spec to YAML string.
   * Uses a simple built-in YAML serializer (no external deps).
   */
  toYAML(): string {
    return jsonToYaml(this.toJSON());
  }

  // -------------------------------------------------------------------------
  // Operation builder
  // -------------------------------------------------------------------------

  private _buildOperation(route: Route, usedTags: Set<string>): OpenAPIOperation {
    const meta = route.meta;
    const tags = meta.tags ?? [];
    for (const tag of tags) usedTags.add(tag);

    const operation: OpenAPIOperation = {
      responses: {},
    };

    if (meta.operationId) operation.operationId = meta.operationId;
    else operation.operationId = generateOperationId(route.method, route.path);

    if (meta.summary) operation.summary = meta.summary;
    if (meta.description) operation.description = meta.description;
    if (tags.length > 0) operation.tags = tags;
    if (meta.deprecated) operation.deprecated = true;
    if (meta.security) operation.security = meta.security;
    if (meta.externalDocs) operation.externalDocs = meta.externalDocs;

    // Path parameters
    const pathParams = buildPathParameters(route);
    if (pathParams.length > 0) {
      operation.parameters = pathParams;
    }

    // Query parameters
    if (route.querySchema) {
      const queryParams = buildQueryParameters(route.querySchema);
      if (queryParams.length > 0) {
        operation.parameters = [...(operation.parameters ?? []), ...queryParams];
      }
    }

    // Request body (not applicable to GET/HEAD/DELETE/OPTIONS)
    const methodsWithBody: string[] = ['POST', 'PUT', 'PATCH'];
    if (route.bodySchema && methodsWithBody.includes(route.method)) {
      operation.requestBody = buildRequestBody(route.bodySchema);
    }

    // Success response
    const successStatus = String(route.successStatus);
    operation.responses[successStatus] = buildSuccessResponse(
      route.responseSchema,
      successStatus,
    );

    // Standard error responses
    operation.responses['400'] = { description: 'Bad Request' };
    operation.responses['422'] = { description: 'Unprocessable Entity' };
    operation.responses['500'] = { description: 'Internal Server Error' };

    return operation;
  }
}

// ---------------------------------------------------------------------------
// Path parameter builder
// ---------------------------------------------------------------------------

function buildPathParameters(route: Route): OpenAPIParameter[] {
  return route.segments
    .filter((s) => s.isParam && !s.isWildcard)
    .map((s) => {
      const param: OpenAPIParameter = {
        name: s.value,
        in: 'path',
        required: !s.optional,
      };

      if (s.constraint) {
        param.schema = { type: 'string', pattern: s.constraint.source };
      } else {
        param.schema = { type: 'string' };
      }

      return param;
    });
}

// ---------------------------------------------------------------------------
// Query parameter builder
// ---------------------------------------------------------------------------

function buildQueryParameters(querySchema: Schema<unknown>): OpenAPIParameter[] {
  const desc = querySchema.describe_schema() as SchemaDesc;

  // Only object schemas have named query params
  if (desc.type !== 'object' || !desc.shape) {
    return [];
  }

  const params: OpenAPIParameter[] = [];
  for (const [name, fieldDesc] of Object.entries(desc.shape as Record<string, SchemaDesc>)) {
    const schema = schemaDescToOpenAPISchema(fieldDesc);
    const required = !fieldDesc.optional;

    params.push({
      name,
      in: 'query',
      required,
      schema,
    });
  }
  return params;
}

// ---------------------------------------------------------------------------
// Request body builder
// ---------------------------------------------------------------------------

function buildRequestBody(bodySchema: Schema<unknown>): OpenAPIRequestBody {
  const schema = schemaDescToOpenAPISchema(bodySchema.describe_schema() as SchemaDesc);
  return {
    required: true,
    content: {
      'application/json': { schema },
    },
  };
}

// ---------------------------------------------------------------------------
// Response builder
// ---------------------------------------------------------------------------

function buildSuccessResponse(
  responseSchema: Schema<unknown> | undefined,
  statusCode: string,
): OpenAPIResponse {
  const description = statusCodeDescription(statusCode);

  if (!responseSchema) {
    return { description };
  }

  const schema = schemaDescToOpenAPISchema(responseSchema.describe_schema() as SchemaDesc);
  return {
    description,
    content: {
      'application/json': { schema },
    },
  };
}

// ---------------------------------------------------------------------------
// Schema description → OpenAPI Schema converter
// ---------------------------------------------------------------------------

export function schemaDescToOpenAPISchema(desc: SchemaDesc): OpenAPISchema {
  if (!desc || typeof desc !== 'object') {
    return {};
  }

  // Handle wrapper schemas
  if (desc.type === 'pipe' && desc.to) {
    return schemaDescToOpenAPISchema(desc.to as SchemaDesc);
  }
  if (desc.transformed && desc.type) {
    // TransformSchema: describe the input schema
    const base = { ...desc };
    delete base.transformed;
    return schemaDescToOpenAPISchema(base);
  }
  if (desc.preprocessed) {
    const base = { ...desc };
    delete base.preprocessed;
    return schemaDescToOpenAPISchema(base);
  }

  const schema: OpenAPISchema = {};

  // Nullable wrapper
  if (desc.nullable) {
    const inner = { ...desc, nullable: undefined } as SchemaDesc;
    const innerSchema = schemaDescToOpenAPISchema(inner);
    return { ...innerSchema, nullable: true };
  }

  // Optional wrapper — strip and recurse
  if (desc.optional && desc.type !== 'object') {
    const inner = { ...desc, optional: undefined } as SchemaDesc;
    return schemaDescToOpenAPISchema(inner);
  }

  switch (desc.type) {
    case 'string':
      schema.type = 'string';
      break;

    case 'number':
      schema.type = 'number';
      break;

    case 'integer':
      schema.type = 'integer';
      break;

    case 'boolean':
      schema.type = 'boolean';
      break;

    case 'date':
      schema.type = 'string';
      schema.format = 'date-time';
      break;

    case 'bigint':
      schema.type = 'integer';
      schema.format = 'int64';
      break;

    case 'literal':
      {
        const val = desc.value;
        if (val === null) {
          schema.type = 'null';
        } else if (typeof val === 'string') {
          schema.type = 'string';
          schema.const = val;
        } else if (typeof val === 'number') {
          schema.type = 'number';
          schema.const = val;
        } else if (typeof val === 'boolean') {
          schema.type = 'boolean';
          schema.const = val;
        } else {
          schema.const = val;
        }
      }
      break;

    case 'enum':
      schema.type = 'string';
      schema.enum = Array.isArray(desc.values) ? desc.values : [];
      break;

    case 'object':
      {
        schema.type = 'object';
        if (desc.shape && typeof desc.shape === 'object') {
          schema.properties = {};
          const required: string[] = [];
          for (const [key, fieldDesc] of Object.entries(desc.shape as Record<string, SchemaDesc>)) {
            schema.properties[key] = schemaDescToOpenAPISchema(fieldDesc);
            if (!fieldDesc.optional) {
              required.push(key);
            }
          }
          if (required.length > 0) {
            schema.required = required;
          }
        }
        if (desc.additionalProperties === false) {
          schema.additionalProperties = false;
        }
      }
      break;

    case 'array':
      schema.type = 'array';
      if (desc.element) {
        schema.items = schemaDescToOpenAPISchema(desc.element as SchemaDesc);
      }
      break;

    case 'tuple':
      schema.type = 'array';
      if (Array.isArray(desc.items)) {
        schema.prefixItems = (desc.items as SchemaDesc[]).map(schemaDescToOpenAPISchema);
        schema.minItems = desc.items.length;
        schema.maxItems = desc.items.length;
      }
      break;

    case 'union':
      if (Array.isArray(desc.schemas)) {
        schema.anyOf = (desc.schemas as SchemaDesc[]).map(schemaDescToOpenAPISchema);
      }
      break;

    case 'intersection':
      if (Array.isArray(desc.schemas)) {
        schema.allOf = (desc.schemas as SchemaDesc[]).map(schemaDescToOpenAPISchema);
      }
      break;

    case 'record':
      schema.type = 'object';
      if (desc.valueSchema) {
        schema.additionalProperties = schemaDescToOpenAPISchema(desc.valueSchema as SchemaDesc);
      } else {
        schema.additionalProperties = true;
      }
      break;

    case 'map':
      schema.type = 'object';
      schema.additionalProperties = desc.valueSchema
        ? schemaDescToOpenAPISchema(desc.valueSchema as SchemaDesc)
        : true;
      break;

    case 'set':
      schema.type = 'array';
      schema.uniqueItems = true;
      if (desc.element) {
        schema.items = schemaDescToOpenAPISchema(desc.element as SchemaDesc);
      }
      break;

    case 'any':
    case 'unknown':
      // No type constraint
      break;

    case 'never':
      schema.not = {};
      break;

    case 'null':
      schema.type = 'null';
      break;

    default:
      // Unknown type — return empty schema
      break;
  }

  // Carry description if present
  if (desc._description && typeof desc._description === 'string') {
    schema.description = desc._description;
  }

  return schema;
}

// ---------------------------------------------------------------------------
// Path conversion helpers
// ---------------------------------------------------------------------------

/**
 * Convert a stardust path pattern to OpenAPI path format.
 * /users/:id  →  /users/{id}
 * /users/:id? →  /users/{id}   (optional treated as present for OpenAPI)
 * /files/*    →  /files/{wildcard}
 */
export function toOpenApiPath(path: string): string {
  return path
    .replace(/:([^/?()]+)(?:\([^)]*\))?\??/g, '{$1}')
    .replace(/\/\*/g, '/{wildcard}');
}

// ---------------------------------------------------------------------------
// Operation ID generation
// ---------------------------------------------------------------------------

function generateOperationId(method: string, path: string): string {
  const cleanPath = path
    .replace(/^\//, '')
    .replace(/:([^/?()]+)(?:\([^)]*\))?\??/g, 'by-$1')
    .replace(/\//g, '-')
    .replace(/[^a-zA-Z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  const methodLower = method.toLowerCase();
  return `${methodLower}-${cleanPath || 'root'}`;
}

// ---------------------------------------------------------------------------
// Status code description
// ---------------------------------------------------------------------------

function statusCodeDescription(code: string): string {
  const descriptions: Record<string, string> = {
    '200': 'OK',
    '201': 'Created',
    '202': 'Accepted',
    '204': 'No Content',
    '301': 'Moved Permanently',
    '302': 'Found',
    '304': 'Not Modified',
    '400': 'Bad Request',
    '401': 'Unauthorized',
    '403': 'Forbidden',
    '404': 'Not Found',
    '405': 'Method Not Allowed',
    '409': 'Conflict',
    '422': 'Unprocessable Entity',
    '429': 'Too Many Requests',
    '500': 'Internal Server Error',
    '502': 'Bad Gateway',
    '503': 'Service Unavailable',
  };
  return descriptions[code] ?? 'Response';
}

// ---------------------------------------------------------------------------
// Simple YAML serializer (no external dependencies)
// ---------------------------------------------------------------------------

export function jsonToYaml(value: unknown, indent = 0): string {
  const pad = '  '.repeat(indent);

  if (value === null) return 'null';
  if (value === undefined) return '';
  if (typeof value === 'boolean') return String(value);
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return yamlString(value);

  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    const items = value.map((item) => `${pad}- ${jsonToYaml(item, indent + 1).trimStart()}`);
    return '\n' + items.join('\n');
  }

  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(
      ([, v]) => v !== undefined,
    );
    if (entries.length === 0) return '{}';
    const lines = entries.map(([k, v]) => {
      const yamlKey = yamlString(k);
      const rendered = jsonToYaml(v, indent + 1);
      if (rendered.startsWith('\n')) {
        return `${pad}${yamlKey}:${rendered}`;
      }
      return `${pad}${yamlKey}: ${rendered}`;
    });
    return '\n' + lines.join('\n');
  }

  return String(value);
}

function yamlString(str: string): string {
  // Quote strings that need it
  if (
    /[:#\[\]{},|>&*!%@`"']/.test(str) ||
    str.startsWith('-') ||
    str.startsWith(' ') ||
    str.endsWith(' ') ||
    str === '' ||
    str === 'true' ||
    str === 'false' ||
    str === 'null' ||
    /^\d/.test(str)
  ) {
    return `"${str.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  return str;
}

// ---------------------------------------------------------------------------
// Spec route middleware (for serving /openapi.json)
// ---------------------------------------------------------------------------

import type { Context, Middleware } from './types.js';

/**
 * Create a middleware that serves the OpenAPI JSON spec at the given path.
 */
export function serveOpenAPISpec(
  generator: OpenAPIGenerator,
  specPath = '/openapi.json',
): Middleware {
  return async (ctx: Context, next: () => Promise<void>) => {
    const urlPath = ctx.req.url.split('?')[0];
    if (urlPath === specPath) {
      await ctx.json(generator.toJSON(), 200);
      return;
    }
    await next();
  };
}
