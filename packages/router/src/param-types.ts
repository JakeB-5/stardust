/**
 * @stardust/router - Parameter type definitions and parsing utilities
 *
 * Handles extraction and coercion of path params, query params,
 * header params, and cookie params.
 */

// ---------------------------------------------------------------------------
// Path Parameter Types
// ---------------------------------------------------------------------------

/** Supported path parameter value types */
export type PathParamType = 'string' | 'number' | 'integer' | 'uuid' | 'boolean' | 'slug';

/** Definition for a single path parameter */
export interface PathParamDef {
  /** Parameter name */
  name: string;
  /** Expected type */
  type: PathParamType;
  /** Whether the parameter is optional (trailing `?`) */
  optional?: boolean;
  /** Regex constraint applied during matching */
  constraint?: RegExp;
  /** Human-readable description for OpenAPI */
  description?: string;
}

// Well-known type constraints
export const PATH_PARAM_PATTERNS: Record<PathParamType, RegExp> = {
  string: /^[^/]+$/,
  number: /^-?\d+(\.\d+)?$/,
  integer: /^-?\d+$/,
  uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  boolean: /^(true|false|1|0)$/i,
  slug: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
};

/**
 * Coerce a raw path param string to the declared type.
 * Returns undefined if coercion fails.
 */
export function coercePathParam(
  value: string,
  type: PathParamType,
): string | number | boolean | undefined {
  switch (type) {
    case 'string':
    case 'slug':
      return value;
    case 'number':
      {
        const n = Number(value);
        if (isNaN(n)) return undefined;
        return n;
      }
    case 'integer':
      {
        const n = parseInt(value, 10);
        if (isNaN(n) || String(n) !== value) return undefined;
        return n;
      }
    case 'uuid':
      if (!PATH_PARAM_PATTERNS.uuid.test(value)) return undefined;
      return value;
    case 'boolean':
      if (value === 'true' || value === '1') return true;
      if (value === 'false' || value === '0') return false;
      return undefined;
    default:
      return value;
  }
}

// ---------------------------------------------------------------------------
// Query Parameter Types
// ---------------------------------------------------------------------------

/** Supported query parameter value types */
export type QueryParamType =
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'array'
  | 'csv'
  | 'json';

/** Definition for a single query parameter */
export interface QueryParamDef {
  /** Parameter name */
  name: string;
  /** Expected type (default: string) */
  type?: QueryParamType;
  /** Whether the parameter is required */
  required?: boolean;
  /** Default value when absent */
  default?: unknown;
  /** Human-readable description for OpenAPI */
  description?: string;
  /** Allowed values */
  enum?: string[];
}

/**
 * Parse a raw query string into a structured map.
 * Handles repeated keys (produces string[]) and comma-separated values.
 */
export function parseQueryString(search: string): Record<string, string | string[]> {
  const result: Record<string, string | string[]> = {};
  if (!search) return result;

  // Strip leading '?'
  const raw = search.startsWith('?') ? search.slice(1) : search;
  if (!raw) return result;

  for (const part of raw.split('&')) {
    if (!part) continue;
    const eqIdx = part.indexOf('=');
    const key = eqIdx === -1 ? decodeURIComponent(part) : decodeURIComponent(part.slice(0, eqIdx));
    const val = eqIdx === -1 ? '' : decodeURIComponent(part.slice(eqIdx + 1));

    const existing = result[key];
    if (existing === undefined) {
      result[key] = val;
    } else if (Array.isArray(existing)) {
      existing.push(val);
    } else {
      result[key] = [existing, val];
    }
  }
  return result;
}

/**
 * Coerce a query parameter value to the declared type.
 */
export function coerceQueryParam(
  value: string | string[] | undefined,
  def: QueryParamDef,
): unknown {
  if (value === undefined) {
    return def.default;
  }

  const type = def.type ?? 'string';

  switch (type) {
    case 'string':
      return Array.isArray(value) ? value[0] : value;

    case 'number': {
      const raw = Array.isArray(value) ? value[0] : value;
      if (raw === undefined) return def.default;
      const n = Number(raw);
      return isNaN(n) ? undefined : n;
    }

    case 'integer': {
      const raw = Array.isArray(value) ? value[0] : value;
      if (raw === undefined) return def.default;
      const n = parseInt(raw as string, 10);
      return isNaN(n) ? undefined : n;
    }

    case 'boolean': {
      const raw = Array.isArray(value) ? value[0] : value;
      if (raw === 'true' || raw === '1') return true;
      if (raw === 'false' || raw === '0') return false;
      return undefined;
    }

    case 'array':
      return Array.isArray(value) ? value : [value];

    case 'csv': {
      const raw = Array.isArray(value) ? value.join(',') : value;
      return raw.split(',').map((v) => v.trim()).filter(Boolean);
    }

    case 'json': {
      const raw = Array.isArray(value) ? value[0] : value;
      if (!raw) return def.default;
      try {
        return JSON.parse(raw as string);
      } catch {
        return undefined;
      }
    }

    default:
      return Array.isArray(value) ? value[0] : value;
  }
}

// ---------------------------------------------------------------------------
// Header Parameter Extraction
// ---------------------------------------------------------------------------

/** Definition for a single header parameter */
export interface HeaderParamDef {
  /** Header name (case-insensitive) */
  name: string;
  /** Whether the header is required */
  required?: boolean;
  /** Default value when absent */
  default?: string;
  /** Human-readable description for OpenAPI */
  description?: string;
}

/**
 * Extract a header from a headers map (case-insensitive).
 */
export function extractHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) {
      return Array.isArray(v) ? v[0] : v;
    }
  }
  return undefined;
}

/**
 * Extract multiple declared headers from a headers map.
 */
export function extractHeaders(
  headers: Record<string, string | string[] | undefined>,
  defs: HeaderParamDef[],
): Record<string, string | undefined> {
  const result: Record<string, string | undefined> = {};
  for (const def of defs) {
    const value = extractHeader(headers, def.name);
    result[def.name] = value ?? def.default;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Cookie Parameter Extraction
// ---------------------------------------------------------------------------

/** Definition for a single cookie parameter */
export interface CookieParamDef {
  /** Cookie name */
  name: string;
  /** Whether the cookie is required */
  required?: boolean;
  /** Default value when absent */
  default?: string;
  /** Human-readable description for OpenAPI */
  description?: string;
}

/**
 * Parse the `Cookie` header value into a key-value map.
 */
export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;

  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim();
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    result[key] = decodeURIComponent(val);
  }
  return result;
}

/**
 * Extract multiple declared cookies from a Cookie header.
 */
export function extractCookies(
  cookieHeader: string | undefined,
  defs: CookieParamDef[],
): Record<string, string | undefined> {
  const cookies = parseCookieHeader(cookieHeader);
  const result: Record<string, string | undefined> = {};
  for (const def of defs) {
    result[def.name] = cookies[def.name] ?? def.default;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Path Pattern Parsing
// ---------------------------------------------------------------------------

export interface PathSegment {
  /** Literal text or parameter name */
  value: string;
  /** Whether this segment is a path parameter */
  isParam: boolean;
  /** Whether this parameter is optional */
  optional: boolean;
  /** Whether this is a wildcard segment */
  isWildcard: boolean;
  /** Regex constraint for the parameter (if any) */
  constraint?: RegExp;
}

/**
 * Parse a route path pattern into segments.
 * Supports:
 *   - Static:    /users/profile
 *   - Param:     /users/:id
 *   - Optional:  /users/:id?
 *   - Constrained: /users/:id(\\d+)
 *   - Wildcard:  /files/*
 */
export function parsePathPattern(pattern: string): PathSegment[] {
  const segments: PathSegment[] = [];
  // Normalize: remove leading slash, split on /
  const normalized = pattern.startsWith('/') ? pattern.slice(1) : pattern;
  if (!normalized) return segments;

  for (const part of normalized.split('/')) {
    if (part === '*' || part === '**') {
      segments.push({ value: '*', isParam: false, optional: false, isWildcard: true });
      continue;
    }

    if (part.startsWith(':')) {
      // Extract constraint if present: :name(regex)
      const constraintMatch = part.match(/^:([^(?]+)\(([^)]+)\)\??$/);
      const optionalMatch = part.match(/^:([^?]+)\?$/);
      const simpleMatch = part.match(/^:([^(]+)$/);

      if (constraintMatch) {
        const [, name, regexStr] = constraintMatch;
        const optional = part.endsWith('?');
        segments.push({
          value: name!,
          isParam: true,
          optional,
          isWildcard: false,
          constraint: new RegExp(`^${regexStr}$`),
        });
      } else if (optionalMatch) {
        segments.push({
          value: optionalMatch[1]!,
          isParam: true,
          optional: true,
          isWildcard: false,
        });
      } else if (simpleMatch) {
        segments.push({
          value: simpleMatch[1]!,
          isParam: true,
          optional: false,
          isWildcard: false,
        });
      } else {
        // Fallback: treat entire part (minus leading colon) as name
        segments.push({
          value: part.slice(1),
          isParam: true,
          optional: false,
          isWildcard: false,
        });
      }
    } else {
      segments.push({ value: part, isParam: false, optional: false, isWildcard: false });
    }
  }

  return segments;
}

/**
 * Convert a parsed path pattern to a RegExp for matching.
 */
export function pathPatternToRegex(
  segments: PathSegment[],
  options: { caseSensitive?: boolean; strictSlash?: boolean } = {},
): RegExp {
  let pattern = '';

  for (const seg of segments) {
    if (seg.isWildcard) {
      pattern += '/(.*)';
    } else if (seg.isParam) {
      const inner = seg.constraint ? seg.constraint.source : '[^/]+';
      pattern += seg.optional ? `(?:/(?<${seg.value}>${inner}))?` : `/(?<${seg.value}>${inner})`;
    } else {
      pattern += '/' + seg.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  }

  // Handle root path
  if (!pattern) pattern = '/';

  const trailingSlash = options.strictSlash ? '' : '/?';
  const flags = options.caseSensitive ? '' : 'i';

  return new RegExp(`^${pattern}${trailingSlash}$`, flags);
}

/**
 * Extract named path parameters from a matched URL path using the segment definitions.
 */
export function extractPathParams(
  path: string,
  segments: PathSegment[],
  options: { caseSensitive?: boolean; strictSlash?: boolean } = {},
): Record<string, string> | null {
  const regex = pathPatternToRegex(segments, options);
  const match = regex.exec(path);
  if (!match) return null;

  const params: Record<string, string> = {};
  if (match.groups) {
    for (const [key, value] of Object.entries(match.groups)) {
      if (value !== undefined) {
        params[key] = value;
      }
    }
  }
  return params;
}
