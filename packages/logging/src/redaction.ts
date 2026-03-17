/**
 * @stardust/logging - Data Redaction
 *
 * Redacts sensitive fields from log data before output.
 */

import type { RedactionOptions } from './types.js';

// ---------------------------------------------------------------------------
// Built-in sensitive field patterns
// ---------------------------------------------------------------------------

const DEFAULT_PATTERNS: RegExp[] = [
  /^password$/i,
  /^passwd$/i,
  /^pass$/i,
  /^pwd$/i,
  /^secret$/i,
  /^token$/i,
  /^access_?token$/i,
  /^refresh_?token$/i,
  /^auth$/i,
  /^authorization$/i,
  /^api_?key$/i,
  /^apikey$/i,
  /^cookie$/i,
  /^set.?cookie$/i,
  /^credit.?card$/i,
  /^card.?number$/i,
  /^cvv$/i,
  /^ssn$/i,
  /^social.?security$/i,
  /^private.?key$/i,
  /^client.?secret$/i,
];

// ---------------------------------------------------------------------------
// Redactor class
// ---------------------------------------------------------------------------

export class Redactor {
  private readonly _replacement: string;
  private readonly _patterns: RegExp[];
  private readonly _deep: boolean;

  constructor(options: RedactionOptions = {}) {
    this._replacement = options.replacement ?? '[REDACTED]';
    this._patterns = [...DEFAULT_PATTERNS, ...(options.additionalPatterns ?? [])];
    this._deep = options.deep ?? true;
  }

  /**
   * Redact sensitive fields in the given object.
   * Returns a new object; the original is not mutated.
   *
   * @param data   - The object to redact.
   * @param paths  - Optional explicit dot-notation paths to also redact.
   */
  redact(
    data: Record<string, unknown>,
    paths?: string[],
  ): Record<string, unknown> {
    const pathSet = new Set(paths ?? []);
    return this._redactObject(data, '', pathSet);
  }

  /**
   * Redact a single value at a known key.
   */
  redactField(key: string, value: unknown): unknown {
    if (this._isSensitiveKey(key)) return this._replacement;
    return value;
  }

  /**
   * Check whether a key matches any built-in or custom pattern.
   */
  isSensitiveKey(key: string): boolean {
    return this._isSensitiveKey(key);
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private _redactObject(
    obj: Record<string, unknown>,
    prefix: string,
    paths: Set<string>,
  ): Record<string, unknown> {
    const result: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(obj)) {
      const fullPath = prefix ? `${prefix}.${key}` : key;

      if (paths.has(fullPath) || this._isSensitiveKey(key)) {
        result[key] = this._replacement;
        continue;
      }

      if (this._deep && value !== null && typeof value === 'object' && !Array.isArray(value)) {
        result[key] = this._redactObject(value as Record<string, unknown>, fullPath, paths);
      } else if (this._deep && Array.isArray(value)) {
        result[key] = value.map((item) => {
          if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
            return this._redactObject(item as Record<string, unknown>, fullPath, paths);
          }
          return item;
        });
      } else {
        result[key] = value;
      }
    }

    return result;
  }

  private _isSensitiveKey(key: string): boolean {
    return this._patterns.some((p) => p.test(key));
  }
}

// ---------------------------------------------------------------------------
// Convenience singleton
// ---------------------------------------------------------------------------

const _defaultRedactor = new Redactor();

export function redact(
  data: Record<string, unknown>,
  paths?: string[],
): Record<string, unknown> {
  return _defaultRedactor.redact(data, paths);
}

export { DEFAULT_PATTERNS };
