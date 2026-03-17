/**
 * @stardust/storage - StorageDriver Interface
 *
 * Defines the contract every storage driver must satisfy.
 * All path arguments are relative to the driver's configured root/bucket.
 */

import type { Readable, Writable } from 'node:stream';
import type {
  PutOptions,
  SignedUrlOptions,
  ListOptions,
  ListResult,
  FileMetadata,
} from './types.js';

// ---------------------------------------------------------------------------
// Core driver interface
// ---------------------------------------------------------------------------

/**
 * A StorageDriver provides a uniform API for reading, writing, and managing
 * files on a specific storage backend (local filesystem, S3, GCS, etc.).
 *
 * All path values are relative to the driver's configured root or bucket prefix.
 * Implementations must NOT require callers to know about the underlying
 * storage technology.
 */
export interface StorageDriver {
  // -------------------------------------------------------------------------
  // Write operations
  // -------------------------------------------------------------------------

  /**
   * Store `content` at `path`, creating intermediate directories as needed.
   *
   * @param path    Relative path within the storage root.
   * @param content File content as a string, Buffer, or Uint8Array.
   * @param options Optional metadata, content type, etc.
   * @returns       The final stored path.
   */
  put(
    path: string,
    content: string | Buffer | Uint8Array,
    options?: PutOptions,
  ): Promise<string>;

  /**
   * Append `content` to the file at `path`.
   * If the file does not exist it will be created.
   *
   * @param path    Relative path within the storage root.
   * @param content Content to append.
   */
  append(path: string, content: string | Buffer): Promise<void>;

  // -------------------------------------------------------------------------
  // Read operations
  // -------------------------------------------------------------------------

  /**
   * Retrieve the raw bytes of the file at `path`.
   *
   * @throws {StorageFileNotFoundError} if the file does not exist.
   */
  get(path: string): Promise<Buffer>;

  /**
   * Retrieve the file at `path` decoded as a UTF-8 string.
   *
   * @throws {StorageFileNotFoundError} if the file does not exist.
   */
  getAsString(path: string): Promise<string>;

  // -------------------------------------------------------------------------
  // Existence / deletion
  // -------------------------------------------------------------------------

  /**
   * Returns `true` if a file exists at `path`, `false` otherwise.
   */
  exists(path: string): Promise<boolean>;

  /**
   * Delete the file at `path`.
   *
   * @throws {StorageFileNotFoundError} if the file does not exist.
   */
  delete(path: string): Promise<void>;

  /**
   * Delete all files whose path starts with `prefix`.
   * Returns the number of files deleted.
   */
  deleteMany(prefix: string): Promise<number>;

  // -------------------------------------------------------------------------
  // Copy / move
  // -------------------------------------------------------------------------

  /**
   * Copy the file at `from` to `to`.
   * Intermediate directories at the destination are created automatically.
   *
   * @throws {StorageFileNotFoundError} if `from` does not exist.
   */
  copy(from: string, to: string): Promise<void>;

  /**
   * Move the file at `from` to `to`.
   * Semantically equivalent to copy + delete.
   *
   * @throws {StorageFileNotFoundError} if `from` does not exist.
   */
  move(from: string, to: string): Promise<void>;

  // -------------------------------------------------------------------------
  // URL generation
  // -------------------------------------------------------------------------

  /**
   * Return a publicly accessible URL for `path`.
   * For local drivers this may require the server to serve the files.
   *
   * @throws {StorageError} if URL generation is not supported.
   */
  url(path: string): string;

  /**
   * Generate a time-limited signed URL for `path`.
   *
   * @param path    Relative file path.
   * @param options Expiry and method options.
   * @throws {StorageError} if signed URLs are not supported by this driver.
   */
  signedUrl(path: string, options: SignedUrlOptions): Promise<string>;

  // -------------------------------------------------------------------------
  // Listing
  // -------------------------------------------------------------------------

  /**
   * List files under `prefix` (or the root if omitted).
   *
   * @param prefix  Optional path prefix to scope the listing.
   * @param options Pagination and filtering options.
   */
  list(prefix?: string, options?: ListOptions): Promise<ListResult>;

  // -------------------------------------------------------------------------
  // Metadata
  // -------------------------------------------------------------------------

  /**
   * Return metadata (size, MIME type, timestamps, etc.) for the file at `path`.
   *
   * @throws {StorageFileNotFoundError} if the file does not exist.
   */
  metadata(path: string): Promise<FileMetadata>;

  // -------------------------------------------------------------------------
  // Streaming
  // -------------------------------------------------------------------------

  /**
   * Create a readable stream for the file at `path`.
   *
   * @throws {StorageFileNotFoundError} if the file does not exist.
   */
  createReadStream(path: string): Readable;

  /**
   * Create a writable stream that stores data to `path`.
   * The file is finalised when the stream is closed.
   */
  createWriteStream(path: string): Writable;
}

// ---------------------------------------------------------------------------
// Storage errors
// ---------------------------------------------------------------------------

/**
 * Base error for all storage-related failures.
 */
export class StorageError extends Error {
  readonly code: string;

  constructor(message: string, code = 'STORAGE_ERROR') {
    super(message);
    this.name = 'StorageError';
    this.code = code;

    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

/**
 * Raised when a file cannot be found at the given path.
 */
export class StorageFileNotFoundError extends StorageError {
  readonly path: string;

  constructor(path: string) {
    super(`File not found: ${path}`, 'STORAGE_FILE_NOT_FOUND');
    this.name = 'StorageFileNotFoundError';
    this.path = path;
  }
}

/**
 * Raised when a storage driver is not configured or cannot be resolved.
 */
export class StorageDriverNotFoundError extends StorageError {
  readonly diskName: string;

  constructor(diskName: string) {
    super(`Storage disk '${diskName}' is not configured`, 'STORAGE_DRIVER_NOT_FOUND');
    this.name = 'StorageDriverNotFoundError';
    this.diskName = diskName;
  }
}

/**
 * Raised when an operation is not supported by a particular driver.
 */
export class StorageOperationNotSupportedError extends StorageError {
  readonly operation: string;

  constructor(operation: string, driverName: string) {
    super(
      `Operation '${operation}' is not supported by the '${driverName}' driver`,
      'STORAGE_OPERATION_NOT_SUPPORTED',
    );
    this.name = 'StorageOperationNotSupportedError';
    this.operation = operation;
  }
}

/**
 * Raised when file size exceeds configured limits.
 */
export class StorageFileTooLargeError extends StorageError {
  readonly sizeBytes: number;
  readonly limitBytes: number;

  constructor(sizeBytes: number, limitBytes: number) {
    super(
      `File size ${sizeBytes} bytes exceeds limit of ${limitBytes} bytes`,
      'STORAGE_FILE_TOO_LARGE',
    );
    this.name = 'StorageFileTooLargeError';
    this.sizeBytes = sizeBytes;
    this.limitBytes = limitBytes;
  }
}

/**
 * Raised when a file's MIME type is not in the allowed list.
 */
export class StorageMimeTypeNotAllowedError extends StorageError {
  readonly mimeType: string;
  readonly allowedTypes: string[];

  constructor(mimeType: string, allowedTypes: string[]) {
    super(
      `MIME type '${mimeType}' is not allowed. Allowed types: ${allowedTypes.join(', ')}`,
      'STORAGE_MIME_TYPE_NOT_ALLOWED',
    );
    this.name = 'StorageMimeTypeNotAllowedError';
    this.mimeType = mimeType;
    this.allowedTypes = allowedTypes;
  }
}
