/**
 * @stardust/storage - S3-Compatible Driver
 *
 * Defines the S3Driver interface and a MockS3Driver that simulates
 * S3 behaviour using an in-memory store. The real AWS SDK integration
 * is intentionally left as an interface contract so it can be swapped
 * in without changing callers.
 */

import crypto from 'node:crypto';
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
  S3DiskConfig,
} from '../types.js';

// ---------------------------------------------------------------------------
// S3 operation interfaces (AWS SDK-compatible contracts)
// ---------------------------------------------------------------------------

/** Parameters for a PutObject operation. */
export interface S3PutObjectParams {
  Bucket: string;
  Key: string;
  Body: Buffer | Uint8Array | string;
  ContentType?: string;
  Metadata?: Record<string, string>;
  CacheControl?: string;
  ContentDisposition?: string;
  ACL?: 'private' | 'public-read' | 'public-read-write';
}

/** Parameters for a GetObject operation. */
export interface S3GetObjectParams {
  Bucket: string;
  Key: string;
  Range?: string;
}

/** Parameters for a DeleteObject operation. */
export interface S3DeleteObjectParams {
  Bucket: string;
  Key: string;
}

/** Parameters for a CopyObject operation. */
export interface S3CopyObjectParams {
  Bucket: string;
  CopySource: string;
  Key: string;
}

/** Parameters for a ListObjectsV2 operation. */
export interface S3ListObjectsV2Params {
  Bucket: string;
  Prefix?: string;
  MaxKeys?: number;
  ContinuationToken?: string;
  Delimiter?: string;
}

/** Parameters for a HeadObject operation. */
export interface S3HeadObjectParams {
  Bucket: string;
  Key: string;
}

/** Result of a ListObjectsV2 operation. */
export interface S3ListObjectsV2Result {
  Contents?: Array<{
    Key: string;
    Size: number;
    LastModified: Date;
    ETag?: string;
  }>;
  CommonPrefixes?: Array<{ Prefix: string }>;
  NextContinuationToken?: string;
  IsTruncated?: boolean;
}

/** Result of a HeadObject operation. */
export interface S3HeadObjectResult {
  ContentLength?: number;
  ContentType?: string;
  LastModified?: Date;
  Metadata?: Record<string, string>;
  ETag?: string;
}

/** Multipart upload initiation result. */
export interface S3CreateMultipartUploadResult {
  UploadId: string;
}

/** Parameters for uploading a part. */
export interface S3UploadPartParams {
  Bucket: string;
  Key: string;
  UploadId: string;
  PartNumber: number;
  Body: Buffer | Uint8Array;
}

/** Result of uploading a part. */
export interface S3UploadPartResult {
  ETag: string;
}

/** Parameters for completing a multipart upload. */
export interface S3CompleteMultipartUploadParams {
  Bucket: string;
  Key: string;
  UploadId: string;
  MultipartUpload: {
    Parts: Array<{ PartNumber: number; ETag: string }>;
  };
}

/** Parameters for aborting a multipart upload. */
export interface S3AbortMultipartUploadParams {
  Bucket: string;
  Key: string;
  UploadId: string;
}

/** Parameters for generating a presigned URL. */
export interface S3GetSignedUrlParams {
  Bucket: string;
  Key: string;
  Expires: number;
  ContentType?: string;
  ResponseContentDisposition?: string;
}

/**
 * Minimal S3 client interface — implement this with the real `@aws-sdk/client-s3`
 * or use `MockS3Client` below for tests.
 */
export interface IS3Client {
  putObject(params: S3PutObjectParams): Promise<void>;
  getObject(params: S3GetObjectParams): Promise<Buffer>;
  deleteObject(params: S3DeleteObjectParams): Promise<void>;
  copyObject(params: S3CopyObjectParams): Promise<void>;
  listObjectsV2(params: S3ListObjectsV2Params): Promise<S3ListObjectsV2Result>;
  headObject(params: S3HeadObjectParams): Promise<S3HeadObjectResult>;
  createMultipartUpload(bucket: string, key: string): Promise<S3CreateMultipartUploadResult>;
  uploadPart(params: S3UploadPartParams): Promise<S3UploadPartResult>;
  completeMultipartUpload(params: S3CompleteMultipartUploadParams): Promise<void>;
  abortMultipartUpload(params: S3AbortMultipartUploadParams): Promise<void>;
  getSignedUrl(operation: 'getObject' | 'putObject', params: S3GetSignedUrlParams): Promise<string>;
}

// ---------------------------------------------------------------------------
// MockS3Client — in-memory simulation
// ---------------------------------------------------------------------------

interface MockS3Object {
  data: Buffer;
  contentType: string;
  metadata?: Record<string, string>;
  lastModified: Date;
  etag: string;
}

interface MockMultipartUpload {
  bucket: string;
  key: string;
  parts: Map<number, { data: Buffer; etag: string }>;
}

/**
 * In-memory mock of an S3 client. Suitable for testing S3Driver without
 * real AWS credentials.
 */
export class MockS3Client implements IS3Client {
  private readonly objects = new Map<string, MockS3Object>();
  private readonly uploads = new Map<string, MockMultipartUpload>();

  private objectKey(bucket: string, key: string): string {
    return `${bucket}/${key}`;
  }

  async putObject(params: S3PutObjectParams): Promise<void> {
    const buf = Buffer.isBuffer(params.Body)
      ? params.Body
      : params.Body instanceof Uint8Array
      ? Buffer.from(params.Body)
      : Buffer.from(params.Body as string, 'utf8');

    const etag = `"${crypto.createHash('md5').update(buf).digest('hex')}"`;

    this.objects.set(this.objectKey(params.Bucket, params.Key), {
      data: buf,
      contentType: params.ContentType ?? 'application/octet-stream',
      metadata: params.Metadata,
      lastModified: new Date(),
      etag,
    });
  }

  async getObject(params: S3GetObjectParams): Promise<Buffer> {
    const obj = this.objects.get(this.objectKey(params.Bucket, params.Key));
    if (!obj) throw new StorageFileNotFoundError(params.Key);

    if (params.Range) {
      // Support byte-range: "bytes=start-end"
      const match = params.Range.match(/bytes=(\d+)-(\d*)/);
      if (match) {
        const start = parseInt(match[1], 10);
        const end = match[2] ? parseInt(match[2], 10) : obj.data.length - 1;
        return obj.data.slice(start, end + 1);
      }
    }
    return Buffer.from(obj.data);
  }

  async deleteObject(params: S3DeleteObjectParams): Promise<void> {
    const key = this.objectKey(params.Bucket, params.Key);
    if (!this.objects.has(key)) throw new StorageFileNotFoundError(params.Key);
    this.objects.delete(key);
  }

  async copyObject(params: S3CopyObjectParams): Promise<void> {
    // CopySource format: "bucket/key"
    const sourceKey = params.CopySource.startsWith('/') ? params.CopySource.slice(1) : params.CopySource;
    const srcObj = this.objects.get(sourceKey);
    if (!srcObj) throw new StorageFileNotFoundError(params.CopySource);

    const destKey = this.objectKey(params.Bucket, params.Key);
    this.objects.set(destKey, {
      ...srcObj,
      data: Buffer.from(srcObj.data),
      lastModified: new Date(),
    });
  }

  async listObjectsV2(params: S3ListObjectsV2Params): Promise<S3ListObjectsV2Result> {
    const prefix = params.Prefix ?? '';
    const maxKeys = params.MaxKeys ?? 1000;
    const delimiter = params.Delimiter ?? '';

    const allKeys = Array.from(this.objects.keys())
      .filter((k) => k.startsWith(`${params.Bucket}/`))
      .map((k) => k.slice(params.Bucket.length + 1))
      .filter((k) => k.startsWith(prefix));

    const contents: S3ListObjectsV2Result['Contents'] = [];
    const commonPrefixes = new Set<string>();

    for (const key of allKeys) {
      if (contents.length >= maxKeys) break;

      if (delimiter) {
        const afterPrefix = key.slice(prefix.length);
        const delimIdx = afterPrefix.indexOf(delimiter);
        if (delimIdx >= 0) {
          commonPrefixes.add(prefix + afterPrefix.slice(0, delimIdx + 1));
          continue;
        }
      }

      const obj = this.objects.get(`${params.Bucket}/${key}`)!;
      contents.push({
        Key: key,
        Size: obj.data.length,
        LastModified: obj.lastModified,
        ETag: obj.etag,
      });
    }

    return {
      Contents: contents,
      CommonPrefixes: delimiter
        ? Array.from(commonPrefixes).map((p) => ({ Prefix: p }))
        : undefined,
      IsTruncated: false,
    };
  }

  async headObject(params: S3HeadObjectParams): Promise<S3HeadObjectResult> {
    const obj = this.objects.get(this.objectKey(params.Bucket, params.Key));
    if (!obj) throw new StorageFileNotFoundError(params.Key);
    return {
      ContentLength: obj.data.length,
      ContentType: obj.contentType,
      LastModified: obj.lastModified,
      Metadata: obj.metadata,
      ETag: obj.etag,
    };
  }

  async createMultipartUpload(bucket: string, key: string): Promise<S3CreateMultipartUploadResult> {
    const uploadId = crypto.randomUUID();
    this.uploads.set(uploadId, { bucket, key, parts: new Map() });
    return { UploadId: uploadId };
  }

  async uploadPart(params: S3UploadPartParams): Promise<S3UploadPartResult> {
    const upload = this.uploads.get(params.UploadId);
    if (!upload) throw new StorageError(`Multipart upload ${params.UploadId} not found`, 'STORAGE_MULTIPART_NOT_FOUND');

    const buf = Buffer.isBuffer(params.Body) ? params.Body : Buffer.from(params.Body);
    const etag = `"${crypto.createHash('md5').update(buf).digest('hex')}"`;
    upload.parts.set(params.PartNumber, { data: buf, etag });
    return { ETag: etag };
  }

  async completeMultipartUpload(params: S3CompleteMultipartUploadParams): Promise<void> {
    const upload = this.uploads.get(params.UploadId);
    if (!upload) throw new StorageError(`Multipart upload ${params.UploadId} not found`, 'STORAGE_MULTIPART_NOT_FOUND');

    const sortedParts = params.MultipartUpload.Parts
      .sort((a, b) => a.PartNumber - b.PartNumber)
      .map((p) => upload.parts.get(p.PartNumber)?.data)
      .filter((d): d is Buffer => d !== undefined);

    const combined = Buffer.concat(sortedParts);
    const etag = `"${crypto.createHash('md5').update(combined).digest('hex')}-${params.MultipartUpload.Parts.length}"`;

    this.objects.set(this.objectKey(upload.bucket, upload.key), {
      data: combined,
      contentType: 'application/octet-stream',
      lastModified: new Date(),
      etag,
    });

    this.uploads.delete(params.UploadId);
  }

  async abortMultipartUpload(params: S3AbortMultipartUploadParams): Promise<void> {
    this.uploads.delete(params.UploadId);
  }

  async getSignedUrl(
    operation: 'getObject' | 'putObject',
    params: S3GetSignedUrlParams,
  ): Promise<string> {
    const expiry = Math.floor(Date.now() / 1000) + params.Expires;
    const sig = crypto
      .createHash('sha256')
      .update(`${operation}:${params.Bucket}:${params.Key}:${expiry}`)
      .digest('hex')
      .slice(0, 16);
    return `https://${params.Bucket}.s3.amazonaws.com/${params.Key}?X-Amz-Expires=${params.Expires}&X-Amz-Signature=${sig}`;
  }

  /** Total number of objects currently in the mock store. */
  get objectCount(): number {
    return this.objects.size;
  }

  /** Clear all stored objects (test teardown). */
  clear(): void {
    this.objects.clear();
    this.uploads.clear();
  }
}

// ---------------------------------------------------------------------------
// S3Driver
// ---------------------------------------------------------------------------

/** Minimum part size for multipart uploads: 5 MB. */
const MIN_MULTIPART_PART_SIZE = 5 * 1024 * 1024;

/**
 * StorageDriver backed by an S3-compatible object store.
 *
 * Accepts any `IS3Client` implementation — pass `MockS3Client` in tests
 * and a real AWS SDK-backed client in production.
 */
export class S3Driver implements StorageDriver {
  private readonly client: IS3Client;
  private readonly bucket: string;
  private readonly prefix: string;
  private readonly publicBaseUrl: string;
  private readonly region: string;

  constructor(config: S3DiskConfig, client?: IS3Client) {
    this.bucket = config.bucket;
    this.region = config.region;
    this.prefix = config.prefix?.replace(/^\/+|\/+$/g, '') ?? '';
    this.publicBaseUrl =
      config.publicBaseUrl?.replace(/\/$/, '') ??
      `https://${config.bucket}.s3.${config.region}.amazonaws.com`;
    this.client = client ?? new MockS3Client();
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  private fullKey(filePath: string): string {
    const normalised = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
    return this.prefix ? `${this.prefix}/${normalised}` : normalised;
  }

  private stripPrefix(key: string): string {
    if (this.prefix && key.startsWith(this.prefix + '/')) {
      return key.slice(this.prefix.length + 1);
    }
    return key;
  }

  private mimeFromPath(filePath: string): string {
    const ext = filePath.split('.').pop()?.toLowerCase() ?? '';
    const map: Record<string, string> = {
      txt: 'text/plain', html: 'text/html', css: 'text/css',
      js: 'application/javascript', json: 'application/json',
      png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
      gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
      pdf: 'application/pdf', zip: 'application/zip',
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
    const key = this.fullKey(filePath);
    const buf = Buffer.isBuffer(content)
      ? content
      : content instanceof Uint8Array
      ? Buffer.from(content)
      : Buffer.from(content, 'utf8');

    // Use multipart upload for large files (> 5 MB)
    if (buf.length > MIN_MULTIPART_PART_SIZE) {
      await this.multipartUpload(key, buf, options);
    } else {
      await this.client.putObject({
        Bucket: this.bucket,
        Key: key,
        Body: buf,
        ContentType: options?.contentType ?? this.mimeFromPath(filePath),
        Metadata: options?.metadata,
        CacheControl: options?.cacheControl,
        ContentDisposition: options?.contentDisposition,
        ACL: options?.isPublic ? 'public-read' : 'private',
      });
    }

    return filePath;
  }

  private async multipartUpload(
    key: string,
    buf: Buffer,
    options?: PutOptions,
  ): Promise<void> {
    const { UploadId } = await this.client.createMultipartUpload(this.bucket, key);
    const partSize = MIN_MULTIPART_PART_SIZE;
    const parts: Array<{ PartNumber: number; ETag: string }> = [];

    try {
      let partNumber = 1;
      for (let offset = 0; offset < buf.length; offset += partSize) {
        const chunk = buf.slice(offset, offset + partSize);
        const { ETag } = await this.client.uploadPart({
          Bucket: this.bucket,
          Key: key,
          UploadId,
          PartNumber: partNumber,
          Body: chunk,
        });
        parts.push({ PartNumber: partNumber, ETag });
        partNumber++;
      }

      await this.client.completeMultipartUpload({
        Bucket: this.bucket,
        Key: key,
        UploadId,
        MultipartUpload: { Parts: parts },
      });
    } catch (err) {
      await this.client.abortMultipartUpload({ Bucket: this.bucket, Key: key, UploadId });
      throw err;
    }
  }

  async append(filePath: string, content: string | Buffer): Promise<void> {
    // S3 does not natively support append; emulate by downloading, concat, re-upload
    let existing: Buffer;
    try {
      existing = await this.get(filePath);
    } catch {
      existing = Buffer.alloc(0);
    }
    const chunk = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const combined = Buffer.concat([existing, chunk]);
    await this.put(filePath, combined);
  }

  // -------------------------------------------------------------------------
  // Read operations
  // -------------------------------------------------------------------------

  async get(filePath: string): Promise<Buffer> {
    try {
      return await this.client.getObject({
        Bucket: this.bucket,
        Key: this.fullKey(filePath),
      });
    } catch (err) {
      if (err instanceof StorageFileNotFoundError) throw err;
      throw new StorageError(
        `Failed to get '${filePath}': ${(err as Error).message}`,
        'STORAGE_READ_ERROR',
      );
    }
  }

  async getAsString(filePath: string): Promise<string> {
    const buf = await this.get(filePath);
    return buf.toString('utf8');
  }

  // -------------------------------------------------------------------------
  // Existence / deletion
  // -------------------------------------------------------------------------

  async exists(filePath: string): Promise<boolean> {
    try {
      await this.client.headObject({ Bucket: this.bucket, Key: this.fullKey(filePath) });
      return true;
    } catch {
      return false;
    }
  }

  async delete(filePath: string): Promise<void> {
    try {
      await this.client.deleteObject({ Bucket: this.bucket, Key: this.fullKey(filePath) });
    } catch (err) {
      if (err instanceof StorageFileNotFoundError) throw err;
      throw new StorageError(
        `Failed to delete '${filePath}': ${(err as Error).message}`,
        'STORAGE_DELETE_ERROR',
      );
    }
  }

  async deleteMany(prefix: string): Promise<number> {
    const result = await this.list(prefix, { limit: 10000 });
    let count = 0;
    for (const entry of result.entries) {
      if (!entry.isDirectory) {
        try {
          await this.delete(entry.path);
          count++;
        } catch {
          // Continue deleting others
        }
      }
    }
    return count;
  }

  // -------------------------------------------------------------------------
  // Copy / move
  // -------------------------------------------------------------------------

  async copy(from: string, to: string): Promise<void> {
    const fromKey = this.fullKey(from);
    const toKey = this.fullKey(to);
    try {
      await this.client.copyObject({
        Bucket: this.bucket,
        CopySource: `${this.bucket}/${fromKey}`,
        Key: toKey,
      });
    } catch (err) {
      if (err instanceof StorageFileNotFoundError) throw err;
      throw new StorageError(
        `Failed to copy '${from}' to '${to}': ${(err as Error).message}`,
        'STORAGE_COPY_ERROR',
      );
    }
  }

  async move(from: string, to: string): Promise<void> {
    await this.copy(from, to);
    await this.delete(from);
  }

  // -------------------------------------------------------------------------
  // URL generation
  // -------------------------------------------------------------------------

  url(filePath: string): string {
    const key = this.fullKey(filePath);
    return `${this.publicBaseUrl}/${key}`;
  }

  async signedUrl(filePath: string, options: SignedUrlOptions): Promise<string> {
    const key = this.fullKey(filePath);
    const op = options.method === 'PUT' ? 'putObject' : 'getObject';
    return this.client.getSignedUrl(op, {
      Bucket: this.bucket,
      Key: key,
      Expires: options.expiresIn,
      ContentType: options.contentType,
    });
  }

  // -------------------------------------------------------------------------
  // Listing
  // -------------------------------------------------------------------------

  async list(prefix = '', options: ListOptions = {}): Promise<ListResult> {
    const fullPrefix = prefix ? this.fullKey(prefix) + '/' : (this.prefix ? this.prefix + '/' : '');
    const delimiter = options.recursive === false ? '/' : undefined;

    const result = await this.client.listObjectsV2({
      Bucket: this.bucket,
      Prefix: fullPrefix || undefined,
      MaxKeys: options.limit,
      ContinuationToken: options.cursor,
      Delimiter: delimiter,
    });

    const entries: FileEntry[] = [];

    for (const obj of result.Contents ?? []) {
      const relPath = this.stripPrefix(obj.Key);
      if (options.pattern && !matchGlob(options.pattern, relPath)) continue;
      entries.push({
        path: relPath,
        name: obj.Key.split('/').pop() ?? obj.Key,
        size: obj.Size,
        isDirectory: false,
        lastModified: obj.LastModified,
      });
    }

    for (const cp of result.CommonPrefixes ?? []) {
      const relPath = this.stripPrefix(cp.Prefix.replace(/\/$/, ''));
      entries.push({
        path: relPath + '/',
        name: relPath.split('/').pop() ?? relPath,
        size: -1,
        isDirectory: true,
      });
    }

    return {
      entries,
      nextCursor: result.NextContinuationToken,
      hasMore: result.IsTruncated ?? false,
    };
  }

  // -------------------------------------------------------------------------
  // Metadata
  // -------------------------------------------------------------------------

  async metadata(filePath: string): Promise<FileMetadata> {
    try {
      const head = await this.client.headObject({
        Bucket: this.bucket,
        Key: this.fullKey(filePath),
      });
      return {
        path: filePath,
        size: head.ContentLength ?? 0,
        mimeType: head.ContentType ?? 'application/octet-stream',
        lastModified: head.LastModified ?? new Date(),
        metadata: head.Metadata,
        etag: head.ETag,
      };
    } catch (err) {
      if (err instanceof StorageFileNotFoundError) throw err;
      throw new StorageError(
        `Failed to get metadata for '${filePath}': ${(err as Error).message}`,
        'STORAGE_STAT_ERROR',
      );
    }
  }

  // -------------------------------------------------------------------------
  // Streaming
  // -------------------------------------------------------------------------

  createReadStream(filePath: string): Readable {
    const pt = new PassThrough();
    this.get(filePath)
      .then((buf) => {
        pt.end(buf);
      })
      .catch((err) => {
        pt.destroy(err instanceof Error ? err : new Error(String(err)));
      });
    return pt;
  }

  createWriteStream(filePath: string): Writable {
    const chunks: Buffer[] = [];
    const pt = new PassThrough();

    pt.on('data', (chunk: Buffer) =>
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)),
    );
    pt.on('finish', () => {
      const buf = Buffer.concat(chunks);
      this.put(filePath, buf).catch(() => undefined);
    });

    return pt;
  }
}

// ---------------------------------------------------------------------------
// Glob matcher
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
