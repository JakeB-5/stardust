/**
 * @stardust/cli - Config File Support
 *
 * Loads configuration from standard locations:
 *   .${name}rc        (JSON or simple key: value)
 *   ${name}.config.js (JS module default export)
 *   package.json[name]
 *
 * CLI options always take precedence over loaded file config.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import type { LoadConfigOptions, ConfigResult } from './types.js';

// ---------------------------------------------------------------------------
// loadConfig
// ---------------------------------------------------------------------------

/**
 * Load configuration from standard paths for a given tool name.
 *
 * Search order (in each searched directory):
 *  1. `.${name}rc`        — JSON or simple `key: value` format
 *  2. `${name}.config.js` — JS module (CJS or ESM)
 *  3. `package.json`      — `[name]` key
 *
 * @param name     Tool name (e.g. "mytool")
 * @param options  Search options
 */
export async function loadConfig(
  name: string,
  options: LoadConfigOptions = {},
): Promise<ConfigResult> {
  const cwd = options.cwd ?? process.cwd();
  const searchParents = options.searchParents ?? true;
  const defaults = options.defaults ?? {};

  const dirs = searchParents ? collectDirs(cwd) : [cwd];

  for (const dir of dirs) {
    // 1. .${name}rc
    const rcPath = path.join(dir, `.${name}rc`);
    if (fileExists(rcPath)) {
      const raw = fs.readFileSync(rcPath, 'utf8').trim();
      const config = parseRcFile(raw);
      return {
        config: mergeConfigs(defaults, config),
        filepath: rcPath,
      };
    }

    // 2. ${name}.config.js (or .cjs / .mjs)
    for (const ext of ['.js', '.cjs', '.mjs']) {
      const jsPath = path.join(dir, `${name}.config${ext}`);
      if (fileExists(jsPath)) {
        try {
          const mod = await loadJsConfig(jsPath);
          if (mod && typeof mod === 'object') {
            return {
              config: mergeConfigs(defaults, mod as Record<string, unknown>),
              filepath: jsPath,
            };
          }
        } catch {
          // ignore load errors, try next
        }
      }
    }

    // 3. package.json[name]
    const pkgPath = path.join(dir, 'package.json');
    if (fileExists(pkgPath)) {
      try {
        const raw = fs.readFileSync(pkgPath, 'utf8');
        const pkg = JSON.parse(raw) as Record<string, unknown>;
        if (pkg[name] && typeof pkg[name] === 'object') {
          return {
            config: mergeConfigs(defaults, pkg[name] as Record<string, unknown>),
            filepath: pkgPath,
          };
        }
      } catch {
        // ignore JSON parse errors
      }
    }
  }

  // No config file found
  return {
    config: { ...defaults },
    filepath: null,
  };
}

// ---------------------------------------------------------------------------
// mergeConfigs
// ---------------------------------------------------------------------------

/**
 * Merge two config objects.
 * Values in `override` take precedence over `base`.
 * Undefined values in override are ignored.
 */
export function mergeConfigs(
  base: Record<string, unknown>,
  override: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

/**
 * Merge CLI options (highest priority) over file config over defaults.
 *
 * @param fileConfig  Config loaded from disk
 * @param cliOptions  Options provided via CLI flags (undefined values are ignored)
 */
export function mergeWithCli(
  fileConfig: Record<string, unknown>,
  cliOptions: Record<string, unknown>,
): Record<string, unknown> {
  return mergeConfigs(fileConfig, cliOptions);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Collect directories from cwd up to filesystem root */
function collectDirs(start: string): string[] {
  const dirs: string[] = [];
  let current = path.resolve(start);
  while (true) {
    dirs.push(current);
    const parent = path.dirname(current);
    if (parent === current) break; // reached root
    current = parent;
  }
  return dirs;
}

/** Synchronously check if a file exists */
function fileExists(filePath: string): boolean {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

/**
 * Parse an rc file.
 * Tries JSON first, then falls back to simple `key: value` or `key = value` format.
 */
function parseRcFile(raw: string): Record<string, unknown> {
  // Try JSON
  if (raw.startsWith('{')) {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      throw new Error('Failed to parse rc file as JSON');
    }
  }

  // Simple key: value or key = value format (YAML-like subset)
  return parseSimpleConfig(raw);
}

/**
 * Parse a simple `key: value` or `key = value` text format.
 * Supports string, number, boolean values.
 * Lines starting with # are comments.
 */
function parseSimpleConfig(text: string): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const line of text.split('\n')) {
    const trimmed = line.trim();

    // Skip empty lines and comments
    if (!trimmed || trimmed.startsWith('#')) continue;

    // Match key: value or key = value
    const match = trimmed.match(/^([a-zA-Z_][a-zA-Z0-9_-]*)\s*[=:]\s*(.*)$/);
    if (!match) continue;

    const key = match[1]!.trim();
    const rawValue = (match[2] ?? '').trim();

    result[key] = parseSimpleValue(rawValue);
  }

  return result;
}

/**
 * Parse a simple scalar value string into a typed value.
 */
function parseSimpleValue(raw: string): unknown {
  // Remove surrounding quotes
  if (
    (raw.startsWith('"') && raw.endsWith('"')) ||
    (raw.startsWith("'") && raw.endsWith("'"))
  ) {
    return raw.slice(1, -1);
  }

  // Boolean
  if (raw === 'true') return true;
  if (raw === 'false') return false;

  // Null
  if (raw === 'null' || raw === 'nil') return null;

  // Number
  if (raw !== '' && !isNaN(Number(raw))) return Number(raw);

  // String
  return raw;
}

/**
 * Dynamically load a JS config file (CJS or ESM).
 */
async function loadJsConfig(filePath: string): Promise<unknown> {
  const absPath = path.resolve(filePath);
  const ext = path.extname(absPath);

  if (ext === '.cjs') {
    // Use createRequire for CJS
    const require = createRequire(import.meta.url);
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require(absPath) as { default?: unknown };
    return mod.default ?? mod;
  }

  // ESM dynamic import (also works for .js in ESM context)
  try {
    const mod = await import(absPath) as { default?: unknown };
    return mod.default ?? mod;
  } catch {
    // Fallback: try CJS require
    const require = createRequire(import.meta.url);
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mod = require(absPath) as { default?: unknown };
      return mod.default ?? mod;
    } catch {
      return null;
    }
  }
}
