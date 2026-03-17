/**
 * @stardust/storage - StorageManager
 *
 * Central access point for all storage disks. Manages multiple named
 * driver instances and exposes a fluent API for file operations.
 */

import type { StorageDriver } from './driver.js';
import {
  StorageError,
  StorageDriverNotFoundError,
  StorageFileNotFoundError,
} from './driver.js';
import { LocalDriver } from './drivers/local.js';
import { MemoryDriver } from './drivers/memory.js';
import { S3Driver } from './drivers/s3.js';
import { StorageFile } from './file.js';
import type {
  StorageConfig,
  DiskConfig,
  LocalDiskConfig,
  S3DiskConfig,
  MemoryDiskConfig,
  PutOptions,
  ListOptions,
  ListResult,
  FileMetadata,
} from './types.js';
import type { Readable, Writable } from 'node:stream';

// ---------------------------------------------------------------------------
// StorageManager
// ---------------------------------------------------------------------------

/**
 * Manages a collection of named storage disks.
 *
 * Usage:
 * ```ts
 * const storage = new StorageManager({
 *   default: 'local',
 *   disks: {
 *     local: { driver: 'local', root: '/tmp/files', baseUrl: 'http://localhost:3000/files' },
 *     s3:    { driver: 's3', bucket: 'my-bucket', region: 'us-east-1' },
 *   },
 * });
 *
 * await storage.put('uploads/photo.png', buffer);
 * const file = await storage.file('uploads/photo.png');
 * ```
 */
export class StorageManager {
  private readonly config: StorageConfig;
  private readonly drivers = new Map<string, StorageDriver>();
  private readonly customDriverFactories = new Map<
    string,
    (config: DiskConfig) => StorageDriver
  >();

  constructor(config: StorageConfig) {
    this.config = config;
  }

  // -------------------------------------------------------------------------
  // Driver resolution
  // -------------------------------------------------------------------------

  /**
   * Retrieve the driver for the named disk.
   *
   * @param name Disk name. Defaults to the configured default disk.
   * @throws {StorageDriverNotFoundError} if the disk is not configured.
   */
  disk(name?: string): StorageDriver {
    const diskName = name ?? this.config.default;

    if (this.drivers.has(diskName)) {
      return this.drivers.get(diskName)!;
    }

    const diskConfig = this.config.disks[diskName];
    if (!diskConfig) {
      throw new StorageDriverNotFoundError(diskName);
    }

    const driver = this.createDriver(diskName, diskConfig);
    this.drivers.set(diskName, driver);
    return driver;
  }

  /**
   * Register a custom driver factory for a given driver name.
   *
   * @example
   * ```ts
   * storage.extend('gcs', (config) => new GcsDriver(config as GcsDiskConfig));
   * ```
   */
  extend(driverName: string, factory: (config: DiskConfig) => StorageDriver): this {
    this.customDriverFactories.set(driverName, factory);
    return this;
  }

  /**
   * Programmatically register a pre-built driver under `diskName`.
   * Useful for injecting mock drivers in tests.
   */
  registerDriver(diskName: string, driver: StorageDriver): this {
    this.drivers.set(diskName, driver);
    return this;
  }

  /**
   * Return the name of the default disk.
   */
  get defaultDisk(): string {
    return this.config.default;
  }

  /**
   * Return the names of all configured disks.
   */
  diskNames(): string[] {
    return Object.keys(this.config.disks);
  }

  // -------------------------------------------------------------------------
  // Convenience pass-through to default disk
  // -------------------------------------------------------------------------

  /**
   * Store `content` at `path` on the default disk.
   */
  async put(
    filePath: string,
    content: string | Buffer | Uint8Array,
    options?: PutOptions,
  ): Promise<string> {
    return this.disk().put(filePath, content, options);
  }

  /**
   * Retrieve the raw bytes of `path` from the default disk.
   */
  async get(filePath: string): Promise<Buffer> {
    return this.disk().get(filePath);
  }

  /**
   * Retrieve `path` as a UTF-8 string from the default disk.
   */
  async getAsString(filePath: string): Promise<string> {
    return this.disk().getAsString(filePath);
  }

  /**
   * Check whether `path` exists on the default disk.
   */
  async exists(filePath: string): Promise<boolean> {
    return this.disk().exists(filePath);
  }

  /**
   * Delete `path` from the default disk.
   */
  async delete(filePath: string): Promise<void> {
    return this.disk().delete(filePath);
  }

  /**
   * Copy a file on the default disk.
   */
  async copy(from: string, to: string): Promise<void> {
    return this.disk().copy(from, to);
  }

  /**
   * Move a file on the default disk.
   */
  async move(from: string, to: string): Promise<void> {
    return this.disk().move(from, to);
  }

  /**
   * Return the public URL for `path` on the default disk.
   */
  url(filePath: string): string {
    return this.disk().url(filePath);
  }

  /**
   * Generate a signed URL for `path` on the default disk.
   */
  async signedUrl(filePath: string, expiresIn: number): Promise<string> {
    return this.disk().signedUrl(filePath, { expiresIn });
  }

  /**
   * List files on the default disk.
   */
  async list(prefix?: string, options?: ListOptions): Promise<ListResult> {
    return this.disk().list(prefix, options);
  }

  /**
   * Retrieve metadata for `path` on the default disk.
   */
  async metadata(filePath: string): Promise<FileMetadata> {
    return this.disk().metadata(filePath);
  }

  /**
   * Retrieve a `StorageFile` wrapper for `path` on the default disk.
   * Metadata is fetched from the driver and attached to the wrapper.
   *
   * @throws {StorageFileNotFoundError} if the file does not exist.
   */
  async file(filePath: string, diskName?: string): Promise<StorageFile> {
    const driver = this.disk(diskName);
    const meta = await driver.metadata(filePath);
    return StorageFile.fromMetadata(meta, driver);
  }

  /**
   * Create a `StorageFile` wrapper without fetching metadata.
   * Useful when the path is known but you don't want to incur an extra round-trip.
   */
  fileRef(filePath: string, diskName?: string): StorageFile {
    const driver = this.disk(diskName);
    return new StorageFile(filePath, driver);
  }

  /**
   * Create a readable stream for `path` on the default disk.
   */
  createReadStream(filePath: string, diskName?: string): Readable {
    return this.disk(diskName).createReadStream(filePath);
  }

  /**
   * Create a writable stream for `path` on the default disk.
   */
  createWriteStream(filePath: string, diskName?: string): Writable {
    return this.disk(diskName).createWriteStream(filePath);
  }

  // -------------------------------------------------------------------------
  // Cross-disk operations
  // -------------------------------------------------------------------------

  /**
   * Copy a file from one disk to another.
   *
   * @param fromDisk   Source disk name.
   * @param fromPath   Source file path.
   * @param toDisk     Destination disk name.
   * @param toPath     Destination file path.
   */
  async copyAcrossDisks(
    fromDisk: string,
    fromPath: string,
    toDisk: string,
    toPath: string,
    options?: PutOptions,
  ): Promise<void> {
    const src = this.disk(fromDisk);
    const dst = this.disk(toDisk);

    // Try to get the MIME type from the source metadata
    let mimeType: string | undefined;
    try {
      const meta = await src.metadata(fromPath);
      mimeType = meta.mimeType;
    } catch {
      // Not critical — proceed without it
    }

    const content = await src.get(fromPath);
    await dst.put(toPath, content, { contentType: mimeType, ...options });
  }

  /**
   * Move a file from one disk to another.
   * The source file is deleted after successful transfer.
   */
  async moveAcrossDisks(
    fromDisk: string,
    fromPath: string,
    toDisk: string,
    toPath: string,
    options?: PutOptions,
  ): Promise<void> {
    await this.copyAcrossDisks(fromDisk, fromPath, toDisk, toPath, options);
    await this.disk(fromDisk).delete(fromPath);
  }

  // -------------------------------------------------------------------------
  // Driver factory
  // -------------------------------------------------------------------------

  private createDriver(diskName: string, config: DiskConfig): StorageDriver {
    // Check custom factories first
    const customFactory = this.customDriverFactories.get(config.driver);
    if (customFactory) {
      return customFactory(config);
    }

    switch (config.driver) {
      case 'local':
        return new LocalDriver(config as LocalDiskConfig);
      case 's3':
        return new S3Driver(config as S3DiskConfig);
      case 'memory':
        return new MemoryDriver(config as MemoryDiskConfig);
      default: {
        const exhaustiveCheck: never = config;
        throw new StorageError(
          `Unknown storage driver: '${(exhaustiveCheck as DiskConfig).driver}' for disk '${diskName}'`,
          'STORAGE_UNKNOWN_DRIVER',
        );
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Default StorageManager factory
// ---------------------------------------------------------------------------

/**
 * Create a `StorageManager` pre-configured for development use.
 *
 * Provides:
 * - `local` disk at `process.cwd()/storage` with file URL serving
 * - `memory` disk for fast in-process test operations
 */
export function createDefaultStorageManager(options?: {
  localRoot?: string;
  localBaseUrl?: string;
}): StorageManager {
  const root = options?.localRoot ?? `${process.cwd()}/storage`;
  const baseUrl = options?.localBaseUrl ?? 'http://localhost:3000/storage';

  return new StorageManager({
    default: 'local',
    disks: {
      local: {
        driver: 'local',
        root,
        baseUrl,
      },
      memory: {
        driver: 'memory',
      },
    },
  });
}
