/**
 * @stardust/core - Configuration Manager
 *
 * Hierarchical configuration with multiple source layers, dot-notation access,
 * type-safe getters, namespace mapping, and validation support.
 *
 * Source priority (highest → lowest):
 *   1. Programmatic overrides (`set()`)
 *   2. Environment variables
 *   3. Loaded objects / files
 *   4. Registered defaults
 */

import { ConfigError } from './errors.js';
import { deepMerge, deepClone, getByPath, setByPath, isPlainObject } from './utils.js';
import type { DeepPartial, PlainObject, StardustConfig } from './types.js';

// ---------------------------------------------------------------------------
// Source types
// ---------------------------------------------------------------------------

/** A named source of configuration data. */
export interface ConfigSource {
  /** Unique name for debugging/ordering. */
  name: string;
  /** Data provided by this source. */
  data: PlainObject;
  /** Higher priority sources override lower ones (default: 0). */
  priority?: number;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/** A function that validates a config value, throwing on failure. */
export type ConfigValidator<T> = (value: T, path: string) => void;

/** Schema entry for a single config key. */
export interface ConfigSchemaEntry<T = unknown> {
  /** Expected type for basic validation. */
  type?: 'string' | 'number' | 'boolean' | 'object' | 'array';
  /** Whether the key must be present (default: false). */
  required?: boolean;
  /** Fallback value when the key is absent. */
  default?: T;
  /** Additional custom validator. */
  validator?: ConfigValidator<T>;
  /** Human-readable description. */
  description?: string;
}

/** A flat or nested map of schema entries. */
export type ConfigSchema = Record<string, ConfigSchemaEntry>;

// ---------------------------------------------------------------------------
// Environment variable mapping
// ---------------------------------------------------------------------------

/**
 * Options for mapping environment variables into config paths.
 *
 * @example
 * // Maps STARDUST_DB_HOST → database.host
 * { prefix: 'STARDUST_', separator: '_', transform: 'lower' }
 */
export interface EnvMappingOptions {
  /** Only consider env vars that start with this prefix. */
  prefix?: string;
  /** Separator used to split the env var name into a path (default: `'_'`). */
  separator?: string;
  /**
   * Transform applied to each path segment before joining with `.`:
   * - `'lower'` (default) – `STARDUST_DB_HOST` → `db.host`
   * - `'upper'` – keeps segments upper-cased
   * - `'none'`  – no transformation
   */
  transform?: 'lower' | 'upper' | 'none';
  /**
   * Explicit overrides: env-var name → dot-notation config path.
   * Takes precedence over auto-mapping.
   */
  mappings?: Record<string, string>;
}

// ---------------------------------------------------------------------------
// ConfigManager
// ---------------------------------------------------------------------------

/**
 * Options for constructing a `ConfigManager`.
 */
export interface ConfigManagerOptions {
  /** Initial data sources merged at construction time. */
  sources?: ConfigSource[];
  /** Namespace prefix automatically prepended to path lookups. */
  namespace?: string;
  /** Validation schema applied on `validate()`. */
  schema?: ConfigSchema;
  /** Environment variable mapping options. */
  env?: EnvMappingOptions;
}

/**
 * Manages hierarchical application configuration.
 *
 * @example
 * ```ts
 * const config = new ConfigManager({
 *   sources: [{ name: 'defaults', data: { port: 3000 }, priority: 0 }],
 *   env: { prefix: 'APP_' },
 * });
 *
 * config.loadObject({ port: 4000 }, 'override');
 * config.loadEnv();
 *
 * const port = config.getNumber('port', 3000); // → 4000 (from override)
 * ```
 */
export class ConfigManager {
  private readonly _sources: ConfigSource[] = [];
  private _overrides: PlainObject = {};
  private _merged: PlainObject = {};
  private _dirty = true;
  private _namespace: string;
  private _schema: ConfigSchema;
  private _envOptions: EnvMappingOptions;

  constructor(options: ConfigManagerOptions = {}) {
    this._namespace = options.namespace ?? '';
    this._schema = options.schema ?? {};
    this._envOptions = options.env ?? {};

    for (const source of options.sources ?? []) {
      this._addSource(source);
    }
  }

  // -------------------------------------------------------------------------
  // Source management
  // -------------------------------------------------------------------------

  /**
   * Load configuration from a plain object.
   *
   * @param data     - Configuration data to merge.
   * @param name     - Label for this source (default: `'object'`).
   * @param priority - Higher values override lower ones (default: 1).
   */
  loadObject(data: PlainObject, name = 'object', priority = 1): this {
    this._addSource({ name, data: deepClone(data), priority });
    return this;
  }

  /**
   * Load configuration from `process.env`, applying optional prefix/mapping rules.
   *
   * @param opts - Overrides the env options supplied at construction.
   */
  loadEnv(opts?: EnvMappingOptions): this {
    const options: EnvMappingOptions = { ...this._envOptions, ...opts };
    const data = this._parseEnv(process.env, options);
    this._addSource({ name: 'env', data, priority: 10 });
    return this;
  }

  /**
   * Load configuration from a provided env-like record (useful for testing).
   */
  loadEnvRecord(record: Record<string, string | undefined>, opts?: EnvMappingOptions): this {
    const options: EnvMappingOptions = { ...this._envOptions, ...opts };
    const data = this._parseEnv(record, options);
    this._addSource({ name: 'env-record', data, priority: 10 });
    return this;
  }

  /**
   * Register a defaults source.  Defaults are always the lowest priority unless
   * you explicitly set a `priority`.
   */
  setDefaults(data: PlainObject, priority = -10): this {
    this._addSource({ name: 'defaults', data: deepClone(data), priority });
    return this;
  }

  // -------------------------------------------------------------------------
  // Programmatic overrides
  // -------------------------------------------------------------------------

  /**
   * Set a single value at the given dot-notation path.
   * Overrides take the highest priority and bypass source merging.
   *
   * @example
   * config.set('database.host', 'localhost');
   */
  set(path: string, value: unknown): this {
    setByPath(this._overrides, path, value);
    this._dirty = true;
    return this;
  }

  /**
   * Remove a programmatic override.
   * @returns `true` if an override existed at that path.
   */
  unset(path: string): boolean {
    const parts = path.split('.');
    let current: PlainObject = this._overrides;
    for (let i = 0; i < parts.length - 1; i++) {
      const seg = parts[i]!;
      if (!isPlainObject(current[seg])) return false;
      current = current[seg] as PlainObject;
    }
    const last = parts[parts.length - 1]!;
    if (!(last in current)) return false;
    delete current[last];
    this._dirty = true;
    return true;
  }

  // -------------------------------------------------------------------------
  // Generic getters
  // -------------------------------------------------------------------------

  /**
   * Get the value at `path` using dot-notation.
   * Returns `defaultValue` when the key is absent.
   *
   * @example
   * config.get('database.host', 'localhost')
   */
  get<T = unknown>(path: string, defaultValue?: T): T {
    this._rebuild();
    const fullPath = this._namespace ? `${this._namespace}.${path}` : path;
    const val = getByPath(this._merged, fullPath, defaultValue);
    return (val ?? defaultValue) as T;
  }

  /**
   * Get a value and throw `ConfigError` if it is absent.
   */
  getRequired<T = unknown>(path: string): T {
    const val = this.get<T>(path);
    if (val === undefined || val === null) {
      throw new ConfigError(
        `Required configuration key '${path}' is not set`,
        { path },
      );
    }
    return val;
  }

  // -------------------------------------------------------------------------
  // Typed getters
  // -------------------------------------------------------------------------

  /**
   * Get a string value.
   * @throws {ConfigError} if the value cannot be coerced to string and `required` is `true`.
   */
  getString(path: string, defaultValue?: string): string | undefined {
    const val = this.get(path, defaultValue);
    if (val === undefined) return defaultValue;
    return String(val);
  }

  /**
   * Get a string value, throwing if absent.
   */
  getRequiredString(path: string): string {
    const val = this.getRequired(path);
    return String(val);
  }

  /**
   * Get a numeric value.
   * @throws {ConfigError} if the value cannot be coerced to a finite number.
   */
  getNumber(path: string, defaultValue?: number): number | undefined {
    const val = this.get(path, defaultValue);
    if (val === undefined) return defaultValue;
    const n = Number(val);
    if (!isFinite(n)) {
      throw new ConfigError(
        `Configuration key '${path}' is not a valid number (got: ${String(val)})`,
        { path, value: val },
      );
    }
    return n;
  }

  /**
   * Get a numeric value, throwing if absent.
   */
  getRequiredNumber(path: string): number {
    const val = this.getRequired<unknown>(path);
    const n = Number(val);
    if (!isFinite(n)) {
      throw new ConfigError(
        `Configuration key '${path}' is not a valid number (got: ${String(val)})`,
        { path, value: val },
      );
    }
    return n;
  }

  /**
   * Get a boolean value.
   * Accepts `true`/`false`, `'true'`/`'false'`, `1`/`0`, `'1'`/`'0'`, `'yes'`/`'no'`.
   */
  getBoolean(path: string, defaultValue?: boolean): boolean | undefined {
    const val = this.get(path, defaultValue);
    if (val === undefined) return defaultValue;
    if (typeof val === 'boolean') return val;
    const s = String(val).toLowerCase();
    if (s === 'true' || s === '1' || s === 'yes') return true;
    if (s === 'false' || s === '0' || s === 'no') return false;
    throw new ConfigError(
      `Configuration key '${path}' is not a valid boolean (got: '${String(val)}')`,
      { path, value: val },
    );
  }

  /**
   * Get a boolean value, throwing if absent.
   */
  getRequiredBoolean(path: string): boolean {
    this.getRequired(path);
    return this.getBoolean(path)!;
  }

  /**
   * Get a value that must be a plain object.
   */
  getObject<T extends PlainObject = PlainObject>(
    path: string,
    defaultValue?: T,
  ): T | undefined {
    const val = this.get<unknown>(path, defaultValue);
    if (val === undefined) return defaultValue;
    if (!isPlainObject(val)) {
      throw new ConfigError(
        `Configuration key '${path}' is not an object (got: ${typeof val})`,
        { path, value: val },
      );
    }
    return val as T;
  }

  /**
   * Get an array value.
   * If the stored value is a comma-separated string it is split automatically.
   */
  getArray<T = unknown>(path: string, defaultValue?: T[]): T[] | undefined {
    const val = this.get<unknown>(path, defaultValue);
    if (val === undefined) return defaultValue;
    if (Array.isArray(val)) return val as T[];
    if (typeof val === 'string') return val.split(',').map((s) => s.trim()) as T[];
    throw new ConfigError(
      `Configuration key '${path}' is not an array (got: ${typeof val})`,
      { path, value: val },
    );
  }

  // -------------------------------------------------------------------------
  // Namespace support
  // -------------------------------------------------------------------------

  /**
   * Create a namespaced sub-manager that automatically prefixes all paths
   * with `namespace`.
   *
   * @example
   * const dbConfig = config.namespace('database');
   * dbConfig.getString('host') // reads 'database.host'
   */
  namespace(ns: string): ConfigManager {
    const child = new ConfigManager({
      namespace: this._namespace ? `${this._namespace}.${ns}` : ns,
      schema: this._schema,
      env: this._envOptions,
    });
    // Share the same sources by reference; child rebuilds independently
    for (const source of this._sources) {
      child._addSource(source);
    }
    child._overrides = this._overrides;
    child._dirty = true;
    return child;
  }

  // -------------------------------------------------------------------------
  // Schema & Validation
  // -------------------------------------------------------------------------

  /**
   * Register a validation schema.
   */
  setSchema(schema: ConfigSchema): this {
    this._schema = { ...this._schema, ...schema };
    return this;
  }

  /**
   * Validate the current merged configuration against the registered schema.
   * @throws {ConfigError} with details of all violations on failure.
   */
  validate(): void {
    this._rebuild();
    const errors: string[] = [];

    for (const [path, entry] of Object.entries(this._schema)) {
      const val = this.get(path);

      if (val === undefined || val === null) {
        if (entry.required) {
          errors.push(`'${path}' is required but not set`);
        }
        continue;
      }

      if (entry.type) {
        const actualType = Array.isArray(val) ? 'array' : typeof val;
        if (actualType !== entry.type) {
          errors.push(
            `'${path}' expected type '${entry.type}' but got '${actualType}'`,
          );
          continue;
        }
      }

      if (entry.validator) {
        try {
          entry.validator(val, path);
        } catch (e) {
          errors.push(`'${path}': ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    }

    if (errors.length > 0) {
      throw new ConfigError(
        `Configuration validation failed:\n${errors.map((e) => `  - ${e}`).join('\n')}`,
        { errors },
      );
    }
  }

  // -------------------------------------------------------------------------
  // Snapshot / Export
  // -------------------------------------------------------------------------

  /**
   * Return a deep clone of the fully-merged configuration object.
   */
  toObject(): PlainObject {
    this._rebuild();
    return deepClone(this._merged);
  }

  /**
   * Return the merged config shaped as `StardustConfig`.
   * Missing keys keep their default values.
   */
  toStardustConfig(): DeepPartial<StardustConfig> {
    return this.toObject() as DeepPartial<StardustConfig>;
  }

  // -------------------------------------------------------------------------
  // Internal helpers
  // -------------------------------------------------------------------------

  private _addSource(source: ConfigSource): void {
    this._sources.push({ ...source, priority: source.priority ?? 0 });
    this._dirty = true;
  }

  /** Rebuild the merged object when the sources are dirty. */
  private _rebuild(): void {
    if (!this._dirty) return;

    const sorted = [...this._sources].sort(
      (a, b) => (a.priority ?? 0) - (b.priority ?? 0),
    );

    let merged: PlainObject = {};
    for (const source of sorted) {
      merged = deepMerge(merged, source.data);
    }

    // Apply schema defaults for missing keys
    for (const [path, entry] of Object.entries(this._schema)) {
      if (entry.default !== undefined) {
        const existing = getByPath(merged, path);
        if (existing === undefined) {
          setByPath(merged, path, entry.default);
        }
      }
    }

    // Overrides have highest priority
    this._merged = deepMerge(merged, this._overrides);
    this._dirty = false;
  }

  /** Parse env-var record into a nested config object. */
  private _parseEnv(
    env: Record<string, string | undefined>,
    options: EnvMappingOptions,
  ): PlainObject {
    const {
      prefix = '',
      separator = '_',
      transform = 'lower',
      mappings = {},
    } = options;

    const result: PlainObject = {};

    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) continue;

      // Explicit mapping takes precedence
      if (mappings[key] !== undefined) {
        setByPath(result, mappings[key]!, this._coerceEnvValue(value));
        continue;
      }

      if (prefix && !key.startsWith(prefix)) continue;

      const stripped = prefix ? key.slice(prefix.length) : key;
      const segments = stripped.split(separator).filter(Boolean);

      const transformedSegments = segments.map((s) => {
        if (transform === 'lower') return s.toLowerCase();
        if (transform === 'upper') return s.toUpperCase();
        return s;
      });

      const path = transformedSegments.join('.');
      if (path) {
        setByPath(result, path, this._coerceEnvValue(value));
      }
    }

    return result;
  }

  /** Attempt to coerce a raw string env value to a JS primitive. */
  private _coerceEnvValue(value: string): unknown {
    if (value === '') return value;
    if (value.toLowerCase() === 'true') return true;
    if (value.toLowerCase() === 'false') return false;
    if (value.toLowerCase() === 'null') return null;
    const n = Number(value);
    if (value !== '' && isFinite(n)) return n;
    try {
      const parsed = JSON.parse(value);
      if (typeof parsed === 'object') return parsed;
    } catch {
      // not JSON
    }
    return value;
  }
}
