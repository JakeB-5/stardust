/**
 * @stardust/router - Route definition
 *
 * Encapsulates a single HTTP route: method, path, handler,
 * per-route middleware, validation schemas, and OpenAPI metadata.
 */

import type { Schema } from '@stardust/validation';
import type {
  HttpMethod,
  Middleware,
  RouteHandler,
  RouteMetadata,
  RouteOptions,
  Context,
} from './types.js';
import { parsePathPattern, type PathSegment } from './param-types.js';

// ---------------------------------------------------------------------------
// Route class
// ---------------------------------------------------------------------------

export class Route<
  TParams extends Record<string, string> = Record<string, string>,
  TQuery extends Record<string, string | string[]> = Record<string, string | string[]>,
  TBody = unknown,
  TResponse = unknown,
> {
  /** HTTP method (uppercase) */
  readonly method: HttpMethod;

  /** Raw path pattern, e.g. /users/:id */
  readonly path: string;

  /** Parsed path segments for fast introspection */
  readonly segments: PathSegment[];

  /** The route handler function */
  readonly handler: RouteHandler<TParams, TQuery, TBody, TResponse>;

  /** Middleware stack executed before the handler */
  readonly middlewares: Middleware[];

  /** Body validation schema */
  readonly bodySchema?: Schema<TBody>;

  /** Query parameter validation schema */
  readonly querySchema?: Schema<TQuery>;

  /** Response schema (used for OpenAPI documentation) */
  readonly responseSchema?: Schema<TResponse>;

  /** Path parameter schema */
  readonly paramsSchema?: Schema<TParams>;

  /** OpenAPI metadata */
  readonly meta: RouteMetadata;

  /** Expected success HTTP status code */
  readonly successStatus: number;

  constructor(
    method: HttpMethod,
    path: string,
    handler: RouteHandler<TParams, TQuery, TBody, TResponse>,
    options: RouteOptions<TBody, TQuery, TResponse, TParams> = {},
  ) {
    this.method = method;
    this.path = normalizePath(path);
    this.segments = parsePathPattern(this.path);
    this.handler = handler;
    this.middlewares = options.middleware ?? [];
    this.bodySchema = options.body;
    this.querySchema = options.query as Schema<TQuery> | undefined;
    this.responseSchema = options.response;
    this.paramsSchema = options.params as Schema<TParams> | undefined;
    this.meta = options.meta ?? {};
    this.successStatus = options.status ?? defaultStatus(method);
  }

  // -------------------------------------------------------------------------
  // Accessors
  // -------------------------------------------------------------------------

  /** Returns the path parameter names extracted from the path pattern */
  get paramNames(): string[] {
    return this.segments
      .filter((s) => s.isParam)
      .map((s) => s.value);
  }

  /** Whether this route has a body schema */
  get hasBodySchema(): boolean {
    return this.bodySchema !== undefined;
  }

  /** Whether this route has a query schema */
  get hasQuerySchema(): boolean {
    return this.querySchema !== undefined;
  }

  // -------------------------------------------------------------------------
  // Middleware composition
  // -------------------------------------------------------------------------

  /**
   * Build the full middleware chain for this route, including validation middleware.
   * Returns an async function that runs all middlewares then calls the handler.
   */
  compose(): (ctx: Context<TParams, TQuery, TBody>) => Promise<void> {
    const middlewares = [...this.middlewares];

    // Prepend body validation middleware if schema is present
    if (this.bodySchema) {
      const bodySchema = this.bodySchema;
      middlewares.unshift(async (ctx: Context, next: () => Promise<void>) => {
        const result = bodySchema.safeParse(ctx.body);
        if (!result.success) {
          ctx.status = 422;
          await ctx.json(
            {
              error: 'Validation Error',
              details: result.error.issues,
            },
            422,
          );
          return;
        }
        (ctx as Context<TParams, TQuery, TBody>).body = result.data as TBody;
        await next();
      });
    }

    // Prepend query validation middleware if schema is present
    if (this.querySchema) {
      const querySchema = this.querySchema;
      middlewares.unshift(async (ctx: Context, next: () => Promise<void>) => {
        const result = querySchema.safeParse(ctx.query);
        if (!result.success) {
          ctx.status = 422;
          await ctx.json(
            {
              error: 'Validation Error',
              details: result.error.issues,
            },
            422,
          );
          return;
        }
        (ctx as Context<TParams, TQuery, TBody>).query = result.data as TQuery;
        await next();
      });
    }

    const handler = this.handler;

    return async (ctx: Context<TParams, TQuery, TBody>): Promise<void> => {
      let index = 0;

      const next = async (): Promise<void> => {
        if (index < middlewares.length) {
          const mw = middlewares[index++]!;
          await mw(ctx as unknown as Context, next);
        } else {
          const result = await handler(ctx);
          // If the handler returned a value and headers haven't been sent yet, auto-send JSON
          if (result !== undefined && !ctx.headersSent) {
            await ctx.json(result, ctx.status || this.successStatus);
          }
        }
      };

      await next();
    };
  }

  // -------------------------------------------------------------------------
  // Clone with overrides
  // -------------------------------------------------------------------------

  withMiddleware(middlewares: Middleware[]): Route<TParams, TQuery, TBody, TResponse> {
    return new Route(this.method, this.path, this.handler, {
      body: this.bodySchema,
      query: this.querySchema as Schema<TQuery>,
      response: this.responseSchema,
      params: this.paramsSchema as Schema<TParams>,
      middleware: [...middlewares, ...this.middlewares],
      meta: this.meta,
      status: this.successStatus,
    });
  }

  withMeta(meta: RouteMetadata): Route<TParams, TQuery, TBody, TResponse> {
    return new Route(this.method, this.path, this.handler, {
      body: this.bodySchema,
      query: this.querySchema as Schema<TQuery>,
      response: this.responseSchema,
      params: this.paramsSchema as Schema<TParams>,
      middleware: this.middlewares,
      meta: { ...this.meta, ...meta },
      status: this.successStatus,
    });
  }

  // -------------------------------------------------------------------------
  // Introspection
  // -------------------------------------------------------------------------

  /** Returns a human-readable description of this route */
  toString(): string {
    return `${this.method} ${this.path}`;
  }

  toJSON(): object {
    return {
      method: this.method,
      path: this.path,
      meta: this.meta,
      paramNames: this.paramNames,
      successStatus: this.successStatus,
    };
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Normalize a path: ensure leading slash, no trailing slash (except root).
 */
export function normalizePath(path: string): string {
  let normalized = path.startsWith('/') ? path : '/' + path;
  if (normalized.length > 1 && normalized.endsWith('/')) {
    normalized = normalized.slice(0, -1);
  }
  return normalized;
}

/**
 * Return the default success HTTP status code for the given HTTP method.
 */
function defaultStatus(method: HttpMethod): number {
  switch (method) {
    case 'POST':
      return 201;
    case 'DELETE':
      return 204;
    default:
      return 200;
  }
}
