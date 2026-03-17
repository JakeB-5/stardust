/**
 * @stardust/storage - Local Filesystem Driver
 *
 * Stores files on the local filesystem using Node.js `fs` APIs.
 * Supports atomic writes (write to temp then rename), MIME detection,
 * automatic directory creation, and URL generation.
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { Readable, Writable, PassThrough } from 'node:stream';
import { pipeline } from 'node:stream/promises';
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
  LocalDiskConfig,
} from '../types.js';

// ---------------------------------------------------------------------------
// MIME type map (extension → MIME)
// ---------------------------------------------------------------------------

const MIME_MAP: Record<string, string> = {
  // Text
  txt: 'text/plain',
  html: 'text/html',
  htm: 'text/html',
  css: 'text/css',
  csv: 'text/csv',
  xml: 'text/xml',
  // Application
  json: 'application/json',
  js: 'application/javascript',
  mjs: 'application/javascript',
  pdf: 'application/pdf',
  zip: 'application/zip',
  gz: 'application/gzip',
  tar: 'application/x-tar',
  wasm: 'application/wasm',
  // Images
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  bmp: 'image/bmp',
  tiff: 'image/tiff',
  tif: 'image/tiff',
  avif: 'image/avif',
  // Audio
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  // Video
  mp4: 'video/mp4',
  webm: 'video/webm',
  avi: 'video/x-msvideo',
  mov: 'video/quicktime',
  // Fonts
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
};

/** Derive a MIME type from a file extension. Falls back to octet-stream. */
function mimeFromExtension(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase().replace('.', '');
  return MIME_MAP[ext] ?? 'application/octet-stream';
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Ensure that a directory exists, creating it recursively if necessary. */
async function ensureDir(dirPath: string, mode = 0o755): Promise<void> {
  await fsp.mkdir(dirPath, { recursive: true, mode });
}

/** Resolve and validate that a user-supplied path stays within the root. */
function safePath(root: string, relativePath: string): string {
  // Normalise and strip leading slashes
  const normalised = path.normalize(relativePath).replace(/^[/\\]+/, '');
  const resolved = path.join(root, normalised);

  // Guard against path traversal
  if (!resolved.startsWith(root + path.sep) && resolved !== root) {
    throw new StorageError(
      `Path traversal attempt detected: '${relativePath}'`,
      'STORAGE_PATH_TRAVERSAL',
    );
  }
  return resolved;
}

/** Convert an `fs.Stats` object to a `FileMetadata` record. */
function statsToMetadata(filePath: string, relPath: string, stats: fs.Stats): FileMetadata {
  return {
    path: relPath,
    size: stats.size,
    mimeType: mimeFromExtension(filePath),
    lastModified: stats.mtime,
  };
}

// ---------------------------------------------------------------------------
// LocalDriver
// ---------------------------------------------------------------------------

/**
 * Storage driver backed by the local Node.js filesystem.
 *
 * All paths are relative to `config.root`. Intermediate directories are
 * created automatically. Writes use an atomic temp-file + rename pattern to
 * prevent partial files from being visible to readers.
 */
export class LocalDriver implements StorageDriver {
  private readonly root: string;
  private readonly baseUrl: string;
  private readonly filePermissions: number;
  private readonly dirPermissions: number;

  constructor(config: LocalDiskConfig) {
    this.root = path.resolve(config.root);
    this.baseUrl = config.baseUrl?.replace(/\/$/, '') ?? '';
    this.filePermissions = config.filePermissions ?? 0o644;
    this.dirPermissions = config.dirPermissions ?? 0o755;
  }

  // -------------------------------------------------------------------------
  // Write operations
  // -------------------------------------------------------------------------

  async put(
    filePath: string,
    content: string | Buffer | Uint8Array,
    options?: PutOptions,
  ): Promise<string> {
    const abs = safePath(this.root, filePath);
    await ensureDir(path.dirname(abs), this.dirPermissions);

    // Atomic write: write to a temp file then rename
    const tmpPath = path.join(
      path.dirname(abs),
      `.tmp-${crypto.randomBytes(8).toString('hex')}-${path.basename(abs)}`,
    );

    try {
      const buf = Buffer.isBuffer(content)
        ? content
        : content instanceof Uint8Array
        ? Buffer.from(content)
        : Buffer.from(content, 'utf8');

      await fsp.writeFile(tmpPath, buf, { mode: this.filePermissions });
      await fsp.rename(tmpPath, abs);
    } catch (err) {
      // Clean up temp file on failure
      await fsp.unlink(tmpPath).catch(() => undefined);
      throw new StorageError(
        `Failed to write file '${filePath}': ${(err as Error).message}`,
        'STORAGE_WRITE_ERROR',
      );
    }

    return filePath;
  }

  async append(filePath: string, content: string | Buffer): Promise<void> {
    const abs = safePath(this.root, filePath);
    await ensureDir(path.dirname(abs), this.dirPermissions);

    try {
      const buf = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
      await fsp.appendFile(abs, buf, { mode: this.filePermissions });
    } catch (err) {
      throw new StorageError(
        `Failed to append to file '${filePath}': ${(err as Error).message}`,
        'STORAGE_WRITE_ERROR',
      );
    }
  }

  // -------------------------------------------------------------------------
  // Read operations
  // -------------------------------------------------------------------------

  async get(filePath: string): Promise<Buffer> {
    const abs = safePath(this.root, filePath);
    try {
      return await fsp.readFile(abs);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new StorageFileNotFoundError(filePath);
      }
      throw new StorageError(
        `Failed to read file '${filePath}': ${(err as Error).message}`,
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
    const abs = safePath(this.root, filePath);
    try {
      await fsp.access(abs);
      return true;
    } catch {
      return false;
    }
  }

  async delete(filePath: string): Promise<void> {
    const abs = safePath(this.root, filePath);
    try {
      await fsp.unlink(abs);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new StorageFileNotFoundError(filePath);
      }
      throw new StorageError(
        `Failed to delete file '${filePath}': ${(err as Error).message}`,
        'STORAGE_DELETE_ERROR',
      );
    }
  }

  async deleteMany(prefix: string): Promise<number> {
    const absPrefix = safePath(this.root, prefix);
    let count = 0;

    const deleteRecursive = async (dirPath: string): Promise<void> => {
      let entries: fs.Dirent[];
      try {
        entries = await fsp.readdir(dirPath, { withFileTypes: true });
      } catch {
        return;
      }

      for (const entry of entries) {
        const entryPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          await deleteRecursive(entryPath);
        } else {
          await fsp.unlink(entryPath).catch(() => undefined);
          count++;
        }
      }

      // Remove the directory itself if it's within the prefix scope
      if (dirPath !== this.root) {
        await fsp.rmdir(dirPath).catch(() => undefined);
      }
    };

    // If the prefix points to a file, delete it directly
    try {
      const stat = await fsp.stat(absPrefix);
      if (stat.isFile()) {
        await fsp.unlink(absPrefix);
        return 1;
      }
      if (stat.isDirectory()) {
        await deleteRecursive(absPrefix);
      }
    } catch {
      // Nothing to delete
    }

    return count;
  }

  // -------------------------------------------------------------------------
  // Copy / move
  // -------------------------------------------------------------------------

  async copy(from: string, to: string): Promise<void> {
    const absFrom = safePath(this.root, from);
    const absTo = safePath(this.root, to);

    try {
      await fsp.access(absFrom);
    } catch {
      throw new StorageFileNotFoundError(from);
    }

    await ensureDir(path.dirname(absTo), this.dirPermissions);

    try {
      await fsp.copyFile(absFrom, absTo);
      await fsp.chmod(absTo, this.filePermissions);
    } catch (err) {
      throw new StorageError(
        `Failed to copy '${from}' to '${to}': ${(err as Error).message}`,
        'STORAGE_COPY_ERROR',
      );
    }
  }

  async move(from: string, to: string): Promise<void> {
    const absFrom = safePath(this.root, from);
    const absTo = safePath(this.root, to);

    try {
      await fsp.access(absFrom);
    } catch {
      throw new StorageFileNotFoundError(from);
    }

    await ensureDir(path.dirname(absTo), this.dirPermissions);

    try {
      await fsp.rename(absFrom, absTo);
    } catch (err) {
      // Cross-device rename: copy then delete
      if ((err as NodeJS.ErrnoException).code === 'EXDEV') {
        await fsp.copyFile(absFrom, absTo);
        await fsp.unlink(absFrom);
      } else {
        throw new StorageError(
          `Failed to move '${from}' to '${to}': ${(err as Error).message}`,
          'STORAGE_MOVE_ERROR',
        );
      }
    }
  }

  // -------------------------------------------------------------------------
  // URL generation
  // -------------------------------------------------------------------------

  url(filePath: string): string {
    if (!this.baseUrl) {
      throw new StorageOperationNotSupportedError('url', 'local');
    }
    const normalised = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
    return `${this.baseUrl}/${normalised}`;
  }

  async signedUrl(filePath: string, options: SignedUrlOptions): Promise<string> {
    if (!this.baseUrl) {
      throw new StorageOperationNotSupportedError('signedUrl', 'local');
    }
    // Local signed URLs are implemented as expiring tokens appended to the URL.
    const expiry = Math.floor(Date.now() / 1000) + options.expiresIn;
    const hmacInput = `${filePath}:${expiry}:${options.method ?? 'GET'}`;
    // Use a deterministic key derived from the root path for demo purposes.
    const secret = crypto.createHash('sha256').update(this.root).digest();
    const sig = crypto
      .createHmac('sha256', secret)
      .update(hmacInput)
      .digest('hex')
      .slice(0, 16);

    const normalised = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
    return `${this.baseUrl}/${normalised}?expires=${expiry}&sig=${sig}`;
  }

  // -------------------------------------------------------------------------
  // Listing
  // -------------------------------------------------------------------------

  async list(prefix = '', options: ListOptions = {}): Promise<ListResult> {
    const absPrefix = prefix ? safePath(this.root, prefix) : this.root;
    const limit = options.limit ?? Infinity;
    const entries: FileEntry[] = [];

    const collect = async (dirPath: string): Promise<void> => {
      if (entries.length >= limit) return;

      let dirEntries: fs.Dirent[];
      try {
        dirEntries = await fsp.readdir(dirPath, { withFileTypes: true });
      } catch {
        return;
      }

      for (const entry of dirEntries) {
        if (entries.length >= limit) break;

        const fullPath = path.join(dirPath, entry.name);
        const relPath = path.relative(this.root, fullPath).replace(/\\/g, '/');

        if (entry.isDirectory()) {
          if (options.recursive !== false) {
            entries.push({
              path: relPath + '/',
              name: entry.name,
              size: -1,
              isDirectory: true,
            });
            await collect(fullPath);
          }
        } else {
          let size = -1;
          let lastModified: Date | undefined;
          try {
            const stat = await fsp.stat(fullPath);
            size = stat.size;
            lastModified = stat.mtime;
          } catch {
            // Stat failed — continue without size info
          }

          const fileEntry: FileEntry = {
            path: relPath,
            name: entry.name,
            size,
            isDirectory: false,
            lastModified,
          };

          if (options.pattern) {
            if (matchGlob(options.pattern, relPath)) {
              entries.push(fileEntry);
            }
          } else {
            entries.push(fileEntry);
          }
        }
      }
    };

    await collect(absPrefix);

    return {
      entries,
      hasMore: false,
    };
  }

  // -------------------------------------------------------------------------
  // Metadata
  // -------------------------------------------------------------------------

  async metadata(filePath: string): Promise<FileMetadata> {
    const abs = safePath(this.root, filePath);
    try {
      const stats = await fsp.stat(abs);
      return statsToMetadata(abs, filePath, stats);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new StorageFileNotFoundError(filePath);
      }
      throw new StorageError(
        `Failed to stat '${filePath}': ${(err as Error).message}`,
        'STORAGE_STAT_ERROR',
      );
    }
  }

  // -------------------------------------------------------------------------
  // Streaming
  // -------------------------------------------------------------------------

  createReadStream(filePath: string): Readable {
    const abs = safePath(this.root, filePath);
    return fs.createReadStream(abs);
  }

  createWriteStream(filePath: string): Writable {
    const abs = safePath(this.root, filePath);
    // Ensure the directory exists synchronously before returning the stream.
    // For async usage callers should await put() instead.
    fs.mkdirSync(path.dirname(abs), { recursive: true, mode: this.dirPermissions });
    return fs.createWriteStream(abs, { mode: this.filePermissions });
  }
}

// ---------------------------------------------------------------------------
// Minimal glob matcher (supports * and ** patterns)
// ---------------------------------------------------------------------------

function matchGlob(pattern: string, filePath: string): boolean {
  // Convert glob to regex
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&') // escape regex special chars except * and ?
    .replace(/\*\*/g, '\u0000') // placeholder for **
    .replace(/\*/g, '[^/]*') // * matches anything except /
    .replace(/\u0000/g, '.*') // ** matches anything including /
    .replace(/\?/g, '[^/]'); // ? matches single char except /

  return new RegExp(`^${escaped}$`).test(filePath);
}
