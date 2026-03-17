/**
 * @stardust/router - Functional route builders ("decorators")
 *
 * These are NOT TypeScript class decorators — they are plain functions that
 * return route builder objects for composing route definitions in a
 * functional / declarative style.
 *
 * Usage:
 *   const listUsers = route('GET', '/users')
 *     .middleware(authMiddleware)
 *     .validate({ query: userQuerySchema })
 *     .describe({ summary: 'List users', tags: ['users'] })
 *     .handle(async (ctx) => { ... });
 */

import type { Schema } from '@stardust/validation';
import { Route } from './route.js';
import type {
  HttpMethod,
  Middleware,
  RouteHandler,
  RouteMetadata,
  RouteOptions,
} from './types.js';

// ---------------------------------------------------------------------------
// RouteBuilder
// ---------------------------------------------------------------------------

/**
 * Fluent builder for constructing a Route definition.
 */
export class RouteBuilder<
  TParams extends Record<string, string> = Record<string, string>,
  TQuery extends Record<string, string | string[]> = Record<string, string | string[]>,
  TBody = unknown,
  TResponse = unknown,
> {
  private _method: HttpMethod;
  private _path: string;
  private _middlewares: Middleware[] = [];
  private _bodySchema?: Schema<TBody>;
  private _querySchema?: Schema<TQuery>;
  private _responseSchema?: Schema<TResponse>;
  private _paramsSchema?: Schema<TParams>;
  private _meta: RouteMetadata = {};
  private _status?: number;

  constructor(method: HttpMethod, path: string) {
    this._method = method;
    this._path = path;
  }

  // -------------------------------------------------------------------------
  // Middleware
  // -------------------------------------------------------------------------

  /**
   * Attach one or more middleware functions to this route.
   * Middleware run in order before the handler.
   */
  middleware(...fns: Middleware[]): this {
    const copy = this._copy();
    copy._middlewares = [...this._middlewares, ...fns];
    return copy;
  }

  // -------------------------------------------------------------------------
  // Validation
  // -------------------------------------------------------------------------

  /**
   * Attach validation schemas.
   * Each schema is applied before the handler runs; failures return 422.
   */
  validate<
    NewBody = TBody,
    NewQuery extends Record<string, string | string[]> = TQuery,
    NewResponse = TResponse,
    NewParams extends Record<string, string> = TParams,
  >(schemas: {
    body?: Schema<NewBody>;
    query?: Schema<NewQuery>;
    response?: Schema<NewResponse>;
    params?: Schema<NewParams>;
  }): RouteBuilder<NewParams, NewQuery, NewBody, NewResponse> {
    const copy = (this as unknown as RouteBuilder<NewParams, NewQuery, NewBody, NewResponse>)._copy();
    if (schemas.body !== undefined) copy._bodySchema = schemas.body;
    if (schemas.query !== undefined) copy._querySchema = schemas.query;
    if (schemas.response !== undefined) copy._responseSchema = schemas.response;
    if (schemas.params !== undefined) copy._paramsSchema = schemas.params;
    return copy;
  }

  /**
   * Attach a body schema (shorthand).
   */
  body<NewBody>(schema: Schema<NewBody>): RouteBuilder<TParams, TQuery, NewBody, TResponse> {
    const copy = (this as unknown as RouteBuilder<TParams, TQuery, NewBody, TResponse>)._copy();
    copy._bodySchema = schema;
    return copy;
  }

  /**
   * Attach a query schema (shorthand).
   */
  query<NewQuery extends Record<string, string | string[]>>(
    schema: Schema<NewQuery>,
  ): RouteBuilder<TParams, NewQuery, TBody, TResponse> {
    const copy = (this as unknown as RouteBuilder<TParams, NewQuery, TBody, TResponse>)._copy();
    copy._querySchema = schema;
    return copy;
  }

  /**
   * Attach a response schema (shorthand, used for OpenAPI docs).
   */
  response<NewResponse>(
    schema: Schema<NewResponse>,
  ): RouteBuilder<TParams, TQuery, TBody, NewResponse> {
    const copy = (this as unknown as RouteBuilder<TParams, TQuery, TBody, NewResponse>)._copy();
    copy._responseSchema = schema;
    return copy;
  }

  // -------------------------------------------------------------------------
  // OpenAPI metadata
  // -------------------------------------------------------------------------

  /**
   * Attach OpenAPI metadata to the route.
   */
  describe(metadata: RouteMetadata): this {
    const copy = this._copy();
    copy._meta = { ...this._meta, ...metadata };
    return copy;
  }

  /**
   * Shorthand: set the summary.
   */
  summary(text: string): this {
    return this.describe({ summary: text });
  }

  /**
   * Shorthand: set the description.
   */
  description(text: string): this {
    return this.describe({ description: text });
  }

  /**
   * Shorthand: set tags.
   */
  tags(...tags: string[]): this {
    return this.describe({ tags });
  }

  /**
   * Mark the route as deprecated in the OpenAPI spec.
   */
  deprecated(value = true): this {
    return this.describe({ deprecated: value });
  }

  /**
   * Set the operation ID.
   */
  operationId(id: string): this {
    return this.describe({ operationId: id });
  }

  /**
   * Attach security requirements.
   */
  security(requirements: Array<Record<string, string[]>>): this {
    return this.describe({ security: requirements });
  }

  // -------------------------------------------------------------------------
  // Response status
  // -------------------------------------------------------------------------

  /**
   * Set the expected success HTTP status code (overrides method default).
   */
  status(code: number): this {
    const copy = this._copy();
    copy._status = code;
    return copy;
  }

  // -------------------------------------------------------------------------
  // Build
  // -------------------------------------------------------------------------

  /**
   * Finalise the builder and produce a Route instance with the given handler.
   */
  handle(
    handler: RouteHandler<TParams, TQuery, TBody, TResponse>,
  ): Route<TParams, TQuery, TBody, TResponse> {
    const options: RouteOptions<TBody, TQuery, TResponse, TParams> = {
      middleware: this._middlewares,
      body: this._bodySchema,
      query: this._querySchema,
      response: this._responseSchema,
      params: this._paramsSchema,
      meta: this._meta,
      status: this._status,
    };
    return new Route<TParams, TQuery, TBody, TResponse>(
      this._method,
      this._path,
      handler,
      options,
    );
  }

  // -------------------------------------------------------------------------
  // Internal clone helper
  // -------------------------------------------------------------------------

  private _copy(): this {
    const copy = Object.create(Object.getPrototypeOf(this)) as this;
    Object.assign(copy, this);
    copy._middlewares = [...this._middlewares];
    copy._meta = { ...this._meta };
    return copy;
  }
}

// ---------------------------------------------------------------------------
// Top-level factory functions
// ---------------------------------------------------------------------------

/**
 * Create a route builder for any HTTP method.
 *
 * @example
 * ```ts
 * const getUser = route('GET', '/users/:id')
 *   .describe({ summary: 'Get user by ID', tags: ['users'] })
 *   .handle(async (ctx) => ({ id: ctx.params.id }));
 * ```
 */
export function route(method: HttpMethod, path: string): RouteBuilder {
  return new RouteBuilder(method, path);
}

/** Shorthand: GET */
export function get(path: string): RouteBuilder {
  return route('GET', path);
}

/** Shorthand: POST */
export function post(path: string): RouteBuilder {
  return route('POST', path);
}

/** Shorthand: PUT */
export function put(path: string): RouteBuilder {
  return route('PUT', path);
}

/** Shorthand: PATCH */
export function patch(path: string): RouteBuilder {
  return route('PATCH', path);
}

/** Shorthand: DELETE */
export function del(path: string): RouteBuilder {
  return route('DELETE', path);
}

/** Shorthand: HEAD */
export function head(path: string): RouteBuilder {
  return route('HEAD', path);
}

/** Shorthand: OPTIONS */
export function options(path: string): RouteBuilder {
  return route('OPTIONS', path);
}

// ---------------------------------------------------------------------------
// Standalone middleware decorator
// ---------------------------------------------------------------------------

/**
 * Wrap a handler function with additional middleware, returning a new handler.
 * Useful for composing reusable middleware stacks.
 *
 * @example
 * ```ts
 * const handler = withMiddleware([authMiddleware, logMiddleware], myHandler);
 * ```
 */
export function withMiddleware<
  TParams extends Record<string, string>,
  TQuery extends Record<string, string | string[]>,
  TBody,
  TResponse,
>(
  middlewares: Middleware[],
  handler: RouteHandler<TParams, TQuery, TBody, TResponse>,
): RouteHandler<TParams, TQuery, TBody, TResponse> {
  return async (ctx) => {
    let index = 0;
    let result: TResponse | undefined;

    const next = async (): Promise<void> => {
      if (index < middlewares.length) {
        const mw = middlewares[index++]!;
        await mw(ctx as never, next);
      } else {
        result = await Promise.resolve(handler(ctx));
      }
    };

    await next();
    return result as TResponse;
  };
}

// ---------------------------------------------------------------------------
// Validation decorator
// ---------------------------------------------------------------------------

/**
 * Attach validation schemas to an existing Route, returning a new Route.
 *
 * @example
 * ```ts
 * const validatedRoute = validate(myRoute, { body: createUserSchema });
 * ```
 */
export function validate<
  TParams extends Record<string, string>,
  TQuery extends Record<string, string | string[]>,
  TBody,
  TResponse,
>(
  existing: Route<TParams, TQuery, TBody, TResponse>,
  schemas: {
    body?: Schema<TBody>;
    query?: Schema<TQuery>;
    response?: Schema<TResponse>;
    params?: Schema<TParams>;
  },
): Route<TParams, TQuery, TBody, TResponse> {
  return new Route<TParams, TQuery, TBody, TResponse>(
    existing.method,
    existing.path,
    existing.handler,
    {
      middleware: existing.middlewares,
      body: schemas.body ?? existing.bodySchema,
      query: schemas.query ?? (existing.querySchema as Schema<TQuery> | undefined),
      response: schemas.response ?? existing.responseSchema,
      params: schemas.params ?? (existing.paramsSchema as Schema<TParams> | undefined),
      meta: existing.meta,
      status: existing.successStatus,
    },
  );
}

// ---------------------------------------------------------------------------
// Metadata decorator
// ---------------------------------------------------------------------------

/**
 * Attach OpenAPI metadata to an existing Route, returning a new Route.
 *
 * @example
 * ```ts
 * const docRoute = describe(myRoute, { summary: 'Create user', tags: ['users'] });
 * ```
 */
export function describe<
  TParams extends Record<string, string>,
  TQuery extends Record<string, string | string[]>,
  TBody,
  TResponse,
>(
  existing: Route<TParams, TQuery, TBody, TResponse>,
  metadata: RouteMetadata,
): Route<TParams, TQuery, TBody, TResponse> {
  return existing.withMeta(metadata);
}
