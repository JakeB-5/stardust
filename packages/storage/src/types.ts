/**
 * @stardust/storage - Shared Types
 *
 * Core type definitions for the storage abstraction layer.
 */

import type { Readable, Writable } from 'node:stream';

// ---------------------------------------------------------------------------
// Storage options
// ---------------------------------------------------------------------------

/** Options for putting a file into storage. */
export interface PutOptions {
  /** Override the detected MIME type. */
  contentType?: string;
  /** Arbitrary key-value metadata to attach to the object. */
  metadata?: Record<string, string>;
  /** Cache-Control header value for public-facing storage. */
  cacheControl?: string;
  /** Content-Disposition header value. */
  contentDisposition?: string;
  /** Whether the file should be publicly accessible. */
  isPublic?: boolean;
}

/** Options for generating a signed URL. */
export interface SignedUrlOptions {
  /** Expiry in seconds from now. */
  expiresIn: number;
  /** HTTP method the URL should be valid for. Default is GET. */
  method?: 'GET' | 'PUT' | 'DELETE';
  /** Content-Type to enforce for PUT signed URLs. */
  contentType?: string;
}

/** Options for listing files. */
export interface ListOptions {
  /** Maximum number of items to return. */
  limit?: number;
  /** Pagination cursor (driver-specific). */
  cursor?: string;
  /** Only include files matching this glob-style pattern. */
  pattern?: string;
  /** Whether to list recursively. Default true. */
  recursive?: boolean;
}

// ---------------------------------------------------------------------------
// File metadata
// ---------------------------------------------------------------------------

/** Metadata describing a stored file. */
export interface FileMetadata {
  /** Relative path/key within the storage disk. */
  path: string;
  /** File size in bytes. */
  size: number;
  /** MIME type of the file. */
  mimeType: string;
  /** Last modification timestamp. */
  lastModified: Date;
  /** Arbitrary driver-specific metadata. */
  metadata?: Record<string, string>;
  /** ETag / content hash (if available). */
  etag?: string;
}

/** Lightweight entry returned from list operations. */
export interface FileEntry {
  /** Relative path/key within the disk. */
  path: string;
  /** File name only (without directory). */
  name: string;
  /** Size in bytes (-1 if unknown). */
  size: number;
  /** Whether this entry is a directory/prefix. */
  isDirectory: boolean;
  /** Last modification timestamp (if available). */
  lastModified?: Date;
}

/** Result of a paginated list operation. */
export interface ListResult {
  /** Entries returned in this page. */
  entries: FileEntry[];
  /** Cursor to fetch the next page (undefined when exhausted). */
  nextCursor?: string;
  /** Whether there are more items beyond this page. */
  hasMore: boolean;
}

// ---------------------------------------------------------------------------
// Upload types
// ---------------------------------------------------------------------------

/** Represents a single parsed uploaded file. */
export interface UploadedFile {
  /** Original filename supplied by the client. */
  originalName: string;
  /** Sanitized and unique filename used for storage. */
  storedName: string;
  /** Relative storage path after the upload was saved. */
  path: string;
  /** File size in bytes. */
  size: number;
  /** Detected MIME type. */
  mimeType: string;
  /** Raw file bytes. */
  buffer: Buffer;
}

/** Options for UploadHandler. */
export interface UploadOptions {
  /** Maximum allowed file size in bytes. Default: 10 MB. */
  maxFileSize?: number;
  /** Allowed MIME types. If empty, all types are allowed. */
  allowedMimeTypes?: string[];
  /** Field names to accept. If empty, all fields are processed. */
  allowedFields?: string[];
  /** Maximum number of files per request. Default: 10. */
  maxFiles?: number;
  /** Directory prefix to store uploads under. Default: 'uploads'. */
  storagePrefix?: string;
  /** If true, the original filename is preserved (sanitized). Default: false. */
  preserveFilename?: boolean;
}

/** Progress event during an upload. */
export interface UploadProgress {
  /** Total bytes received so far. */
  bytesReceived: number;
  /** Total expected bytes (if known). */
  totalBytes?: number;
  /** Number of files completed so far. */
  filesCompleted: number;
}

// ---------------------------------------------------------------------------
// Driver configuration
// ---------------------------------------------------------------------------

/** Configuration for a local filesystem disk. */
export interface LocalDiskConfig {
  driver: 'local';
  /** Absolute path to the root directory. */
  root: string;
  /** Base URL used to generate public URLs (e.g. 'http://localhost:3000/files'). */
  baseUrl?: string;
  /** File permissions for created files (octal). Default: 0o644. */
  filePermissions?: number;
  /** Directory permissions for created directories (octal). Default: 0o755. */
  dirPermissions?: number;
}

/** Configuration for an S3-compatible disk. */
export interface S3DiskConfig {
  driver: 's3';
  /** S3 bucket name. */
  bucket: string;
  /** AWS region. */
  region: string;
  /** AWS access key ID. */
  accessKeyId?: string;
  /** AWS secret access key. */
  secretAccessKey?: string;
  /** Custom endpoint URL (for S3-compatible services like MinIO). */
  endpoint?: string;
  /** Path prefix within the bucket. */
  prefix?: string;
  /** Whether to use path-style addressing. Default: false. */
  forcePathStyle?: boolean;
  /** Base URL override for public file URLs. */
  publicBaseUrl?: string;
}

/** Configuration for an in-memory disk (testing). */
export interface MemoryDiskConfig {
  driver: 'memory';
  /** Simulated latency in milliseconds. Default: 0. */
  latencyMs?: number;
  /** Base URL for generated URLs. Default: 'memory://'. */
  baseUrl?: string;
}

/** Union of all disk configuration shapes. */
export type DiskConfig = LocalDiskConfig | S3DiskConfig | MemoryDiskConfig;

/** Top-level StorageManager configuration. */
export interface StorageConfig {
  /** Name of the default disk. */
  default: string;
  /** Map of disk name → disk configuration. */
  disks: Record<string, DiskConfig>;
}

// ---------------------------------------------------------------------------
// Image types
// ---------------------------------------------------------------------------

/** Basic dimensions of an image. */
export interface ImageDimensions {
  width: number;
  height: number;
}

/** Result of image analysis (no external dependency). */
export interface ImageInfo {
  width: number;
  height: number;
  mimeType: string;
  format: 'png' | 'jpeg' | 'gif' | 'webp' | 'bmp' | 'ico' | 'unknown';
  /** Estimated file size in bytes. */
  size: number;
}

// ---------------------------------------------------------------------------
// Stream helper types
// ---------------------------------------------------------------------------

export type { Readable, Writable };
