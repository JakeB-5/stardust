/**
 * Tests for parameter type definitions and parsing utilities
 */

import { describe, it, expect } from 'vitest';
import {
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
} from '../param-types.js';
import type { QueryParamDef, HeaderParamDef, CookieParamDef } from '../param-types.js';

// ---------------------------------------------------------------------------
// coercePathParam
// ---------------------------------------------------------------------------

describe('coercePathParam', () => {
  it('returns string as-is for type "string"', () => {
    expect(coercePathParam('hello', 'string')).toBe('hello');
  });

  it('parses integer for type "number"', () => {
    expect(coercePathParam('42', 'number')).toBe(42);
  });

  it('parses float for type "number"', () => {
    expect(coercePathParam('3.14', 'number')).toBe(3.14);
  });

  it('returns undefined for invalid number', () => {
    expect(coercePathParam('abc', 'number')).toBeUndefined();
  });

  it('parses integer for type "integer"', () => {
    expect(coercePathParam('7', 'integer')).toBe(7);
  });

  it('returns undefined for float when type is "integer"', () => {
    expect(coercePathParam('3.14', 'integer')).toBeUndefined();
  });

  it('validates UUID format', () => {
    const uuid = '550e8400-e29b-41d4-a716-446655440000';
    expect(coercePathParam(uuid, 'uuid')).toBe(uuid);
    expect(coercePathParam('not-a-uuid', 'uuid')).toBeUndefined();
  });

  it('parses true/false for type "boolean"', () => {
    expect(coercePathParam('true', 'boolean')).toBe(true);
    expect(coercePathParam('false', 'boolean')).toBe(false);
    expect(coercePathParam('1', 'boolean')).toBe(true);
    expect(coercePathParam('0', 'boolean')).toBe(false);
  });

  it('returns undefined for invalid boolean', () => {
    expect(coercePathParam('yes', 'boolean')).toBeUndefined();
  });

  it('returns string as-is for type "slug"', () => {
    expect(coercePathParam('my-slug', 'slug')).toBe('my-slug');
  });
});

// ---------------------------------------------------------------------------
// PATH_PARAM_PATTERNS
// ---------------------------------------------------------------------------

describe('PATH_PARAM_PATTERNS', () => {
  it('string pattern matches any non-slash string', () => {
    expect(PATH_PARAM_PATTERNS.string.test('hello')).toBe(true);
    expect(PATH_PARAM_PATTERNS.string.test('hello/world')).toBe(false);
  });

  it('integer pattern matches integers only', () => {
    expect(PATH_PARAM_PATTERNS.integer.test('42')).toBe(true);
    expect(PATH_PARAM_PATTERNS.integer.test('-10')).toBe(true);
    expect(PATH_PARAM_PATTERNS.integer.test('3.14')).toBe(false);
    expect(PATH_PARAM_PATTERNS.integer.test('abc')).toBe(false);
  });

  it('uuid pattern matches valid UUIDs', () => {
    expect(PATH_PARAM_PATTERNS.uuid.test('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
    expect(PATH_PARAM_PATTERNS.uuid.test('not-a-uuid')).toBe(false);
  });

  it('slug pattern matches kebab-case', () => {
    expect(PATH_PARAM_PATTERNS.slug.test('my-slug')).toBe(true);
    expect(PATH_PARAM_PATTERNS.slug.test('My-Slug')).toBe(false);
    expect(PATH_PARAM_PATTERNS.slug.test('slug_with_underscores')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// parseQueryString
// ---------------------------------------------------------------------------

describe('parseQueryString', () => {
  it('parses a simple key=value', () => {
    expect(parseQueryString('?foo=bar')).toEqual({ foo: 'bar' });
  });

  it('parses multiple params', () => {
    expect(parseQueryString('a=1&b=2&c=3')).toEqual({ a: '1', b: '2', c: '3' });
  });

  it('handles repeated keys as arrays', () => {
    const result = parseQueryString('tag=a&tag=b&tag=c');
    expect(result.tag).toEqual(['a', 'b', 'c']);
  });

  it('handles empty value', () => {
    expect(parseQueryString('foo=')).toEqual({ foo: '' });
  });

  it('handles key without value', () => {
    expect(parseQueryString('flag')).toEqual({ flag: '' });
  });

  it('decodes URL-encoded characters', () => {
    const result = parseQueryString('name=John%20Doe&city=New%20York');
    expect(result).toEqual({ name: 'John Doe', city: 'New York' });
  });

  it('returns empty object for empty string', () => {
    expect(parseQueryString('')).toEqual({});
  });

  it('strips leading ? before parsing', () => {
    expect(parseQueryString('?x=1')).toEqual({ x: '1' });
    expect(parseQueryString('x=1')).toEqual({ x: '1' });
  });
});

// ---------------------------------------------------------------------------
// coerceQueryParam
// ---------------------------------------------------------------------------

describe('coerceQueryParam', () => {
  const strDef: QueryParamDef = { name: 'q', type: 'string' };
  const numDef: QueryParamDef = { name: 'page', type: 'number' };
  const intDef: QueryParamDef = { name: 'page', type: 'integer' };
  const boolDef: QueryParamDef = { name: 'active', type: 'boolean' };
  const arrDef: QueryParamDef = { name: 'tags', type: 'array' };
  const csvDef: QueryParamDef = { name: 'ids', type: 'csv' };

  it('returns string value for string type', () => {
    expect(coerceQueryParam('hello', strDef)).toBe('hello');
  });

  it('returns first value from array for string type', () => {
    expect(coerceQueryParam(['a', 'b'], strDef)).toBe('a');
  });

  it('returns default when value is undefined', () => {
    const def: QueryParamDef = { name: 'x', default: 'defaultVal' };
    expect(coerceQueryParam(undefined, def)).toBe('defaultVal');
  });

  it('coerces to number', () => {
    expect(coerceQueryParam('42', numDef)).toBe(42);
  });

  it('returns undefined for invalid number', () => {
    expect(coerceQueryParam('notanumber', numDef)).toBeUndefined();
  });

  it('coerces to integer', () => {
    expect(coerceQueryParam('10', intDef)).toBe(10);
  });

  it('coerces true/false strings to booleans', () => {
    expect(coerceQueryParam('true', boolDef)).toBe(true);
    expect(coerceQueryParam('false', boolDef)).toBe(false);
    expect(coerceQueryParam('1', boolDef)).toBe(true);
    expect(coerceQueryParam('0', boolDef)).toBe(false);
  });

  it('coerces single string to array', () => {
    expect(coerceQueryParam('a', arrDef)).toEqual(['a']);
  });

  it('returns array as-is for array type', () => {
    expect(coerceQueryParam(['a', 'b'], arrDef)).toEqual(['a', 'b']);
  });

  it('splits CSV string', () => {
    expect(coerceQueryParam('1,2,3', csvDef)).toEqual(['1', '2', '3']);
  });
});

// ---------------------------------------------------------------------------
// extractHeader
// ---------------------------------------------------------------------------

describe('extractHeader', () => {
  const headers = {
    'Content-Type': 'application/json',
    Authorization: 'Bearer token123',
    'X-Request-Id': 'req-abc',
  };

  it('extracts header by exact case', () => {
    expect(extractHeader(headers, 'Authorization')).toBe('Bearer token123');
  });

  it('is case-insensitive', () => {
    expect(extractHeader(headers, 'content-type')).toBe('application/json');
    expect(extractHeader(headers, 'AUTHORIZATION')).toBe('Bearer token123');
  });

  it('returns undefined for missing header', () => {
    expect(extractHeader(headers, 'X-Missing')).toBeUndefined();
  });

  it('returns first value for array headers', () => {
    const h = { accept: ['text/html', 'application/json'] };
    expect(extractHeader(h, 'Accept')).toBe('text/html');
  });
});

// ---------------------------------------------------------------------------
// extractHeaders
// ---------------------------------------------------------------------------

describe('extractHeaders', () => {
  it('extracts multiple headers', () => {
    const headers = { 'x-user-id': '42', 'x-tenant': 'acme' };
    const defs: HeaderParamDef[] = [
      { name: 'x-user-id' },
      { name: 'x-tenant' },
    ];
    expect(extractHeaders(headers, defs)).toEqual({ 'x-user-id': '42', 'x-tenant': 'acme' });
  });

  it('uses default for missing header', () => {
    const defs: HeaderParamDef[] = [{ name: 'x-lang', default: 'en' }];
    expect(extractHeaders({}, defs)).toEqual({ 'x-lang': 'en' });
  });
});

// ---------------------------------------------------------------------------
// parseCookieHeader
// ---------------------------------------------------------------------------

describe('parseCookieHeader', () => {
  it('parses simple cookie string', () => {
    expect(parseCookieHeader('session=abc123; theme=dark')).toEqual({
      session: 'abc123',
      theme: 'dark',
    });
  });

  it('returns empty object for undefined', () => {
    expect(parseCookieHeader(undefined)).toEqual({});
  });

  it('handles URL-encoded values', () => {
    const result = parseCookieHeader('name=John%20Doe');
    expect(result.name).toBe('John Doe');
  });
});

// ---------------------------------------------------------------------------
// extractCookies
// ---------------------------------------------------------------------------

describe('extractCookies', () => {
  it('extracts declared cookies', () => {
    const defs: CookieParamDef[] = [{ name: 'session' }, { name: 'theme' }];
    const result = extractCookies('session=tok123; theme=light', defs);
    expect(result).toEqual({ session: 'tok123', theme: 'light' });
  });

  it('uses default for missing cookie', () => {
    const defs: CookieParamDef[] = [{ name: 'lang', default: 'en' }];
    expect(extractCookies('session=x', defs)).toEqual({ lang: 'en' });
  });
});

// ---------------------------------------------------------------------------
// parsePathPattern
// ---------------------------------------------------------------------------

describe('parsePathPattern', () => {
  it('parses static path', () => {
    const segs = parsePathPattern('/users/profile');
    expect(segs).toHaveLength(2);
    expect(segs[0]).toMatchObject({ value: 'users', isParam: false });
    expect(segs[1]).toMatchObject({ value: 'profile', isParam: false });
  });

  it('parses param segment', () => {
    const segs = parsePathPattern('/users/:id');
    expect(segs[1]).toMatchObject({ value: 'id', isParam: true, optional: false });
  });

  it('parses optional param', () => {
    const segs = parsePathPattern('/users/:id?');
    expect(segs[1]).toMatchObject({ value: 'id', isParam: true, optional: true });
  });

  it('parses constrained param', () => {
    const segs = parsePathPattern('/users/:id(\\d+)');
    expect(segs[1]?.isParam).toBe(true);
    expect(segs[1]?.constraint).toBeDefined();
    expect(segs[1]?.constraint?.test('42')).toBe(true);
    expect(segs[1]?.constraint?.test('abc')).toBe(false);
  });

  it('parses wildcard segment', () => {
    const segs = parsePathPattern('/files/*');
    expect(segs[1]).toMatchObject({ isWildcard: true });
  });

  it('returns empty array for root path', () => {
    expect(parsePathPattern('/')).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// extractPathParams
// ---------------------------------------------------------------------------

describe('extractPathParams', () => {
  it('extracts params from matching path', () => {
    const segs = parsePathPattern('/users/:id');
    const params = extractPathParams('/users/42', segs);
    expect(params).toEqual({ id: '42' });
  });

  it('returns null for non-matching path', () => {
    const segs = parsePathPattern('/users/:id');
    expect(extractPathParams('/posts/42', segs)).toBeNull();
  });

  it('extracts multiple params', () => {
    const segs = parsePathPattern('/orgs/:org/repos/:repo');
    const params = extractPathParams('/orgs/acme/repos/myapp', segs);
    expect(params).toEqual({ org: 'acme', repo: 'myapp' });
  });
});
