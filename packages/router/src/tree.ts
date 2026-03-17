/**
 * @stardust/router - Radix Tree for efficient route matching
 *
 * Implements a compressed radix (Patricia) tree that supports:
 *   - Static segments:     /users/profile
 *   - Parameter segments:  /users/:id
 *   - Optional parameters: /users/:id?
 *   - Regex constraints:   /users/:id(\\d+)
 *   - Wildcard segments:   /files/*
 *
 * Priority: static > constrained param > param > wildcard
 */

import type { Route } from './route.js';

// ---------------------------------------------------------------------------
// Node kinds
// ---------------------------------------------------------------------------

export type NodeKind = 'static' | 'param' | 'optional-param' | 'wildcard';

// ---------------------------------------------------------------------------
// Radix Tree Node
// ---------------------------------------------------------------------------

export interface RadixNode {
  /** The path segment this node represents */
  label: string;
  /** Node kind determines matching priority */
  kind: NodeKind;
  /** Parameter name if kind is 'param' or 'optional-param' */
  paramName?: string;
  /** Regex constraint for constrained params */
  constraint?: RegExp;
  /** Routes registered at this node, keyed by HTTP method */
  routes: Map<string, Route>;
  /** Static child nodes, keyed by their label */
  staticChildren: Map<string, RadixNode>;
  /**
   * Parameter child nodes — multiple allowed to support constrained variants.
   * Constrained nodes appear first; unconstrained last.
   */
  paramChildren: RadixNode[];
  /** Optional parameter child nodes (multiple allowed) */
  optionalParamChildren: RadixNode[];
  /** Wildcard child node */
  wildcardChild?: RadixNode;
}

function createNode(label: string, kind: NodeKind = 'static'): RadixNode {
  return {
    label,
    kind,
    routes: new Map(),
    staticChildren: new Map(),
    paramChildren: [],
    optionalParamChildren: [],
  };
}

// ---------------------------------------------------------------------------
// Match result
// ---------------------------------------------------------------------------

export interface TreeMatch {
  route: Route;
  params: Record<string, string>;
}

// ---------------------------------------------------------------------------
// RadixTree
// ---------------------------------------------------------------------------

export class RadixTree {
  private _root: RadixNode = createNode('/');
  /** Track all inserted routes for listing */
  private _routes: Route[] = [];

  // -------------------------------------------------------------------------
  // Insert
  // -------------------------------------------------------------------------

  /**
   * Insert a route into the tree.
   */
  insert(route: Route): void {
    const segments = splitPath(route.path);
    this._insertSegments(this._root, segments, 0, route);
    this._routes.push(route);
  }

  private _insertSegments(
    node: RadixNode,
    segments: string[],
    depth: number,
    route: Route,
  ): void {
    // Base case: consumed all segments — register route here
    if (depth === segments.length) {
      node.routes.set(route.method.toUpperCase(), route);
      return;
    }

    const seg = segments[depth]!;

    // Wildcard
    if (seg === '*' || seg === '**') {
      if (!node.wildcardChild) {
        node.wildcardChild = createNode(seg, 'wildcard');
      }
      node.wildcardChild.routes.set(route.method.toUpperCase(), route);
      return;
    }

    // Parameter
    if (seg.startsWith(':')) {
      const { paramName, constraint, optional } = parseParamSegment(seg);

      if (optional) {
        // Find or create optional param child matching this name+constraint
        let child = node.optionalParamChildren.find(
          (c) => c.paramName === paramName && constraintKey(c.constraint) === constraintKey(constraint),
        );
        if (!child) {
          child = createNode(seg, 'optional-param');
          child.paramName = paramName;
          child.constraint = constraint;
          node.optionalParamChildren.push(child);
        }
        this._insertSegments(child, segments, depth + 1, route);
      } else {
        // Find or create param child matching this name+constraint
        let child = node.paramChildren.find(
          (c) => c.paramName === paramName && constraintKey(c.constraint) === constraintKey(constraint),
        );
        if (!child) {
          child = createNode(seg, 'param');
          child.paramName = paramName;
          child.constraint = constraint;
          // Insert constrained nodes before unconstrained
          if (constraint) {
            node.paramChildren.unshift(child);
          } else {
            node.paramChildren.push(child);
          }
        }
        this._insertSegments(child, segments, depth + 1, route);
      }
      return;
    }

    // Static
    let child = node.staticChildren.get(seg);
    if (!child) {
      child = createNode(seg, 'static');
      node.staticChildren.set(seg, child);
    }
    this._insertSegments(child, segments, depth + 1, route);
  }

  // -------------------------------------------------------------------------
  // Find
  // -------------------------------------------------------------------------

  /**
   * Find a matching route for the given method and path.
   * Returns the first match with extracted parameters, or null if no match.
   */
  find(method: string, path: string): TreeMatch | null {
    const segments = splitPath(path);
    const params: Record<string, string> = {};
    const result = this._findSegments(this._root, segments, 0, params, method.toUpperCase());
    if (!result) return null;
    return { route: result, params };
  }

  private _findSegments(
    node: RadixNode,
    segments: string[],
    depth: number,
    params: Record<string, string>,
    method: string,
  ): Route | null {
    // Base case: consumed all segments
    if (depth === segments.length) {
      // Try exact method match on this node
      const route = node.routes.get(method);
      if (route) return route;

      // HEAD falls back to GET
      if (method === 'HEAD') {
        const getRoute = node.routes.get('GET');
        if (getRoute) return getRoute;
      }

      // Optional param children can match with nothing remaining — try them
      for (const optChild of node.optionalParamChildren) {
        const r = optChild.routes.get(method);
        if (r) return r;
        if (method === 'HEAD') {
          const gr = optChild.routes.get('GET');
          if (gr) return gr;
        }
      }

      return null;
    }

    const seg = segments[depth]!;

    // 1. Try static children first (highest priority)
    const staticChild = node.staticChildren.get(seg);
    if (staticChild) {
      const result = this._findSegments(staticChild, segments, depth + 1, params, method);
      if (result) return result;
    }

    // 1b. Case-insensitive static fallback
    if (!staticChild) {
      const lower = seg.toLowerCase();
      for (const [key, child] of node.staticChildren) {
        if (key.toLowerCase() === lower) {
          const result = this._findSegments(child, segments, depth + 1, params, method);
          if (result) return result;
          break;
        }
      }
    }

    // 2. Try param children in order (constrained first, unconstrained last)
    for (const paramChild of node.paramChildren) {
      // Check constraint if present
      if (paramChild.constraint && !paramChild.constraint.test(seg)) {
        continue;
      }
      const savedValue = params[paramChild.paramName!];
      params[paramChild.paramName!] = seg;
      const result = this._findSegments(paramChild, segments, depth + 1, params, method);
      if (result) return result;
      // Backtrack
      if (savedValue === undefined) {
        delete params[paramChild.paramName!];
      } else {
        params[paramChild.paramName!] = savedValue;
      }
    }

    // 3. Try optional param children
    for (const optChild of node.optionalParamChildren) {
      if (optChild.constraint && !optChild.constraint.test(seg)) {
        continue;
      }
      const savedValue = params[optChild.paramName!];
      params[optChild.paramName!] = seg;
      const result = this._findSegments(optChild, segments, depth + 1, params, method);
      if (result) return result;
      if (savedValue === undefined) {
        delete params[optChild.paramName!];
      } else {
        params[optChild.paramName!] = savedValue;
      }
    }

    // 4. Try wildcard child (lowest priority)
    if (node.wildcardChild) {
      const remaining = segments.slice(depth).join('/');
      const savedWild = params['*'];
      params['*'] = remaining;
      const wildcardRoute = node.wildcardChild.routes.get(method);
      if (wildcardRoute) return wildcardRoute;
      if (method === 'HEAD') {
        const getRoute = node.wildcardChild.routes.get('GET');
        if (getRoute) return getRoute;
      }
      if (savedWild === undefined) {
        delete params['*'];
      } else {
        params['*'] = savedWild;
      }
    }

    return null;
  }

  // -------------------------------------------------------------------------
  // Remove
  // -------------------------------------------------------------------------

  /**
   * Remove a route from the tree by method and path.
   * Returns true if a route was removed.
   */
  remove(method: string, path: string): boolean {
    const segments = splitPath(path);
    const removed = this._removeSegments(this._root, segments, 0, method.toUpperCase());
    if (removed) {
      this._routes = this._routes.filter(
        (r) => !(r.method.toUpperCase() === method.toUpperCase() && r.path === path),
      );
    }
    return removed;
  }

  private _removeSegments(
    node: RadixNode,
    segments: string[],
    depth: number,
    method: string,
  ): boolean {
    if (depth === segments.length) {
      if (node.routes.has(method)) {
        node.routes.delete(method);
        return true;
      }
      return false;
    }

    const seg = segments[depth]!;

    if (seg === '*' || seg === '**') {
      if (node.wildcardChild) {
        return node.wildcardChild.routes.delete(method);
      }
      return false;
    }

    if (seg.startsWith(':')) {
      const { paramName, constraint, optional } = parseParamSegment(seg);
      const children = optional ? node.optionalParamChildren : node.paramChildren;
      const child = children.find(
        (c) => c.paramName === paramName && constraintKey(c.constraint) === constraintKey(constraint),
      );
      if (child) {
        return this._removeSegments(child, segments, depth + 1, method);
      }
      return false;
    }

    const staticChild = node.staticChildren.get(seg);
    if (staticChild) {
      return this._removeSegments(staticChild, segments, depth + 1, method);
    }

    return false;
  }

  // -------------------------------------------------------------------------
  // Utilities
  // -------------------------------------------------------------------------

  /** Return all registered routes */
  allRoutes(): Route[] {
    return [...this._routes];
  }

  /** Check if a route exists for the given method + path */
  has(method: string, path: string): boolean {
    return this.find(method, path) !== null;
  }

  /** Return all allowed methods for a given path */
  allowedMethods(path: string): string[] {
    const all: string[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
    return all.filter((m) => this.find(m, path) !== null);
  }

  /** Pretty-print the tree for debugging */
  debug(): string {
    const lines: string[] = [];
    debugNode(this._root, '', lines);
    return lines.join('\n');
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Split a URL path into segments, removing empty strings and leading slash.
 */
function splitPath(path: string): string[] {
  // Remove query string and fragment
  const withoutQuery = path.split('?')[0]!.split('#')[0]!;
  const normalized = withoutQuery.startsWith('/') ? withoutQuery.slice(1) : withoutQuery;
  // Remove trailing slash (treat /foo/ same as /foo)
  const trimmed =
    normalized.endsWith('/') && normalized.length > 1
      ? normalized.slice(0, -1)
      : normalized;
  if (!trimmed) return [];
  return trimmed.split('/').filter(Boolean);
}

/**
 * Parse a parameter segment string like `:id`, `:id?`, `:id(\\d+)`, `:id(\\d+)?`
 */
function parseParamSegment(seg: string): {
  paramName: string;
  constraint?: RegExp;
  optional: boolean;
} {
  // Pattern: :name(regex)? or :name?
  const constrainedOptional = seg.match(/^:([^(?]+)\(([^)]+)\)\?$/);
  const constrained = seg.match(/^:([^(?]+)\(([^)]+)\)$/);
  const optional = seg.match(/^:([^?]+)\?$/);
  const simple = seg.match(/^:([^(]+)$/);

  if (constrainedOptional) {
    return {
      paramName: constrainedOptional[1]!,
      constraint: new RegExp(`^${constrainedOptional[2]!}$`),
      optional: true,
    };
  }
  if (constrained) {
    return {
      paramName: constrained[1]!,
      constraint: new RegExp(`^${constrained[2]!}$`),
      optional: false,
    };
  }
  if (optional) {
    return { paramName: optional[1]!, optional: true };
  }
  if (simple) {
    return { paramName: simple[1]!, optional: false };
  }
  // Fallback
  return { paramName: seg.slice(1), optional: false };
}

function constraintKey(constraint: RegExp | undefined): string {
  return constraint ? constraint.source : '';
}

/** Recursively build a debug string for a node */
function debugNode(node: RadixNode, indent: string, lines: string[]): void {
  const routeInfo =
    node.routes.size > 0 ? ` [${Array.from(node.routes.keys()).join(', ')}]` : '';
  lines.push(`${indent}${node.kind}(${node.label})${routeInfo}`);

  for (const child of node.staticChildren.values()) {
    debugNode(child, indent + '  ', lines);
  }
  for (const child of node.paramChildren) {
    debugNode(child, indent + '  ', lines);
  }
  for (const child of node.optionalParamChildren) {
    debugNode(child, indent + '  ', lines);
  }
  if (node.wildcardChild) debugNode(node.wildcardChild, indent + '  ', lines);
}
