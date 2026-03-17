/**
 * @stardust/testing - Snapshot Testing
 *
 * File-backed and in-memory snapshot manager with pretty serialization.
 * Supports updating snapshots via UPDATE_SNAPSHOTS env variable.
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';

// ---------------------------------------------------------------------------
// Serializer
// ---------------------------------------------------------------------------

function serialize(value: unknown, indent = 0): string {
  const pad = ' '.repeat(indent);
  const inner = ' '.repeat(indent + 2);

  if (value === undefined) return 'undefined';
  if (value === null) return 'null';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') return isNaN(value) ? 'NaN' : String(value);
  if (typeof value === 'boolean') return String(value);
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'symbol') return value.toString();
  if (value instanceof Date) return `Date("${value.toISOString()}")`;
  if (value instanceof RegExp) return value.toString();
  if (value instanceof Error) return `${value.name}("${value.message}")`;
  if (value instanceof Map) {
    const entries = Array.from(value.entries())
      .map(([k, v]) => `${inner}[${serialize(k, indent + 2)}, ${serialize(v, indent + 2)}]`)
      .join(',\n');
    return entries ? `Map([\n${entries}\n${pad}])` : 'Map([])';
  }
  if (value instanceof Set) {
    const items = Array.from(value.values())
      .map((v) => `${inner}${serialize(v, indent + 2)}`)
      .join(',\n');
    return items ? `Set([\n${items}\n${pad}])` : 'Set([])';
  }

  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    const items = value
      .map((v) => `${inner}${serialize(v, indent + 2)}`)
      .join(',\n');
    return `[\n${items}\n${pad}]`;
  }

  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    if (keys.length === 0) return '{}';
    const entries = keys
      .map((k) => `${inner}${JSON.stringify(k)}: ${serialize(obj[k], indent + 2)}`)
      .join(',\n');
    return `{\n${entries}\n${pad}}`;
  }

  return String(value);
}

// ---------------------------------------------------------------------------
// Snapshot file format
// ---------------------------------------------------------------------------

interface SnapshotFile {
  version: number;
  snapshots: Record<string, string>;
}

function parseSnapshotFile(content: string): SnapshotFile {
  try {
    return JSON.parse(content) as SnapshotFile;
  } catch {
    return { version: 1, snapshots: {} };
  }
}

function formatSnapshotFile(file: SnapshotFile): string {
  return JSON.stringify(file, null, 2) + '\n';
}

// ---------------------------------------------------------------------------
// SnapshotManager
// ---------------------------------------------------------------------------

export class SnapshotManager {
  private readonly snapshotDir: string;
  private readonly updateMode: boolean;
  private inMemory = new Map<string, string>();
  private fileCache = new Map<string, SnapshotFile>();

  constructor(options: { snapshotDir?: string; update?: boolean } = {}) {
    this.snapshotDir = options.snapshotDir ?? join(process.cwd(), '__snapshots__');
    this.updateMode =
      options.update ??
      process.env['UPDATE_SNAPSHOTS'] === 'true' ??
      process.env['VITEST_UPDATE_SNAPSHOT'] === 'all';
  }

  // -------------------------------------------------------------------------
  // File-backed snapshots
  // -------------------------------------------------------------------------

  /**
   * Compare `value` with the stored snapshot named `name`.
   * On first run or when update mode is enabled, stores the snapshot.
   *
   * @throws {Error} if the value does not match the stored snapshot.
   */
  match(value: unknown, name: string, snapshotFile?: string): void {
    const key = name;
    const filePath = snapshotFile
      ? join(this.snapshotDir, snapshotFile)
      : join(this.snapshotDir, 'snapshots.snap');

    const serialized = serialize(value);
    const file = this.loadFile(filePath);

    if (this.updateMode) {
      this.updateSnapshot(file, key, serialized, filePath);
      return;
    }

    if (!(key in file.snapshots)) {
      // First time seeing this snapshot — record it
      this.updateSnapshot(file, key, serialized, filePath);
      return;
    }

    const stored = file.snapshots[key]!;
    if (stored !== serialized) {
      throw new Error(
        `Snapshot '${key}' mismatch.\n\n` +
          `Expected (stored):\n${stored}\n\n` +
          `Received:\n${serialized}`,
      );
    }
  }

  /**
   * Forcefully update a snapshot with a new value.
   */
  update(value: unknown, name: string, snapshotFile?: string): void {
    const filePath = snapshotFile
      ? join(this.snapshotDir, snapshotFile)
      : join(this.snapshotDir, 'snapshots.snap');

    const serialized = serialize(value);
    const file = this.loadFile(filePath);
    this.updateSnapshot(file, name, serialized, filePath);
  }

  /**
   * Delete a snapshot by name.
   */
  delete(name: string, snapshotFile?: string): boolean {
    const filePath = snapshotFile
      ? join(this.snapshotDir, snapshotFile)
      : join(this.snapshotDir, 'snapshots.snap');

    const file = this.loadFile(filePath);
    if (name in file.snapshots) {
      delete file.snapshots[name];
      this.saveFile(filePath, file);
      return true;
    }
    return false;
  }

  /**
   * Check whether a snapshot with the given name exists.
   */
  exists(name: string, snapshotFile?: string): boolean {
    const filePath = snapshotFile
      ? join(this.snapshotDir, snapshotFile)
      : join(this.snapshotDir, 'snapshots.snap');

    const file = this.loadFile(filePath);
    return name in file.snapshots;
  }

  /**
   * List all stored snapshot names in a file.
   */
  list(snapshotFile?: string): string[] {
    const filePath = snapshotFile
      ? join(this.snapshotDir, snapshotFile)
      : join(this.snapshotDir, 'snapshots.snap');

    const file = this.loadFile(filePath);
    return Object.keys(file.snapshots);
  }

  // -------------------------------------------------------------------------
  // Inline / in-memory snapshots
  // -------------------------------------------------------------------------

  /**
   * Match against an in-memory snapshot (not persisted to disk).
   * Useful for inline snapshot testing within test files.
   */
  matchInline(value: unknown, key: string): void {
    const serialized = serialize(value);

    if (this.updateMode) {
      this.inMemory.set(key, serialized);
      return;
    }

    if (!this.inMemory.has(key)) {
      this.inMemory.set(key, serialized);
      return;
    }

    const stored = this.inMemory.get(key)!;
    if (stored !== serialized) {
      throw new Error(
        `Inline snapshot '${key}' mismatch.\n\n` +
          `Expected (stored):\n${stored}\n\n` +
          `Received:\n${serialized}`,
      );
    }
  }

  /**
   * Clear all in-memory snapshots.
   */
  clearInline(): void {
    this.inMemory.clear();
  }

  // -------------------------------------------------------------------------
  // Serialization utilities
  // -------------------------------------------------------------------------

  /**
   * Serialize a value to a human-readable string (same format used for storage).
   */
  serialize(value: unknown): string {
    return serialize(value);
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  private loadFile(filePath: string): SnapshotFile {
    if (this.fileCache.has(filePath)) {
      return this.fileCache.get(filePath)!;
    }

    let file: SnapshotFile;
    if (existsSync(filePath)) {
      try {
        const content = readFileSync(filePath, 'utf-8');
        file = parseSnapshotFile(content);
      } catch {
        file = { version: 1, snapshots: {} };
      }
    } else {
      file = { version: 1, snapshots: {} };
    }

    this.fileCache.set(filePath, file);
    return file;
  }

  private saveFile(filePath: string, file: SnapshotFile): void {
    this.fileCache.set(filePath, file);
    try {
      const dir = dirname(filePath);
      if (!existsSync(dir)) {
        mkdirSync(dir, { recursive: true });
      }
      writeFileSync(filePath, formatSnapshotFile(file), 'utf-8');
    } catch {
      // In test environments, file writes might fail — ignore gracefully
    }
  }

  private updateSnapshot(
    file: SnapshotFile,
    key: string,
    serialized: string,
    filePath: string,
  ): void {
    file.snapshots[key] = serialized;
    this.saveFile(filePath, file);
  }
}

// ---------------------------------------------------------------------------
// Default instance
// ---------------------------------------------------------------------------

export const snapshots = new SnapshotManager();

// Re-export serializer for external use
export { serialize as snapshotSerialize };
