/**
 * @stardust/http
 *
 * High-performance HTTP server with middleware pipeline.
 * Built on Node.js http module with no external framework dependencies.
 */

// Types
export * from './types.js';

// Server
export { HttpServer } from './server.js';
export type { RequestHandler, HttpServerEvents } from './server.js';

// Request
export { StardustRequest } from './request.js';
export type { StardustRequestOptions } from './request.js';

// Response
export { StardustResponse } from './response.js';

// Context
export { Context, HttpError } from './context.js';

// Middleware
export {
  compose,
  MiddlewarePipeline,
  safeMiddleware,
} from './middleware.js';
export type { Middleware, NamedMiddleware, ErrorMiddleware } from './middleware.js';

// Router
export { Router } from './router.js';
export type { RouterMatch } from './router.js';

// CORS
export { cors } from './cors.js';

// Body parsing
export {
  bodyParser,
  jsonParser,
  urlencodedParser,
  textParser,
  rawParser,
} from './body-parser.js';

// Static files
export { serveStatic } from './static.js';

// Compression
export { compression } from './compression.js';

// Error handling
export { errorHandler, notFoundHandler } from './error-handler.js';
