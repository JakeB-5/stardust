/**
 * @stardust/storage - StorageFile
 *
 * A rich wrapper around a stored file that provides convenient read/write,
 * copy/move, and URL generation methods while keeping the driver abstraction
 * transparent to callers.
 */

import type { Readable } from 'node:stream';
import type { StorageDriver } from './driver.js';
import type { PutOptions, SignedUrlOptions, FileMetadata } from './types.js';

// ---------------------------------------------------------------------------
// StorageFile
// ---------------------------------------------------------------------------

/**
 * Represents a file in a storage disk.
 *
 * Instances are lightweight value objects — they hold metadata and a reference
 * to the driver that owns them, but do NOT cache file content. Every call to
 * `read()` / `readAsString()` triggers a fresh driver fetch.
 */
export class StorageFile {
  /** Relative path within the storage disk. */
  readonly path: string;

  /** File name (last path segment). */
  readonly name: string;

  /** File extension, without the leading dot (e.g. `'png'`). */
  readonly extension: string;

  /** File size in bytes. -1 if unknown. */
  size: number;

  /** Detected MIME type. */
  mimeType: string;

  /** Last modification timestamp. */
  lastModified: Date;

  /** Arbitrary driver-level metadata key-value pairs. */
  metadata: Record<string, string>;

  private readonly _driver: StorageDriver;

  constructor(
    filePath: string,
    driver: StorageDriver,
    meta?: Partial<Pick<StorageFile, 'size' | 'mimeType' | 'lastModified' | 'metadata'>>,
  ) {
    this.path = filePath;
    this.name = filePath.split('/').pop() ?? filePath;
    const dotIdx = this.name.lastIndexOf('.');
    this.extension = dotIdx >= 0 ? this.name.slice(dotIdx + 1).toLowerCase() : '';
    this.size = meta?.size ?? -1;
    this.mimeType = meta?.mimeType ?? 'application/octet-stream';
    this.lastModified = meta?.lastModified ?? new Date();
    this.metadata = meta?.metadata ?? {};
    this._driver = driver;
  }

  // -------------------------------------------------------------------------
  // Static factory helpers
  // -------------------------------------------------------------------------

  /**
   * Create a `StorageFile` from a `FileMetadata` object returned by a driver.
   */
  static fromMetadata(meta: FileMetadata, driver: StorageDriver): StorageFile {
    return new StorageFile(meta.path, driver, {
      size: meta.size,
      mimeType: meta.mimeType,
      lastModified: meta.lastModified,
      metadata: meta.metadata,
    });
  }

  // -------------------------------------------------------------------------
  // Read operations
  // -------------------------------------------------------------------------

  /**
   * Read and return the full file content as a `Buffer`.
   */
  async read(): Promise<Buffer> {
    return this._driver.get(this.path);
  }

  /**
   * Read and return the full file content as a UTF-8 string.
   */
  async readAsString(): Promise<string> {
    return this._driver.getAsString(this.path);
  }

  /**
   * Read and return the full file content as a `Buffer`.
   * Alias for `read()` for clarity.
   */
  async readAsBuffer(): Promise<Buffer> {
    return this._driver.get(this.path);
  }

  // -------------------------------------------------------------------------
  // Write operations
  // -------------------------------------------------------------------------

  /**
   * Overwrite the file with `content`.
   *
   * @param content New content.
   * @param options Optional put options (MIME type, metadata, etc.).
   * @returns This instance (chainable).
   */
  async write(content: string | Buffer | Uint8Array, options?: PutOptions): Promise<this> {
    await this._driver.put(this.path, content, options);

    // Refresh known size
    if (Buffer.isBuffer(content)) {
      this.size = content.length;
    } else if (content instanceof Uint8Array) {
      this.size = content.byteLength;
    } else {
      this.size = Buffer.byteLength(content, 'utf8');
    }
    this.lastModified = new Date();
    return this;
  }

  /**
   * Append `content` to the file.
   *
   * @param content Content to append.
   * @returns This instance (chainable).
   */
  async append(content: string | Buffer): Promise<this> {
    await this._driver.append(this.path, content);
    this.lastModified = new Date();
    return this;
  }

  // -------------------------------------------------------------------------
  // File management
  // -------------------------------------------------------------------------

  /**
   * Delete this file from storage.
   * After deletion the instance becomes stale and should not be used.
   */
  async delete(): Promise<void> {
    await this._driver.delete(this.path);
  }

  /**
   * Copy this file to `destination`.
   *
   * @param destination Relative path for the copy.
   * @returns A new `StorageFile` pointing at the copy.
   */
  async copy(destination: string): Promise<StorageFile> {
    await this._driver.copy(this.path, destination);
    return new StorageFile(destination, this._driver, {
      size: this.size,
      mimeType: this.mimeType,
      lastModified: new Date(),
      metadata: { ...this.metadata },
    });
  }

  /**
   * Move this file to `destination`.
   * After the move, `this.path` is stale — use the returned instance.
   *
   * @param destination Relative path for the moved file.
   * @returns A new `StorageFile` pointing at the new location.
   */
  async move(destination: string): Promise<StorageFile> {
    await this._driver.move(this.path, destination);
    return new StorageFile(destination, this._driver, {
      size: this.size,
      mimeType: this.mimeType,
      lastModified: new Date(),
      metadata: { ...this.metadata },
    });
  }

  // -------------------------------------------------------------------------
  // Streaming
  // -------------------------------------------------------------------------

  /**
   * Return a `Readable` stream of the file's content.
   */
  stream(): Readable {
    return this._driver.createReadStream(this.path);
  }

  // -------------------------------------------------------------------------
  // URL generation
  // -------------------------------------------------------------------------

  /**
   * Return the public URL for this file.
   */
  url(): string {
    return this._driver.url(this.path);
  }

  /**
   * Generate a time-limited signed URL for this file.
   *
   * @param expiresIn Expiry in seconds from now.
   * @param options   Additional signed URL options.
   */
  async signedUrl(expiresIn: number, options?: Omit<SignedUrlOptions, 'expiresIn'>): Promise<string> {
    return this._driver.signedUrl(this.path, { expiresIn, ...options });
  }

  // -------------------------------------------------------------------------
  // Metadata refresh
  // -------------------------------------------------------------------------

  /**
   * Fetch the latest metadata from the driver and update this instance in-place.
   */
  async refresh(): Promise<this> {
    const meta = await this._driver.metadata(this.path);
    this.size = meta.size;
    this.mimeType = meta.mimeType;
    this.lastModified = meta.lastModified;
    if (meta.metadata) this.metadata = meta.metadata;
    return this;
  }

  /**
   * Check whether this file currently exists in storage.
   */
  async exists(): Promise<boolean> {
    return this._driver.exists(this.path);
  }

  // -------------------------------------------------------------------------
  // Serialisation
  // -------------------------------------------------------------------------

  /**
   * Return a plain JSON-serialisable representation of the file's metadata.
   */
  toJSON(): {
    path: string;
    name: string;
    extension: string;
    size: number;
    mimeType: string;
    lastModified: string;
    metadata: Record<string, string>;
  } {
    return {
      path: this.path,
      name: this.name,
      extension: this.extension,
      size: this.size,
      mimeType: this.mimeType,
      lastModified: this.lastModified.toISOString(),
      metadata: this.metadata,
    };
  }

  /**
   * Human-readable description for logging / debugging.
   */
  toString(): string {
    const sizeStr = this.size >= 0 ? ` (${formatBytes(this.size)})` : '';
    return `StorageFile<${this.path}${sizeStr}>`;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}
