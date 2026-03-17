/**
 * Tests for RadixTree route matching
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { RadixTree } from '../tree.js';
import { Route } from '../route.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeRoute(method: string, path: string): Route {
  return new Route(
    method as never,
    path,
    async () => ({ path }),
  );
}

// ---------------------------------------------------------------------------
// Suite
// ---------------------------------------------------------------------------

describe('RadixTree', () => {
  let tree: RadixTree;

  beforeEach(() => {
    tree = new RadixTree();
  });

  // -------------------------------------------------------------------------
  // Static routes
  // -------------------------------------------------------------------------

  describe('static routes', () => {
    it('matches root path', () => {
      tree.insert(makeRoute('GET', '/'));
      const match = tree.find('GET', '/');
      expect(match).not.toBeNull();
      expect(match!.params).toEqual({});
    });

    it('matches single-segment static path', () => {
      tree.insert(makeRoute('GET', '/users'));
      const match = tree.find('GET', '/users');
      expect(match).not.toBeNull();
    });

    it('matches multi-segment static path', () => {
      tree.insert(makeRoute('GET', '/api/v1/users'));
      const match = tree.find('GET', '/api/v1/users');
      expect(match).not.toBeNull();
    });

    it('returns null for unregistered static path', () => {
      tree.insert(makeRoute('GET', '/users'));
      expect(tree.find('GET', '/posts')).toBeNull();
    });

    it('distinguishes between similar paths', () => {
      tree.insert(makeRoute('GET', '/users'));
      tree.insert(makeRoute('GET', '/user'));
      expect(tree.find('GET', '/users')).not.toBeNull();
      expect(tree.find('GET', '/user')).not.toBeNull();
      expect(tree.find('GET', '/usersX')).toBeNull();
    });

    it('handles trailing slash leniently', () => {
      tree.insert(makeRoute('GET', '/users'));
      const match = tree.find('GET', '/users/');
      expect(match).not.toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // Parameter routes
  // -------------------------------------------------------------------------

  describe('parameter routes', () => {
    it('matches single param', () => {
      tree.insert(makeRoute('GET', '/users/:id'));
      const match = tree.find('GET', '/users/42');
      expect(match).not.toBeNull();
      expect(match!.params).toEqual({ id: '42' });
    });

    it('matches multiple params', () => {
      tree.insert(makeRoute('GET', '/orgs/:orgId/users/:userId'));
      const match = tree.find('GET', '/orgs/acme/users/123');
      expect(match).not.toBeNull();
      expect(match!.params).toEqual({ orgId: 'acme', userId: '123' });
    });

    it('does not match across slashes', () => {
      tree.insert(makeRoute('GET', '/users/:id'));
      expect(tree.find('GET', '/users/42/extra')).toBeNull();
    });

    it('static beats param when both match', () => {
      const staticRoute = makeRoute('GET', '/users/me');
      const paramRoute = makeRoute('GET', '/users/:id');
      tree.insert(staticRoute);
      tree.insert(paramRoute);

      const match = tree.find('GET', '/users/me');
      expect(match!.route.path).toBe('/users/me');

      const paramMatch = tree.find('GET', '/users/42');
      expect(paramMatch!.route.path).toBe('/users/:id');
      expect(paramMatch!.params).toEqual({ id: '42' });
    });
  });

  // -------------------------------------------------------------------------
  // Optional parameters
  // -------------------------------------------------------------------------

  describe('optional parameters', () => {
    it('matches with optional param present', () => {
      tree.insert(makeRoute('GET', '/users/:id?'));
      const match = tree.find('GET', '/users/42');
      expect(match).not.toBeNull();
      expect(match!.params).toEqual({ id: '42' });
    });

    it('matches with optional param absent', () => {
      tree.insert(makeRoute('GET', '/users/:id?'));
      const match = tree.find('GET', '/users');
      expect(match).not.toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // Constrained parameters
  // -------------------------------------------------------------------------

  describe('constrained parameters', () => {
    it('matches constrained param that satisfies constraint', () => {
      tree.insert(makeRoute('GET', '/users/:id(\\d+)'));
      const match = tree.find('GET', '/users/42');
      expect(match).not.toBeNull();
      expect(match!.params).toEqual({ id: '42' });
    });

    it('does not match constrained param that violates constraint', () => {
      tree.insert(makeRoute('GET', '/users/:id(\\d+)'));
      // Non-numeric id should not match
      expect(tree.find('GET', '/users/abc')).toBeNull();
    });

    it('constrained param beats unconstrained when both registered', () => {
      tree.insert(makeRoute('GET', '/items/:id(\\d+)'));
      tree.insert(makeRoute('GET', '/items/:slug'));
      const numMatch = tree.find('GET', '/items/42');
      expect(numMatch!.params).toEqual({ id: '42' });
      const slugMatch = tree.find('GET', '/items/my-item');
      expect(slugMatch!.params).toEqual({ slug: 'my-item' });
    });
  });

  // -------------------------------------------------------------------------
  // Wildcard routes
  // -------------------------------------------------------------------------

  describe('wildcard routes', () => {
    it('matches wildcard path', () => {
      tree.insert(makeRoute('GET', '/files/*'));
      const match = tree.find('GET', '/files/images/logo.png');
      expect(match).not.toBeNull();
      expect(match!.params['*']).toBe('images/logo.png');
    });

    it('wildcard has lowest priority', () => {
      tree.insert(makeRoute('GET', '/files/*'));
      tree.insert(makeRoute('GET', '/files/readme.txt'));
      const exact = tree.find('GET', '/files/readme.txt');
      expect(exact!.route.path).toBe('/files/readme.txt');
    });
  });

  // -------------------------------------------------------------------------
  // HTTP methods
  // -------------------------------------------------------------------------

  describe('HTTP methods', () => {
    it('distinguishes between methods on same path', () => {
      tree.insert(makeRoute('GET', '/users'));
      tree.insert(makeRoute('POST', '/users'));
      expect(tree.find('GET', '/users')).not.toBeNull();
      expect(tree.find('POST', '/users')).not.toBeNull();
      expect(tree.find('DELETE', '/users')).toBeNull();
    });

    it('HEAD falls back to GET route', () => {
      tree.insert(makeRoute('GET', '/users'));
      const match = tree.find('HEAD', '/users');
      expect(match).not.toBeNull();
    });

    it('is case-insensitive for methods', () => {
      tree.insert(makeRoute('GET', '/users'));
      expect(tree.find('get', '/users')).not.toBeNull();
      expect(tree.find('Get', '/users')).not.toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // Removal
  // -------------------------------------------------------------------------

  describe('remove()', () => {
    it('removes a registered route', () => {
      tree.insert(makeRoute('GET', '/users'));
      expect(tree.remove('GET', '/users')).toBe(true);
      expect(tree.find('GET', '/users')).toBeNull();
    });

    it('returns false when route does not exist', () => {
      expect(tree.remove('GET', '/nonexistent')).toBe(false);
    });

    it('does not remove other methods on same path', () => {
      tree.insert(makeRoute('GET', '/users'));
      tree.insert(makeRoute('POST', '/users'));
      tree.remove('GET', '/users');
      expect(tree.find('GET', '/users')).toBeNull();
      expect(tree.find('POST', '/users')).not.toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // Allowed methods
  // -------------------------------------------------------------------------

  describe('allowedMethods()', () => {
    it('returns all registered methods for a path', () => {
      tree.insert(makeRoute('GET', '/users'));
      tree.insert(makeRoute('POST', '/users'));
      tree.insert(makeRoute('DELETE', '/users'));
      const allowed = tree.allowedMethods('/users');
      expect(allowed).toContain('GET');
      expect(allowed).toContain('POST');
      expect(allowed).toContain('DELETE');
    });

    it('returns empty array for unregistered path', () => {
      expect(tree.allowedMethods('/nonexistent')).toEqual([]);
    });
  });

  // -------------------------------------------------------------------------
  // allRoutes()
  // -------------------------------------------------------------------------

  describe('allRoutes()', () => {
    it('returns all inserted routes', () => {
      tree.insert(makeRoute('GET', '/users'));
      tree.insert(makeRoute('POST', '/users'));
      tree.insert(makeRoute('GET', '/posts'));
      expect(tree.allRoutes()).toHaveLength(3);
    });

    it('returns empty array when no routes', () => {
      expect(tree.allRoutes()).toHaveLength(0);
    });
  });

  // -------------------------------------------------------------------------
  // has()
  // -------------------------------------------------------------------------

  describe('has()', () => {
    it('returns true for registered route', () => {
      tree.insert(makeRoute('GET', '/users'));
      expect(tree.has('GET', '/users')).toBe(true);
    });

    it('returns false for unregistered route', () => {
      expect(tree.has('GET', '/users')).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // Query string handling
  // -------------------------------------------------------------------------

  describe('query string stripping', () => {
    it('ignores query string when matching', () => {
      tree.insert(makeRoute('GET', '/search'));
      const match = tree.find('GET', '/search?q=hello&page=1');
      expect(match).not.toBeNull();
    });

    it('ignores fragment when matching', () => {
      tree.insert(makeRoute('GET', '/users'));
      const match = tree.find('GET', '/users#section');
      expect(match).not.toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // Nested params
  // -------------------------------------------------------------------------

  describe('deeply nested param routes', () => {
    it('matches three levels of params', () => {
      tree.insert(makeRoute('GET', '/a/:b/c/:d/e/:f'));
      const match = tree.find('GET', '/a/1/c/2/e/3');
      expect(match).not.toBeNull();
      expect(match!.params).toEqual({ b: '1', d: '2', f: '3' });
    });
  });

  // -------------------------------------------------------------------------
  // Debug
  // -------------------------------------------------------------------------

  describe('debug()', () => {
    it('returns a non-empty string', () => {
      tree.insert(makeRoute('GET', '/users/:id'));
      const debug = tree.debug();
      expect(typeof debug).toBe('string');
      expect(debug.length).toBeGreaterThan(0);
    });
  });
});
