/**
 * @stardust/router - Main Router class
 *
 * Provides a fluent API for registering routes and composing them into
 * a single middleware function compatible with @stardust/http.
 *
 * Features:
 *   - All HTTP methods: get, post, put, patch, delete, head, options
 *   - Route grouping with prefix and shared middleware: group()
 *   - Nested router mounting: use()
 *   - Per-route middleware
 *   - Radix tree route matching
 *   - Automatic 404 / 405 handling
 *   - OpenAPI spec generation integration
 */

import type { Schema } from '@stardust/validation';
import { Route, normalizePath } from './route.js';
import { RadixTree } from './tree.js';
import type {
  HttpMethod,
  Middleware,
  RouteHandler,
  RouteOptions,
  RouterOptions,
  Context,
} from './types.js';

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

export class Router {
  private _tree: RadixTree = new RadixTree();
  private _prefix: string;
  private _middlewares: Middleware[];
  private _caseSensitive: boolean;
  private _strictSlash: boolean;
  private _tags: string[];

  constructor(options: RouterOptions = {}) {
    this._prefix = options.prefix ? normalizePath(options.prefix) : '';
    this._middlewares = options.middleware ?? [];
    this._caseSensitive = options.caseSensitive ?? false;
    this._strictSlash = options.strictSlash ?? false;
    this._tags = options.tags ?? [];
  }

  // -------------------------------------------------------------------------
  // Route registration
  // -------------------------------------------------------------------------

  /**
   * Register a GET route.
   */
  get<
    TParams extends Record<string, string> = Record<string, string>,
    TQuery extends Record<string, string | string[]> = Record<string, string | string[]>,
    TBody = unknown,
    TResponse = unknown,
  >(
    path: string,
    handlerOrOptions:
      | RouteHandler<TParams, TQuery, TBody, TResponse>
      | RouteOptions<TBody, TQuery, TResponse, TParams>,
    handler?: RouteHandler<TParams, TQuery, TBody, TResponse>,
  ): this {
    return this._register('GET', path, handlerOrOptions, handler);
  }

  /**
   * Register a POST route.
   */
  post<
    TParams extends Record<string, string> = Record<string, string>,
    TQuery extends Record<string, string | string[]> = Record<string, string | string[]>,
    TBody = unknown,
    TResponse = unknown,
  >(
    path: string,
    handlerOrOptions:
      | RouteHandler<TParams, TQuery, TBody, TResponse>
      | RouteOptions<TBody, TQuery, TResponse, TParams>,
    handler?: RouteHandler<TParams, TQuery, TBody, TResponse>,
  ): this {
    return this._register('POST', path, handlerOrOptions, handler);
  }

  /**
   * Register a PUT route.
   */
  put<
    TParams extends Record<string, string> = Record<string, string>,
    TQuery extends Record<string, string | string[]> = Record<string, string | string[]>,
    TBody = unknown,
    TResponse = unknown,
  >(
    path: string,
    handlerOrOptions:
      | RouteHandler<TParams, TQuery, TBody, TResponse>
      | RouteOptions<TBody, TQuery, TResponse, TParams>,
    handler?: RouteHandler<TParams, TQuery, TBody, TResponse>,
  ): this {
    return this._register('PUT', path, handlerOrOptions, handler);
  }

  /**
   * Register a PATCH route.
   */
  patch<
    TParams extends Record<string, string> = Record<string, string>,
    TQuery extends Record<string, string | string[]> = Record<string, string | string[]>,
    TBody = unknown,
    TResponse = unknown,
  >(
    path: string,
    handlerOrOptions:
      | RouteHandler<TParams, TQuery, TBody, TResponse>
      | RouteOptions<TBody, TQuery, TResponse, TParams>,
    handler?: RouteHandler<TParams, TQuery, TBody, TResponse>,
  ): this {
    return this._register('PATCH', path, handlerOrOptions, handler);
  }

  /**
   * Register a DELETE route.
   */
  delete<
    TParams extends Record<string, string> = Record<string, string>,
    TQuery extends Record<string, string | string[]> = Record<string, string | string[]>,
    TBody = unknown,
    TResponse = unknown,
  >(
    path: string,
    handlerOrOptions:
      | RouteHandler<TParams, TQuery, TBody, TResponse>
      | RouteOptions<TBody, TQuery, TResponse, TParams>,
    handler?: RouteHandler<TParams, TQuery, TBody, TResponse>,
  ): this {
    return this._register('DELETE', path, handlerOrOptions, handler);
  }

  /**
   * Register a HEAD route.
   */
  head<
    TParams extends Record<string, string> = Record<string, string>,
    TQuery extends Record<string, string | string[]> = Record<string, string | string[]>,
    TBody = unknown,
    TResponse = unknown,
  >(
    path: string,
    handlerOrOptions:
      | RouteHandler<TParams, TQuery, TBody, TResponse>
      | RouteOptions<TBody, TQuery, TResponse, TParams>,
    handler?: RouteHandler<TParams, TQuery, TBody, TResponse>,
  ): this {
    return this._register('HEAD', path, handlerOrOptions, handler);
  }

  /**
   * Register an OPTIONS route.
   */
  options<
    TParams extends Record<string, string> = Record<string, string>,
    TQuery extends Record<string, string | string[]> = Record<string, string | string[]>,
    TBody = unknown,
    TResponse = unknown,
  >(
    path: string,
    handlerOrOptions:
      | RouteHandler<TParams, TQuery, TBody, TResponse>
      | RouteOptions<TBody, TQuery, TResponse, TParams>,
    handler?: RouteHandler<TParams, TQuery, TBody, TResponse>,
  ): this {
    return this._register('OPTIONS', path, handlerOrOptions, handler);
  }

  /**
   * Register a route for any HTTP method.
   */
  any<
    TParams extends Record<string, string> = Record<string, string>,
    TQuery extends Record<string, string | string[]> = Record<string, string | string[]>,
    TBody = unknown,
    TResponse = unknown,
  >(
    methods: HttpMethod[],
    path: string,
    handlerOrOptions:
      | RouteHandler<TParams, TQuery, TBody, TResponse>
      | RouteOptions<TBody, TQuery, TResponse, TParams>,
    handler?: RouteHandler<TParams, TQuery, TBody, TResponse>,
  ): this {
    for (const method of methods) {
      this._register(method, path, handlerOrOptions, handler);
    }
    return this;
  }

  /**
   * Add a pre-built Route object directly.
   */
  addRoute(route: Route): this {
    const fullPath = this._prefix + route.path;
    const allTags = [...this._tags, ...(route.meta.tags ?? [])];
    const prefixedRoute = new Route(
      route.method,
      fullPath,
      route.handler,
      {
        middleware: [...this._middlewares, ...route.middlewares],
        body: route.bodySchema,
        query: route.querySchema as Schema<unknown> | undefined,
        response: route.responseSchema,
        params: route.paramsSchema as Schema<unknown> | undefined,
        meta: {
          ...route.meta,
          tags: allTags.length > 0 ? allTags : undefined,
        },
        status: route.successStatus,
      },
    );
    this._tree.insert(prefixedRoute);
    return this;
  }

  // -------------------------------------------------------------------------
  // Grouping
  // -------------------------------------------------------------------------

  /**
   * Define a group of routes sharing a common prefix and optional middleware.
   *
   * @example
   * ```ts
   * router.group('/api/v1', (r) => {
   *   r.get('/users', listUsersHandler);
   *   r.post('/users', createUserHandler);
   * });
   * ```
   */
  group(
    prefix: string,
    callback: (router: Router) => void,
    options: Omit<RouterOptions, 'prefix'> = {},
  ): this {
    const fullPrefix = this._prefix + normalizePath(prefix);
    const sub = new Router({
      ...options,
      prefix: fullPrefix,
      middleware: [...this._middlewares, ...(options.middleware ?? [])],
      caseSensitive: options.caseSensitive ?? this._caseSensitive,
      strictSlash: options.strictSlash ?? this._strictSlash,
      tags: [...this._tags, ...(options.tags ?? [])],
    });

    callback(sub);

    // Merge all routes from the sub-router into this tree
    for (const route of sub._tree.allRoutes()) {
      this._tree.insert(route);
    }

    return this;
  }

  /**
   * Mount a sub-router under a prefix.
   *
   * @example
   * ```ts
   * const usersRouter = new Router();
   * usersRouter.get('/:id', getUser);
   *
   * router.use('/users', usersRouter);
   * // → registers GET /users/:id
   * ```
   */
  use(prefix: string, subRouter: Router): this {
    const fullPrefix = this._prefix + normalizePath(prefix);

    for (const route of subRouter._tree.allRoutes()) {
      // Strip the sub-router's own prefix (if any) and add our combined prefix
      const relativePath = route.path.startsWith(subRouter._prefix)
        ? route.path.slice(subRouter._prefix.length) || '/'
        : route.path;

      const newPath = fullPrefix + (relativePath === '/' ? '' : normalizePath(relativePath));

      const merged = new Route(
        route.method,
        newPath || '/',
        route.handler,
        {
          middleware: [...this._middlewares, ...route.middlewares],
          body: route.bodySchema,
          query: route.querySchema as Schema<unknown> | undefined,
          response: route.responseSchema,
          params: route.paramsSchema as Schema<unknown> | undefined,
          meta: {
            ...route.meta,
            tags: [...this._tags, ...(route.meta.tags ?? [])],
          },
          status: route.successStatus,
        },
      );

      this._tree.insert(merged);
    }

    return this;
  }

  /**
   * Attach middleware to the router level.
   * All routes registered after this call will include this middleware.
   */
  useMiddleware(...fns: Middleware[]): this {
    this._middlewares = [...this._middlewares, ...fns];
    return this;
  }

  // -------------------------------------------------------------------------
  // Dispatch / middleware
  // -------------------------------------------------------------------------

  /**
   * Returns a middleware function that handles all registered routes.
   * Plug this into your @stardust/http application.
   *
   * @example
   * ```ts
   * app.use(router.routes());
   * ```
   */
  routes(): Middleware {
    return async (ctx: Context, next: () => Promise<void>) => {
      const method = ctx.req.method?.toUpperCase() ?? 'GET';
      const url = ctx.req.url ?? '/';
      const path = url.split('?')[0]!;

      const match = this._tree.find(method, path);

      if (!match) {
        // Check if path exists for any method (405 vs 404)
        const allowed = this._tree.allowedMethods(path);
        if (allowed.length > 0) {
          ctx.status = 405;
          ctx.setHeader('Allow', allowed.join(', '));
          await ctx.json(
            {
              error: 'Method Not Allowed',
              allowed,
            },
            405,
          );
          return;
        }
        // 404 — delegate to next middleware
        await next();
        return;
      }

      // Attach matched params to context
      ctx.params = match.params as typeof ctx.params;

      // Run the route's composed middleware chain
      const composed = match.route.compose();
      await composed(ctx as Context<Record<string, string>, Record<string, string | string[]>, unknown>);
    };
  }

  /**
   * Alias for routes() — returns the composed middleware.
   */
  middleware(): Middleware {
    return this.routes();
  }

  // -------------------------------------------------------------------------
  // Introspection
  // -------------------------------------------------------------------------

  /**
   * Return all registered routes.
   */
  allRoutes(): Route[] {
    return this._tree.allRoutes();
  }

  /**
   * Pretty-print the radix tree for debugging.
   */
  debug(): string {
    return this._tree.debug();
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  private _register<
    TParams extends Record<string, string>,
    TQuery extends Record<string, string | string[]>,
    TBody,
    TResponse,
  >(
    method: HttpMethod,
    path: string,
    handlerOrOptions:
      | RouteHandler<TParams, TQuery, TBody, TResponse>
      | RouteOptions<TBody, TQuery, TResponse, TParams>,
    handler?: RouteHandler<TParams, TQuery, TBody, TResponse>,
  ): this {
    let resolvedHandler: RouteHandler<TParams, TQuery, TBody, TResponse>;
    let resolvedOptions: RouteOptions<TBody, TQuery, TResponse, TParams>;

    if (typeof handlerOrOptions === 'function') {
      resolvedHandler = handlerOrOptions;
      resolvedOptions = {};
    } else {
      resolvedOptions = handlerOrOptions;
      resolvedHandler = handler!;
    }

    const fullPath = this._prefix
      ? this._prefix + normalizePath(path)
      : normalizePath(path);

    // Merge router-level tags with route-level tags
    const routeTags = resolvedOptions.meta?.tags ?? [];
    const allTags = [...this._tags, ...routeTags];

    const route = new Route<TParams, TQuery, TBody, TResponse>(
      method,
      fullPath,
      resolvedHandler,
      {
        ...resolvedOptions,
        middleware: [...this._middlewares, ...(resolvedOptions.middleware ?? [])],
        meta: {
          ...resolvedOptions.meta,
          tags: allTags.length > 0 ? allTags : undefined,
        },
      },
    );

    this._tree.insert(route);
    return this;
  }
}
