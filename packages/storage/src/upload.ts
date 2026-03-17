/**
 * @stardust/storage - UploadHandler
 *
 * Parses multipart/form-data request bodies, enforces size and MIME-type
 * limits, sanitises filenames, and stores each file via a StorageDriver.
 */

import crypto from 'node:crypto';
import path from 'node:path';
import type { StorageDriver } from './driver.js';
import {
  StorageFileTooLargeError,
  StorageMimeTypeNotAllowedError,
} from './driver.js';
import type {
  UploadedFile,
  UploadOptions,
  UploadProgress,
} from './types.js';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
const DEFAULT_MAX_FILES = 10;
const DEFAULT_STORAGE_PREFIX = 'uploads';

// ---------------------------------------------------------------------------
// Multipart parser
// ---------------------------------------------------------------------------

/** A single part parsed from a multipart/form-data body. */
interface MultipartPart {
  name: string;
  filename?: string;
  contentType: string;
  data: Buffer;
}

/**
 * Parse a raw multipart/form-data body buffer.
 *
 * @param body        Raw request body as a Buffer.
 * @param boundary    Boundary string extracted from the Content-Type header.
 * @returns           Array of parsed parts.
 */
function parseMultipart(body: Buffer, boundary: string): MultipartPart[] {
  const parts: MultipartPart[] = [];
  const boundaryBuf = Buffer.from(`--${boundary}`);
  const finalBoundaryBuf = Buffer.from(`--${boundary}--`);
  const CRLF = Buffer.from('\r\n');
  const CRLFCRLF = Buffer.from('\r\n\r\n');

  let offset = 0;

  // Find the first boundary
  offset = indexOf(body, boundaryBuf, offset);
  if (offset === -1) return parts;
  offset += boundaryBuf.length;

  while (offset < body.length) {
    // Skip CRLF after boundary
    if (body.slice(offset, offset + 2).equals(CRLF)) {
      offset += 2;
    } else if (body.slice(offset, offset + 2).equals(Buffer.from('--'))) {
      // Final boundary reached
      break;
    } else {
      break;
    }

    // Find the end of headers (CRLFCRLF)
    const headerEnd = indexOf(body, CRLFCRLF, offset);
    if (headerEnd === -1) break;

    const headerSection = body.slice(offset, headerEnd).toString('utf8');
    offset = headerEnd + CRLFCRLF.length;

    // Parse headers
    const headers: Record<string, string> = {};
    for (const line of headerSection.split('\r\n')) {
      const colonIdx = line.indexOf(':');
      if (colonIdx >= 0) {
        const key = line.slice(0, colonIdx).trim().toLowerCase();
        const value = line.slice(colonIdx + 1).trim();
        headers[key] = value;
      }
    }

    // Parse Content-Disposition
    const disposition = headers['content-disposition'] ?? '';
    const nameMatch = disposition.match(/name="([^"]*)"/);
    const filenameMatch = disposition.match(/filename="([^"]*)"/);
    const partName = nameMatch?.[1] ?? '';
    const filename = filenameMatch?.[1];

    const contentType = headers['content-type'] ?? 'application/octet-stream';

    // Find next boundary
    const nextBoundary = indexOf(body, boundaryBuf, offset);
    if (nextBoundary === -1) break;

    // Part data ends 2 bytes before next boundary (CRLF)
    const dataEnd = nextBoundary - 2;
    const data = body.slice(offset, dataEnd);
    offset = nextBoundary + boundaryBuf.length;

    parts.push({ name: partName, filename, contentType, data });
  }

  return parts;
}

/** Buffer.indexOf equivalent for sub-buffer search. */
function indexOf(haystack: Buffer, needle: Buffer, fromIndex = 0): number {
  for (let i = fromIndex; i <= haystack.length - needle.length; i++) {
    let found = true;
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) {
        found = false;
        break;
      }
    }
    if (found) return i;
  }
  return -1;
}

// ---------------------------------------------------------------------------
// Filename utilities
// ---------------------------------------------------------------------------

/**
 * Remove dangerous characters from a filename.
 * Keeps alphanumeric, dash, underscore, and dots. Collapses whitespace.
 */
function sanitiseFilename(filename: string): string {
  // Replace path separators and null bytes
  let safe = filename.replace(/[/\\?%*:|"<>\x00-\x1f]/g, '_');
  // Collapse multiple underscores/spaces
  safe = safe.replace(/\s+/g, '_').replace(/_+/g, '_');
  // Remove leading/trailing dots and underscores
  safe = safe.replace(/^[._]+|[._]+$/g, '');
  // Truncate to 255 characters (filesystem limit)
  if (safe.length > 255) safe = safe.slice(0, 255);
  return safe || 'file';
}

/**
 * Generate a unique filename using a UUID prefix.
 * If `preserveOriginal` is true the sanitised original name is appended.
 */
function generateFilename(
  originalName: string,
  preserveOriginal: boolean,
): string {
  const uuid = crypto.randomUUID().replace(/-/g, '');
  const ext = path.extname(originalName).toLowerCase();
  if (preserveOriginal) {
    const base = path.basename(originalName, ext);
    const sanitisedBase = sanitiseFilename(base);
    return `${uuid}-${sanitisedBase}${ext}`;
  }
  return `${uuid}${ext}`;
}

// ---------------------------------------------------------------------------
// MIME type detection from magic bytes
// ---------------------------------------------------------------------------

/** Detect MIME type from the first bytes of a buffer. */
function detectMimeType(buf: Buffer, filename: string): string {
  // PNG: 89 50 4E 47
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  // GIF: 47 49 46 38
  if (buf.length >= 4 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) {
    return 'image/gif';
  }
  // WebP: 52 49 46 46 ?? ?? ?? ?? 57 45 42 50
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) {
    return 'image/webp';
  }
  // PDF: 25 50 44 46
  if (buf.length >= 4 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) {
    return 'application/pdf';
  }
  // ZIP: 50 4B 03 04
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
    return 'application/zip';
  }

  // Fall back to extension-based detection
  const ext = path.extname(filename).toLowerCase().replace('.', '');
  const extMap: Record<string, string> = {
    txt: 'text/plain',
    html: 'text/html',
    css: 'text/css',
    js: 'application/javascript',
    json: 'application/json',
    xml: 'text/xml',
    csv: 'text/csv',
    mp3: 'audio/mpeg',
    mp4: 'video/mp4',
    webm: 'video/webm',
  };
  return extMap[ext] ?? 'application/octet-stream';
}

// ---------------------------------------------------------------------------
// UploadHandler
// ---------------------------------------------------------------------------

/**
 * Handles file upload processing.
 *
 * Parses multipart form bodies, validates each file against configured
 * constraints, generates unique filenames, stores files via a driver,
 * and returns metadata for each uploaded file.
 */
export class UploadHandler {
  private readonly driver: StorageDriver;
  private readonly options: Required<UploadOptions>;
  private progressCallback?: (progress: UploadProgress) => void;

  constructor(driver: StorageDriver, options: UploadOptions = {}) {
    this.driver = driver;
    this.options = {
      maxFileSize: options.maxFileSize ?? DEFAULT_MAX_FILE_SIZE,
      allowedMimeTypes: options.allowedMimeTypes ?? [],
      allowedFields: options.allowedFields ?? [],
      maxFiles: options.maxFiles ?? DEFAULT_MAX_FILES,
      storagePrefix: options.storagePrefix ?? DEFAULT_STORAGE_PREFIX,
      preserveFilename: options.preserveFilename ?? false,
    };
  }

  // -------------------------------------------------------------------------
  // Progress tracking
  // -------------------------------------------------------------------------

  /**
   * Register a callback to receive upload progress events.
   */
  onProgress(cb: (progress: UploadProgress) => void): this {
    this.progressCallback = cb;
    return this;
  }

  private emitProgress(progress: UploadProgress): void {
    this.progressCallback?.(progress);
  }

  // -------------------------------------------------------------------------
  // Main upload entry points
  // -------------------------------------------------------------------------

  /**
   * Process a multipart/form-data request body.
   *
   * @param body        Raw request body buffer.
   * @param contentType The `Content-Type` header value (must include boundary).
   * @returns           Array of stored file metadata.
   */
  async handle(body: Buffer, contentType: string): Promise<UploadedFile[]> {
    const boundary = extractBoundary(contentType);
    if (!boundary) {
      throw new Error('Invalid Content-Type: boundary not found');
    }

    const parts = parseMultipart(body, boundary);
    const fileParts = parts.filter((p) => p.filename !== undefined);

    if (fileParts.length > this.options.maxFiles) {
      throw new Error(
        `Too many files: ${fileParts.length} exceeds limit of ${this.options.maxFiles}`,
      );
    }

    const results: UploadedFile[] = [];
    let totalBytes = 0;
    const totalSize = fileParts.reduce((sum, p) => sum + p.data.length, 0);

    for (let i = 0; i < fileParts.length; i++) {
      const part = fileParts[i];

      // Filter by allowed fields
      if (
        this.options.allowedFields.length > 0 &&
        !this.options.allowedFields.includes(part.name)
      ) {
        continue;
      }

      const file = await this.processPart(part);
      results.push(file);

      totalBytes += part.data.length;
      this.emitProgress({
        bytesReceived: totalBytes,
        totalBytes: totalSize,
        filesCompleted: i + 1,
      });
    }

    return results;
  }

  /**
   * Handle a single raw file upload (non-multipart).
   *
   * @param buffer      File content.
   * @param filename    Original filename.
   * @param mimeType    MIME type (if known).
   * @returns           Stored file metadata.
   */
  async handleSingle(
    buffer: Buffer,
    filename: string,
    mimeType?: string,
  ): Promise<UploadedFile> {
    const detectedMime = mimeType ?? detectMimeType(buffer, filename);
    const part: MultipartPart = {
      name: 'file',
      filename,
      contentType: detectedMime,
      data: buffer,
    };
    return this.processPart(part);
  }

  /**
   * Handle multiple raw file uploads in one call.
   */
  async handleMultiple(
    files: Array<{ buffer: Buffer; filename: string; mimeType?: string }>,
  ): Promise<UploadedFile[]> {
    if (files.length > this.options.maxFiles) {
      throw new Error(
        `Too many files: ${files.length} exceeds limit of ${this.options.maxFiles}`,
      );
    }

    const results: UploadedFile[] = [];
    let totalBytes = 0;
    const totalSize = files.reduce((s, f) => s + f.buffer.length, 0);

    for (let i = 0; i < files.length; i++) {
      const { buffer, filename, mimeType } = files[i];
      const result = await this.handleSingle(buffer, filename, mimeType);
      results.push(result);
      totalBytes += buffer.length;
      this.emitProgress({
        bytesReceived: totalBytes,
        totalBytes: totalSize,
        filesCompleted: i + 1,
      });
    }

    return results;
  }

  // -------------------------------------------------------------------------
  // Internal processing
  // -------------------------------------------------------------------------

  private async processPart(part: MultipartPart): Promise<UploadedFile> {
    const originalName = part.filename ?? 'upload';

    // Detect MIME type from magic bytes (more reliable than the reported type)
    const detectedMime = detectMimeType(part.data, originalName);
    const mimeType =
      detectedMime !== 'application/octet-stream'
        ? detectedMime
        : part.contentType;

    // Validate size
    if (part.data.length > this.options.maxFileSize) {
      throw new StorageFileTooLargeError(part.data.length, this.options.maxFileSize);
    }

    // Validate MIME type
    if (
      this.options.allowedMimeTypes.length > 0 &&
      !this.isMimeTypeAllowed(mimeType)
    ) {
      throw new StorageMimeTypeNotAllowedError(mimeType, this.options.allowedMimeTypes);
    }

    // Generate stored filename
    const storedName = generateFilename(originalName, this.options.preserveFilename);
    const storedPath = [this.options.storagePrefix, storedName]
      .filter(Boolean)
      .join('/');

    // Store the file
    await this.driver.put(storedPath, part.data, { contentType: mimeType });

    return {
      originalName,
      storedName,
      path: storedPath,
      size: part.data.length,
      mimeType,
      buffer: Buffer.from(part.data),
    };
  }

  private isMimeTypeAllowed(mimeType: string): boolean {
    return this.options.allowedMimeTypes.some((allowed) => {
      // Support wildcard patterns like 'image/*'
      if (allowed.endsWith('/*')) {
        const prefix = allowed.slice(0, -2);
        return mimeType.startsWith(prefix + '/');
      }
      return allowed === mimeType;
    });
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Extract the boundary value from a Content-Type header.
 *
 * @example
 * extractBoundary('multipart/form-data; boundary=----WebKitFormBoundary')
 * // → '----WebKitFormBoundary'
 */
export function extractBoundary(contentType: string): string | null {
  const match = contentType.match(/boundary=(?:"([^"]+)"|([^\s;]+))/i);
  return match?.[1] ?? match?.[2] ?? null;
}

/**
 * Build a minimal multipart/form-data body for testing.
 *
 * @param files    Array of file parts to include.
 * @param boundary Optional custom boundary string.
 * @returns        { body: Buffer, contentType: string }
 */
export function buildMultipartBody(
  files: Array<{
    fieldName: string;
    filename: string;
    contentType: string;
    data: Buffer | string;
  }>,
  boundary = `----FormBoundary${crypto.randomBytes(8).toString('hex')}`,
): { body: Buffer; contentType: string } {
  const parts: Buffer[] = [];
  const CRLF = '\r\n';

  for (const file of files) {
    const data = Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data, 'utf8');
    const header = [
      `--${boundary}`,
      `Content-Disposition: form-data; name="${file.fieldName}"; filename="${file.filename}"`,
      `Content-Type: ${file.contentType}`,
      '',
      '',
    ].join(CRLF);

    parts.push(Buffer.from(header));
    parts.push(data);
    parts.push(Buffer.from(CRLF));
  }

  parts.push(Buffer.from(`--${boundary}--${CRLF}`));

  return {
    body: Buffer.concat(parts),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}
