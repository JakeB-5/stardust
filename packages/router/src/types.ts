/**
 * @stardust/router - Core type definitions
 */

import type { Schema } from '@stardust/validation';

// ---------------------------------------------------------------------------
// HTTP Method
// ---------------------------------------------------------------------------

export type HttpMethod =
  | 'GET'
  | 'POST'
  | 'PUT'
  | 'PATCH'
  | 'DELETE'
  | 'HEAD'
  | 'OPTIONS';

// ---------------------------------------------------------------------------
// Context interface (aligned with @stardust/http design)
// ---------------------------------------------------------------------------

/**
 * Incoming HTTP request context passed to every handler.
 * Designed to be compatible with @stardust/http Context once that package is built.
 */
export interface Context<
  TParams extends Record<string, string> = Record<string, string>,
  TQuery extends Record<string, string | string[]> = Record<string, string | string[]>,
  TBody = unknown,
> {
  /** Raw Node.js / Bun / Deno request object */
  req: {
    method: string;
    url: string;
    headers: Record<string, string | string[] | undefined>;
    body?: TBody;
  };

  /** Parsed path parameters, e.g. { id: '42' } */
  params: TParams;

  /** Parsed query string parameters */
  query: TQuery;

  /** Parsed request body (populated after body-parsing middleware) */
  body: TBody;

  /** Send a JSON response */
  json(data: unknown, status?: number): Promise<void> | void;

  /** Send a plain-text response */
  text(data: string, status?: number): Promise<void> | void;

  /** Send an HTML response */
  html(data: string, status?: number): Promise<void> | void;

  /** Send a redirect */
  redirect(url: string, status?: number): Promise<void> | void;

  /** Set a response header */
  setHeader(name: string, value: string): void;

  /** Get a request header */
  getHeader(name: string): string | undefined;

  /** Response status code (settable) */
  status: number;

  /** Whether the response has been sent */
  headersSent: boolean;

  /** Arbitrary per-request state bag */
  state: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

/** Standard middleware function */
export type Middleware<C extends Context = Context> = (
  ctx: C,
  next: () => Promise<void>,
) => Promise<void> | void;

// ---------------------------------------------------------------------------
// Route Handler
// ---------------------------------------------------------------------------

/**
 * Typed route handler.
 * TParams, TQuery, TBody, TResponse mirror the route schema definitions.
 */
export type RouteHandler<
  TParams extends Record<string, string> = Record<string, string>,
  TQuery extends Record<string, string | string[]> = Record<string, string | string[]>,
  TBody = unknown,
  TResponse = unknown,
> = (ctx: Context<TParams, TQuery, TBody>) => Promise<TResponse> | TResponse;

// ---------------------------------------------------------------------------
// Route Metadata (for OpenAPI)
// ---------------------------------------------------------------------------

export interface RouteMetadata {
  /** Short summary shown in OpenAPI */
  summary?: string;
  /** Long description (CommonMark supported) */
  description?: string;
  /** OpenAPI tags for grouping */
  tags?: string[];
  /** Whether the operation is deprecated */
  deprecated?: boolean;
  /** Unique operation ID (auto-generated if omitted) */
  operationId?: string;
  /** Security requirements for this route */
  security?: Array<Record<string, string[]>>;
  /** External documentation */
  externalDocs?: { url: string; description?: string };
}

// ---------------------------------------------------------------------------
// Route Options
// ---------------------------------------------------------------------------

export interface RouteOptions<
  TBody = unknown,
  TQuery = unknown,
  TResponse = unknown,
  TParams = unknown,
> {
  /** Schema for validating/coercing the request body */
  body?: Schema<TBody>;
  /** Schema for validating/coercing query parameters */
  query?: Schema<TQuery>;
  /** Schema for validating/coercing response body (for OpenAPI docs) */
  response?: Schema<TResponse>;
  /** Schema for path parameters */
  params?: Schema<TParams>;
  /** Middleware to run before the handler */
  middleware?: Middleware[];
  /** OpenAPI metadata */
  meta?: RouteMetadata;
  /** Expected response status code (defaults to 200) */
  status?: number;
}

// ---------------------------------------------------------------------------
// Router Options
// ---------------------------------------------------------------------------

export interface RouterOptions {
  /** Prefix prepended to all routes */
  prefix?: string;
  /** Default middleware applied to every route */
  middleware?: Middleware[];
  /** Whether path matching is case-sensitive (default: false) */
  caseSensitive?: boolean;
  /** Whether trailing slashes are significant (default: false) */
  strictSlash?: boolean;
  /** Tags applied to all routes in this router for OpenAPI */
  tags?: string[];
}

// ---------------------------------------------------------------------------
// Matched Route (result of tree lookup)
// ---------------------------------------------------------------------------

export interface MatchedRoute {
  /** The route object */
  route: import('./route.js').Route;
  /** Extracted path parameters */
  params: Record<string, string>;
}

// ---------------------------------------------------------------------------
// OpenAPI spec types
// ---------------------------------------------------------------------------

export interface OpenAPIInfo {
  title: string;
  version: string;
  description?: string;
  termsOfService?: string;
  contact?: {
    name?: string;
    url?: string;
    email?: string;
  };
  license?: {
    name: string;
    url?: string;
  };
}

export interface OpenAPIServer {
  url: string;
  description?: string;
  variables?: Record<string, { default: string; enum?: string[]; description?: string }>;
}

export interface OpenAPISecurityScheme {
  type: 'apiKey' | 'http' | 'oauth2' | 'openIdConnect';
  description?: string;
  name?: string;
  in?: 'query' | 'header' | 'cookie';
  scheme?: string;
  bearerFormat?: string;
  flows?: Record<string, unknown>;
  openIdConnectUrl?: string;
}

export interface OpenAPISpec {
  openapi: '3.1.0';
  info: OpenAPIInfo;
  servers?: OpenAPIServer[];
  paths: Record<string, OpenAPIPathItem>;
  components?: {
    schemas?: Record<string, OpenAPISchema>;
    securitySchemes?: Record<string, OpenAPISecurityScheme>;
    parameters?: Record<string, OpenAPIParameter>;
    requestBodies?: Record<string, OpenAPIRequestBody>;
    responses?: Record<string, OpenAPIResponse>;
  };
  tags?: Array<{ name: string; description?: string }>;
  security?: Array<Record<string, string[]>>;
  externalDocs?: { url: string; description?: string };
}

export interface OpenAPIPathItem {
  summary?: string;
  description?: string;
  get?: OpenAPIOperation;
  post?: OpenAPIOperation;
  put?: OpenAPIOperation;
  patch?: OpenAPIOperation;
  delete?: OpenAPIOperation;
  head?: OpenAPIOperation;
  options?: OpenAPIOperation;
  parameters?: OpenAPIParameter[];
}

export interface OpenAPIOperation {
  operationId?: string;
  summary?: string;
  description?: string;
  tags?: string[];
  deprecated?: boolean;
  parameters?: OpenAPIParameter[];
  requestBody?: OpenAPIRequestBody;
  responses: Record<string, OpenAPIResponse>;
  security?: Array<Record<string, string[]>>;
  externalDocs?: { url: string; description?: string };
}

export interface OpenAPIParameter {
  name: string;
  in: 'path' | 'query' | 'header' | 'cookie';
  description?: string;
  required?: boolean;
  deprecated?: boolean;
  schema?: OpenAPISchema;
  style?: string;
  explode?: boolean;
  example?: unknown;
  examples?: Record<string, { summary?: string; value: unknown }>;
}

export interface OpenAPIRequestBody {
  description?: string;
  required?: boolean;
  content: Record<string, { schema?: OpenAPISchema; example?: unknown }>;
}

export interface OpenAPIResponse {
  description: string;
  content?: Record<string, { schema?: OpenAPISchema; example?: unknown }>;
  headers?: Record<string, { schema?: OpenAPISchema; description?: string }>;
}

export interface OpenAPISchema {
  type?: string | string[];
  format?: string;
  title?: string;
  description?: string;
  nullable?: boolean;
  enum?: unknown[];
  const?: unknown;
  properties?: Record<string, OpenAPISchema>;
  required?: string[];
  additionalProperties?: boolean | OpenAPISchema;
  items?: OpenAPISchema;
  prefixItems?: OpenAPISchema[];
  allOf?: OpenAPISchema[];
  anyOf?: OpenAPISchema[];
  oneOf?: OpenAPISchema[];
  not?: OpenAPISchema;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  multipleOf?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;
  default?: unknown;
  example?: unknown;
  deprecated?: boolean;
  readOnly?: boolean;
  writeOnly?: boolean;
  $ref?: string;
  $defs?: Record<string, OpenAPISchema>;
}

// ---------------------------------------------------------------------------
// OpenAPI Generator Options
// ---------------------------------------------------------------------------

export interface OpenAPIGeneratorOptions {
  info: OpenAPIInfo;
  servers?: OpenAPIServer[];
  securitySchemes?: Record<string, OpenAPISecurityScheme>;
  tags?: Array<{ name: string; description?: string }>;
  /** Default security requirement applied to all operations */
  security?: Array<Record<string, string[]>>;
  /** Route path for serving the spec (default: /openapi.json) */
  specPath?: string;
}
