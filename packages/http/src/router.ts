/**
 * @stardust/http - Router
 *
 * Radix-tree based HTTP router with path parameter support,
 * wildcard routes, route groups, and middleware composition.
 */

import type { Context } from './context.js';
import type { Middleware } from './middleware.js';
import { compose } from './middleware.js';
import type { HttpMethod, RouteHandler, RouteDefinition } from './types.js';

// ---------------------------------------------------------------------------
// Radix tree node
// ---------------------------------------------------------------------------

interface RadixNode {
  /** Static children keyed by path segment */
  children: Map<string, RadixNode>;
  /** Param child (for `:param` segments) */
  paramChild: RadixNode | null;
  /** Param name when this node is a param */
  paramName: string | null;
  /** Wildcard child (for `*`) */
  wildcardChild: RadixNode | null;
  /** Route handlers keyed by HTTP method */
  handlers: Map<string, RouteHandler>;
  /** Middlewares to run for this route */
  middlewares: Map<string, Middleware[]>;
  /** Full pattern for this route */
  patterns: Map<string, string>;
}

function createNode(): RadixNode {
  return {
    children: new Map(),
    paramChild: null,
    paramName: null,
    wildcardChild: null,
    handlers: new Map(),
    middlewares: new Map(),
    patterns: new Map(),
  };
}

// ---------------------------------------------------------------------------
// Route match result
// ---------------------------------------------------------------------------

export interface RouterMatch {
  handler: RouteHandler;
  params: Record<string, string>;
  middlewares: Middleware[];
  pattern: string;
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

/**
 * High-performance HTTP router using a radix tree.
 *
 * @example
 * const router = new Router();
 * router.get('/users/:id', async (ctx) => {
 *   ctx.json({ id: ctx.params.id });
 * });
 * router.post('/users', async (ctx) => {
 *   ctx.json({ created: true });
 * });
 */
export class Router {
  private readonly _root: RadixNode = createNode();
  private readonly _globalMiddlewares: Middleware[] = [];
  private _prefix: string;

  constructor(prefix = '') {
    this._prefix = prefix.replace(/\/$/, '');
  }

  // -------------------------------------------------------------------------
  // Route registration
  // -------------------------------------------------------------------------

  /**
   * Register a GET route.
   */
  get(path: string, ...handlers: (Middleware | RouteHandler)[]): this {
    return this._addRoute('GET', path, handlers);
  }

  /**
   * Register a POST route.
   */
  post(path: string, ...handlers: (Middleware | RouteHandler)[]): this {
    return this._addRoute('POST', path, handlers);
  }

  /**
   * Register a PUT route.
   */
  put(path: string, ...handlers: (Middleware | RouteHandler)[]): this {
    return this._addRoute('PUT', path, handlers);
  }

  /**
   * Register a PATCH route.
   */
  patch(path: string, ...handlers: (Middleware | RouteHandler)[]): this {
    return this._addRoute('PATCH', path, handlers);
  }

  /**
   * Register a DELETE route.
   */
  delete(path: string, ...handlers: (Middleware | RouteHandler)[]): this {
    return this._addRoute('DELETE', path, handlers);
  }

  /**
   * Register a HEAD route.
   */
  head(path: string, ...handlers: (Middleware | RouteHandler)[]): this {
    return this._addRoute('HEAD', path, handlers);
  }

  /**
   * Register an OPTIONS route.
   */
  options(path: string, ...handlers: (Middleware | RouteHandler)[]): this {
    return this._addRoute('OPTIONS', path, handlers);
  }

  /**
   * Register a route for all HTTP methods.
   */
  all(path: string, ...handlers: (Middleware | RouteHandler)[]): this {
    return this._addRoute('ALL', path, handlers);
  }

  // -------------------------------------------------------------------------
  // Route groups
  // -------------------------------------------------------------------------

  /**
   * Create a sub-router with a path prefix.
   *
   * @example
   * const api = router.prefix('/api/v1');
   * api.get('/users', handleGetUsers);
   */
  prefix(prefixPath: string): Router {
    const child = new Router(this._prefix + prefixPath);
    // Share the same root so routes are merged
    return child._withRoot(this._root, this._globalMiddlewares);
  }

  private _withRoot(root: RadixNode, middlewares: Middleware[]): this {
    (this as { _root: RadixNode })._root = root;
    (this._globalMiddlewares as Middleware[]).push(...middlewares);
    return this;
  }

  // -------------------------------------------------------------------------
  // Global middleware
  // -------------------------------------------------------------------------

  /**
   * Add router-level middleware.
   */
  use(...middlewares: Middleware[]): this {
    this._globalMiddlewares.push(...middlewares);
    return this;
  }

  // -------------------------------------------------------------------------
  // Lookup
  // -------------------------------------------------------------------------

  /**
   * Find the matching route for the given method and path.
   * Returns null if no route matches.
   */
  find(method: string, path: string): RouterMatch | null {
    const normalizedPath = path === '' ? '/' : path;
    const segments = normalizedPath.split('/').filter((s) => s !== '');
    const params: Record<string, string> = {};

    const match = this._search(this._root, segments, 0, params);
    if (!match) return null;

    const upperMethod = method.toUpperCase();
    const handler =
      match.handlers.get(upperMethod) ??
      match.handlers.get('ALL');
    if (!handler) return null;

    const middlewares = [
      ...this._globalMiddlewares,
      ...(match.middlewares.get(upperMethod) ?? match.middlewares.get('ALL') ?? []),
    ];
    const pattern = match.patterns.get(upperMethod) ?? match.patterns.get('ALL') ?? path;

    return { handler, params, middlewares, pattern };
  }

  /**
   * Returns a middleware that handles routing.
   */
  routes(): Middleware {
    return async (ctx: Context, next: () => Promise<void>): Promise<void> => {
      const match = this.find(ctx.method, ctx.path);

      if (!match) {
        await next();
        return;
      }

      // Set path params on the request
      ctx.request.setParams(match.params);

      if (match.middlewares.length > 0) {
        const composed = compose([
          ...match.middlewares,
          async (c: Context) => match.handler(c),
        ]);
        await composed(ctx, next);
      } else {
        await match.handler(ctx);
      }
    };
  }

  /**
   * Returns a middleware that handles 405 Method Not Allowed.
   * Should be placed after `routes()`.
   */
  allowedMethods(): Middleware {
    return async (ctx: Context, next: () => Promise<void>): Promise<void> => {
      // Check allowed methods BEFORE calling next so we can intercept
      const allowed = this._getAllowedMethods(ctx.path);
      if (allowed.length > 0 && !this.find(ctx.method, ctx.path)) {
        // Path exists but method is not allowed
        ctx.response.setHeader('Allow', allowed.join(', '));
        ctx.response.status(405).json({
          error: {
            code: 'METHOD_NOT_ALLOWED',
            message: `Method ${ctx.method} not allowed. Allowed: ${allowed.join(', ')}`,
          },
        });
        return;
      }
      await next();
    };
  }

  // -------------------------------------------------------------------------
  // Internal helpers
  // -------------------------------------------------------------------------

  private _addRoute(
    method: HttpMethod,
    path: string,
    handlers: (Middleware | RouteHandler)[],
  ): this {
    const fullPath = this._prefix + (path === '/' ? '/' : path);
    const finalHandler = handlers[handlers.length - 1] as RouteHandler;
    const middlewares = handlers.slice(0, -1) as Middleware[];

    const segments = fullPath.split('/').filter((s) => s !== '');
    let node = this._root;

    for (const segment of segments) {
      if (segment.startsWith(':')) {
        // Param segment
        if (!node.paramChild) {
          node.paramChild = createNode();
          node.paramChild.paramName = segment.slice(1);
        }
        node = node.paramChild;
      } else if (segment === '*') {
        // Wildcard segment
        if (!node.wildcardChild) {
          node.wildcardChild = createNode();
        }
        node = node.wildcardChild;
      } else {
        // Static segment
        if (!node.children.has(segment)) {
          node.children.set(segment, createNode());
        }
        node = node.children.get(segment)!;
      }
    }

    node.handlers.set(method, finalHandler);
    node.middlewares.set(method, middlewares);
    node.patterns.set(method, fullPath);
    return this;
  }

  private _search(
    node: RadixNode,
    segments: string[],
    depth: number,
    params: Record<string, string>,
  ): RadixNode | null {
    // Reached the end of path
    if (depth === segments.length) {
      if (node.handlers.size > 0) return node;
      return null;
    }

    const segment = segments[depth]!;

    // 1. Try static match
    const staticChild = node.children.get(segment);
    if (staticChild) {
      const result = this._search(staticChild, segments, depth + 1, params);
      if (result) return result;
    }

    // 2. Try param match
    if (node.paramChild) {
      const savedParams = { ...params };
      params[node.paramChild.paramName!] = decodeURIComponent(segment);
      const result = this._search(node.paramChild, segments, depth + 1, params);
      if (result) return result;
      // Restore params on backtrack
      Object.keys(params).forEach((k) => {
        if (!(k in savedParams)) delete params[k];
        else params[k] = savedParams[k]!;
      });
    }

    // 3. Try wildcard match (captures all remaining segments)
    if (node.wildcardChild) {
      params['*'] = segments.slice(depth).join('/');
      if (node.wildcardChild.handlers.size > 0) return node.wildcardChild;
    }

    return null;
  }

  private _getAllowedMethods(path: string): string[] {
    const segments = path.split('/').filter((s) => s !== '');
    const params: Record<string, string> = {};
    const node = this._search(this._root, segments, 0, params);
    if (!node) return [];

    const methods = [...node.handlers.keys()].filter((m) => m !== 'ALL');
    if (node.handlers.has('ALL')) {
      return ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
    }
    return methods;
  }
}
