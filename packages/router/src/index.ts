/**
 * @stardust/router
 *
 * Type-safe routing with OpenAPI specification generation.
 * Re-exports all public APIs.
 */

// Core types
export type {
  HttpMethod,
  Context,
  Middleware,
  RouteHandler,
  RouteMetadata,
  RouteOptions,
  RouterOptions,
  MatchedRoute,
  // OpenAPI types
  OpenAPISpec,
  OpenAPIInfo,
  OpenAPIServer,
  OpenAPISecurityScheme,
  OpenAPIPathItem,
  OpenAPIOperation,
  OpenAPIParameter,
  OpenAPIRequestBody,
  OpenAPIResponse,
  OpenAPISchema,
  OpenAPIGeneratorOptions,
} from './types.js';

// Route
export { Route, normalizePath } from './route.js';

// Router
export { Router } from './router.js';

// Radix tree
export { RadixTree } from './tree.js';
export type { RadixNode, TreeMatch, NodeKind } from './tree.js';

// OpenAPI
export { OpenAPIGenerator, serveOpenAPISpec, schemaDescToOpenAPISchema, toOpenApiPath, jsonToYaml } from './openapi.js';

// Swagger UI
export { swaggerUI } from './swagger-ui.js';
export type { SwaggerUIOptions } from './swagger-ui.js';

// Functional route builders ("decorators")
export {
  RouteBuilder,
  route,
  get,
  post,
  put,
  patch,
  del,
  head,
  options,
  withMiddleware,
  validate,
  describe,
} from './decorators.js';

// Parameter types and utilities
export {
  coercePathParam,
  parseQueryString,
  coerceQueryParam,
  extractHeader,
  extractHeaders,
  parseCookieHeader,
  extractCookies,
  parsePathPattern,
  pathPatternToRegex,
  extractPathParams,
  PATH_PARAM_PATTERNS,
} from './param-types.js';
export type {
  PathParamType,
  PathParamDef,
  QueryParamType,
  QueryParamDef,
  HeaderParamDef,
  CookieParamDef,
  PathSegment,
} from './param-types.js';

// Response helpers
export {
  json,
  text,
  html,
  redirect,
  stream,
  file,
  noContent,
  applyResponse,
  badRequest,
  unauthorized,
  forbidden,
  notFound,
  conflict,
  unprocessable,
  tooManyRequests,
  internalError,
} from './response-helpers.js';
export type {
  ResponseValue,
  JsonResponse,
  TextResponse,
  HtmlResponse,
  RedirectResponse,
  StreamResponse,
  FileResponse,
  NoContentResponse,
  AnyResponse,
} from './response-helpers.js';
