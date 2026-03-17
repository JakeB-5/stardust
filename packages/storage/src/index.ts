/**
 * @stardust/storage - Public API
 *
 * File storage abstraction supporting local filesystem, S3-compatible
 * object stores, and in-memory (test) backends.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export type {
  PutOptions,
  SignedUrlOptions,
  ListOptions,
  ListResult,
  FileMetadata,
  FileEntry,
  UploadedFile,
  UploadOptions,
  UploadProgress,
  LocalDiskConfig,
  S3DiskConfig,
  MemoryDiskConfig,
  DiskConfig,
  StorageConfig,
  ImageDimensions,
  ImageInfo,
  Readable,
  Writable,
} from './types.js';

// ---------------------------------------------------------------------------
// Driver interface & errors
// ---------------------------------------------------------------------------
export type { StorageDriver } from './driver.js';
export {
  StorageError,
  StorageFileNotFoundError,
  StorageDriverNotFoundError,
  StorageOperationNotSupportedError,
  StorageFileTooLargeError,
  StorageMimeTypeNotAllowedError,
} from './driver.js';

// ---------------------------------------------------------------------------
// Drivers
// ---------------------------------------------------------------------------
export { LocalDriver } from './drivers/local.js';
export { MemoryDriver } from './drivers/memory.js';
export {
  S3Driver,
  MockS3Client,
} from './drivers/s3.js';
export type {
  IS3Client,
  S3PutObjectParams,
  S3GetObjectParams,
  S3DeleteObjectParams,
  S3CopyObjectParams,
  S3ListObjectsV2Params,
  S3HeadObjectParams,
  S3ListObjectsV2Result,
  S3HeadObjectResult,
  S3CreateMultipartUploadResult,
  S3UploadPartParams,
  S3UploadPartResult,
  S3CompleteMultipartUploadParams,
  S3AbortMultipartUploadParams,
  S3GetSignedUrlParams,
} from './drivers/s3.js';

// ---------------------------------------------------------------------------
// StorageFile
// ---------------------------------------------------------------------------
export { StorageFile } from './file.js';

// ---------------------------------------------------------------------------
// StorageManager
// ---------------------------------------------------------------------------
export { StorageManager, createDefaultStorageManager } from './storage.js';

// ---------------------------------------------------------------------------
// Upload handling
// ---------------------------------------------------------------------------
export { UploadHandler, extractBoundary, buildMultipartBody } from './upload.js';

// ---------------------------------------------------------------------------
// Image utilities
// ---------------------------------------------------------------------------
export { ImageProcessor } from './image.js';
