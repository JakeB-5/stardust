/**
 * @stardust/storage - In-Memory Driver
 *
 * Stores files in a Map<string, Buffer> for testing and development.
 * Supports optional simulated latency to model real-world storage behaviour.
 */

import { Readable, Writable, PassThrough } from 'node:stream';
import type { StorageDriver } from '../driver.js';
import {
  StorageError,
  StorageFileNotFoundError,
  StorageOperationNotSupportedError,
} from '../driver.js';
import type {
  PutOptions,
  SignedUrlOptions,
  ListOptions,
  ListResult,
  FileMetadata,
  FileEntry,
  MemoryDiskConfig,
} from '../types.js';

// ---------------------------------------------------------------------------
// Internal record
// ---------------------------------------------------------------------------

interface MemoryRecord {
  data: Buffer;
  mimeType: string;
  createdAt: Date;
  updatedAt: Date;
  metadata?: Record<string, string>;
}

// ---------------------------------------------------------------------------
// MemoryDriver
// ---------------------------------------------------------------------------

/**
 * In-memory storage driver intended for unit tests and ephemeral environments.
 *
 * Files are stored as `Buffer` values in a plain `Map`. No data persists
 * across driver instances unless the underlying Map is shared.
 */
export class MemoryDriver implements StorageDriver {
  private readonly store = new Map<string, MemoryRecord>();
  private readonly latencyMs: number;
  private readonly baseUrl: string;

  constructor(config: MemoryDiskConfig = { driver: 'memory' }) {
    this.latencyMs = config.latencyMs ?? 0;
    this.baseUrl = config.baseUrl?.replace(/\/$/, '') ?? 'memory://files';
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  private async delay(): Promise<void> {
    if (this.latencyMs > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, this.latencyMs));
    }
  }

  private normalisePath(filePath: string): string {
    return filePath.replace(/\\/g, '/').replace(/^\/+/, '');
  }

  private getOrThrow(filePath: string): MemoryRecord {
    const key = this.normalisePath(filePath);
    const record = this.store.get(key);
    if (!record) throw new StorageFileNotFoundError(filePath);
    return record;
  }

  private mimeFromPath(filePath: string): string {
    const ext = filePath.split('.').pop()?.toLowerCase() ?? '';
    const map: Record<string, string> = {
      txt: 'text/plain',
      html: 'text/html',
      css: 'text/css',
      js: 'application/javascript',
      json: 'application/json',
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      gif: 'image/gif',
      webp: 'image/webp',
      svg: 'image/svg+xml',
      pdf: 'application/pdf',
      zip: 'application/zip',
    };
    return map[ext] ?? 'application/octet-stream';
  }

  // -------------------------------------------------------------------------
  // Write operations
  // -------------------------------------------------------------------------

  async put(
    filePath: string,
    content: string | Buffer | Uint8Array,
    options?: PutOptions,
  ): Promise<string> {
    await this.delay();
    const key = this.normalisePath(filePath);

    const buf = Buffer.isBuffer(content)
      ? content
      : content instanceof Uint8Array
      ? Buffer.from(content)
      : Buffer.from(content, 'utf8');

    const now = new Date();
    const existing = this.store.get(key);

    this.store.set(key, {
      data: buf,
      mimeType: options?.contentType ?? this.mimeFromPath(filePath),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      metadata: options?.metadata,
    });

    return filePath;
  }

  async append(filePath: string, content: string | Buffer): Promise<void> {
    await this.delay();
    const key = this.normalisePath(filePath);
    const chunk = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');

    const existing = this.store.get(key);
    if (existing) {
      existing.data = Buffer.concat([existing.data, chunk]);
      existing.updatedAt = new Date();
    } else {
      this.store.set(key, {
        data: chunk,
        mimeType: this.mimeFromPath(filePath),
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
  }

  // -------------------------------------------------------------------------
  // Read operations
  // -------------------------------------------------------------------------

  async get(filePath: string): Promise<Buffer> {
    await this.delay();
    const record = this.getOrThrow(filePath);
    return Buffer.from(record.data); // Return a copy
  }

  async getAsString(filePath: string): Promise<string> {
    const buf = await this.get(filePath);
    return buf.toString('utf8');
  }

  // -------------------------------------------------------------------------
  // Existence / deletion
  // -------------------------------------------------------------------------

  async exists(filePath: string): Promise<boolean> {
    await this.delay();
    return this.store.has(this.normalisePath(filePath));
  }

  async delete(filePath: string): Promise<void> {
    await this.delay();
    const key = this.normalisePath(filePath);
    if (!this.store.has(key)) throw new StorageFileNotFoundError(filePath);
    this.store.delete(key);
  }

  async deleteMany(prefix: string): Promise<number> {
    await this.delay();
    const normPrefix = this.normalisePath(prefix);
    let count = 0;
    for (const key of this.store.keys()) {
      if (key === normPrefix || key.startsWith(normPrefix + '/')) {
        this.store.delete(key);
        count++;
      }
    }
    return count;
  }

  // -------------------------------------------------------------------------
  // Copy / move
  // -------------------------------------------------------------------------

  async copy(from: string, to: string): Promise<void> {
    await this.delay();
    const record = this.getOrThrow(from);
    const toKey = this.normalisePath(to);
    const now = new Date();
    this.store.set(toKey, {
      data: Buffer.from(record.data),
      mimeType: record.mimeType,
      createdAt: now,
      updatedAt: now,
      metadata: record.metadata ? { ...record.metadata } : undefined,
    });
  }

  async move(from: string, to: string): Promise<void> {
    await this.copy(from, to);
    const fromKey = this.normalisePath(from);
    this.store.delete(fromKey);
  }

  // -------------------------------------------------------------------------
  // URL generation
  // -------------------------------------------------------------------------

  url(filePath: string): string {
    const normalised = this.normalisePath(filePath);
    return `${this.baseUrl}/${normalised}`;
  }

  async signedUrl(filePath: string, options: SignedUrlOptions): Promise<string> {
    await this.delay();
    const expiry = Math.floor(Date.now() / 1000) + options.expiresIn;
    const normalised = this.normalisePath(filePath);
    return `${this.baseUrl}/${normalised}?expires=${expiry}&token=memory-signed`;
  }

  // -------------------------------------------------------------------------
  // Listing
  // -------------------------------------------------------------------------

  async list(prefix = '', options: ListOptions = {}): Promise<ListResult> {
    await this.delay();
    const normPrefix = this.normalisePath(prefix);
    const limit = options.limit ?? Infinity;
    const entries: FileEntry[] = [];

    // Collect unique directory pseudo-entries
    const seenDirs = new Set<string>();

    for (const [key, record] of this.store.entries()) {
      if (entries.length >= limit) break;

      // Filter by prefix
      if (normPrefix && !key.startsWith(normPrefix === '' ? '' : normPrefix + '/') && key !== normPrefix) {
        if (!key.startsWith(normPrefix)) continue;
      }

      if (options.pattern && !matchGlob(options.pattern, key)) continue;

      const relativePath = normPrefix ? key.slice(normPrefix.length).replace(/^\//, '') : key;

      if (options.recursive === false) {
        // Only direct children
        const parts = relativePath.split('/');
        if (parts.length > 1) {
          // It's inside a subdirectory — emit the directory entry instead
          const dirName = parts[0];
          const dirPath = normPrefix ? `${normPrefix}/${dirName}` : dirName;
          if (!seenDirs.has(dirPath)) {
            seenDirs.add(dirPath);
            entries.push({
              path: dirPath + '/',
              name: dirName,
              size: -1,
              isDirectory: true,
            });
          }
          continue;
        }
      }

      entries.push({
        path: key,
        name: key.split('/').pop() ?? key,
        size: record.data.length,
        isDirectory: false,
        lastModified: record.updatedAt,
      });
    }

    return { entries, hasMore: false };
  }

  // -------------------------------------------------------------------------
  // Metadata
  // -------------------------------------------------------------------------

  async metadata(filePath: string): Promise<FileMetadata> {
    await this.delay();
    const record = this.getOrThrow(filePath);
    return {
      path: filePath,
      size: record.data.length,
      mimeType: record.mimeType,
      lastModified: record.updatedAt,
      metadata: record.metadata,
    };
  }

  // -------------------------------------------------------------------------
  // Streaming
  // -------------------------------------------------------------------------

  createReadStream(filePath: string): Readable {
    const key = this.normalisePath(filePath);
    const record = this.store.get(key);
    if (!record) {
      const s = new Readable({ read() {} });
      process.nextTick(() => s.destroy(new StorageFileNotFoundError(filePath)));
      return s;
    }
    return Readable.from(Buffer.from(record.data));
  }

  createWriteStream(filePath: string): Writable {
    const key = this.normalisePath(filePath);
    const chunks: Buffer[] = [];
    const pt = new PassThrough();

    pt.on('data', (chunk: Buffer) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    pt.on('end', () => {
      const buf = Buffer.concat(chunks);
      const now = new Date();
      const existing = this.store.get(key);
      this.store.set(key, {
        data: buf,
        mimeType: this.mimeFromPath(filePath),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        metadata: existing?.metadata,
      });
    });

    return pt;
  }

  // -------------------------------------------------------------------------
  // Test helpers
  // -------------------------------------------------------------------------

  /** Clear all stored files. Useful for test teardown. */
  clear(): void {
    this.store.clear();
  }

  /** Return the number of files currently stored. */
  get size(): number {
    return this.store.size;
  }

  /** Return all stored paths. */
  keys(): string[] {
    return Array.from(this.store.keys());
  }
}

// ---------------------------------------------------------------------------
// Minimal glob matcher
// ---------------------------------------------------------------------------

function matchGlob(pattern: string, filePath: string): boolean {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^/]*')
    .replace(/\u0000/g, '.*')
    .replace(/\?/g, '[^/]');
  return new RegExp(`^${escaped}$`).test(filePath);
}
