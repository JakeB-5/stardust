/**
 * @stardust/http - Static File Serving
 *
 * Serves static files from a directory with ETag, Last-Modified,
 * Range request support, directory listing, and cache-control headers.
 */

import { createReadStream, existsSync } from 'node:fs';
import { stat, readdir } from 'node:fs/promises';
import { join, resolve, extname, basename, relative } from 'node:path';
import { createHash } from 'node:crypto';
import type { Stats } from 'node:fs';
import type { Middleware } from './middleware.js';
import type { Context } from './context.js';
import type { StaticOptions } from './types.js';

// ---------------------------------------------------------------------------
// MIME types
// ---------------------------------------------------------------------------

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.ts': 'application/typescript',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.gz': 'application/gzip',
  '.tar': 'application/x-tar',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject',
  '.map': 'application/json; charset=utf-8',
};

function getMimeType(filePath: string): string {
  const ext = extname(filePath).toLowerCase();
  return MIME_TYPES[ext] ?? 'application/octet-stream';
}

// ---------------------------------------------------------------------------
// ETag generation
// ---------------------------------------------------------------------------

function generateETag(stat: Stats): string {
  const hash = createHash('md5')
    .update(`${stat.mtime.getTime()}-${stat.size}`)
    .digest('hex')
    .slice(0, 16);
  return `"${hash}"`;
}

// ---------------------------------------------------------------------------
// Directory listing
// ---------------------------------------------------------------------------

async function generateDirectoryListing(dirPath: string, urlPath: string): Promise<string> {
  const entries = await readdir(dirPath, { withFileTypes: true });
  entries.sort((a, b) => {
    if (a.isDirectory() && !b.isDirectory()) return -1;
    if (!a.isDirectory() && b.isDirectory()) return 1;
    return a.name.localeCompare(b.name);
  });

  const rows = entries
    .map((entry) => {
      const href = urlPath.endsWith('/')
        ? `${urlPath}${entry.name}`
        : `${urlPath}/${entry.name}`;
      const isDir = entry.isDirectory();
      const icon = isDir ? '📁' : '📄';
      return `  <tr><td><a href="${href}">${icon} ${entry.name}${isDir ? '/' : ''}</a></td></tr>`;
    })
    .join('\n');

  const parent = urlPath !== '/' ? `  <tr><td><a href="../">↩ Parent</a></td></tr>` : '';

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Index of ${urlPath}</title>
<style>body{font-family:monospace;padding:20px}table{border-collapse:collapse}td{padding:4px 12px}</style>
</head><body>
<h1>Index of ${urlPath}</h1>
<table>
${parent}
${rows}
</table>
</body></html>`;
}

// ---------------------------------------------------------------------------
// Range handling
// ---------------------------------------------------------------------------

interface ResolvedRange {
  start: number;
  end: number;
  length: number;
}

function parseRangeHeader(rangeHeader: string, fileSize: number): ResolvedRange | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
  if (!match) return null;

  let start: number;
  let end: number;

  if (match[1] === '') {
    // Suffix range
    const suffix = parseInt(match[2]!, 10);
    start = fileSize - suffix;
    end = fileSize - 1;
  } else if (match[2] === '') {
    // Open-ended range
    start = parseInt(match[1]!, 10);
    end = fileSize - 1;
  } else {
    start = parseInt(match[1]!, 10);
    end = parseInt(match[2]!, 10);
  }

  if (isNaN(start) || isNaN(end) || start > end || end >= fileSize || start < 0) {
    return null;
  }

  return { start, end, length: end - start + 1 };
}

// ---------------------------------------------------------------------------
// serveStatic middleware factory
// ---------------------------------------------------------------------------

/**
 * Create a static file serving middleware.
 *
 * @example
 * app.use(serveStatic('./public'));
 * app.use(serveStatic('./public', { maxAge: 3600, etag: true }));
 */
export function serveStatic(root: string, options: StaticOptions = {}): Middleware {
  const rootDir = resolve(root);
  const {
    index = ['index.html'],
    directoryListing = false,
    maxAge = 0,
    dotfiles = 'ignore',
    etag = true,
    lastModified = true,
    extensions = [],
    redirect = true,
  } = options;

  const indexFiles = Array.isArray(index) ? index : [index];

  return async function serveStaticMiddleware(
    ctx: Context,
    next: () => Promise<void>,
  ): Promise<void> {
    // Only serve GET and HEAD
    if (ctx.method !== 'GET' && ctx.method !== 'HEAD') {
      await next();
      return;
    }

    const urlPath = decodeURIComponent(ctx.path);

    // Security: prevent path traversal
    const filePath = resolve(join(rootDir, urlPath));
    if (!filePath.startsWith(rootDir)) {
      await next();
      return;
    }

    // Dotfile handling
    const parts = urlPath.split('/');
    const isDotfile = parts.some((p) => p.startsWith('.') && p.length > 1);
    if (isDotfile) {
      if (dotfiles === 'deny') {
        ctx.response.status(403).json({ error: { code: 'FORBIDDEN', message: 'Forbidden' } });
        return;
      }
      if (dotfiles === 'ignore') {
        await next();
        return;
      }
    }

    // Try to stat the path
    let fileStat: Stats | null = null;
    let resolvedPath = filePath;

    try {
      fileStat = await stat(filePath);
    } catch {
      // File not found, try extensions
      if (extensions.length > 0) {
        for (const ext of extensions) {
          const extPath = `${filePath}.${ext.replace(/^\./, '')}`;
          try {
            fileStat = await stat(extPath);
            resolvedPath = extPath;
            break;
          } catch {
            // try next
          }
        }
      }
    }

    if (!fileStat) {
      await next();
      return;
    }

    // Directory handling
    if (fileStat.isDirectory()) {
      // Redirect to trailing slash
      if (redirect && !urlPath.endsWith('/')) {
        ctx.response.redirect(`${urlPath}/`, 301);
        return;
      }

      // Directory listing takes priority when enabled
      if (directoryListing) {
        const listing = await generateDirectoryListing(resolvedPath, urlPath);
        ctx.response.status(200).html(listing);
        return;
      }

      // Try index files
      for (const idxFile of indexFiles) {
        const idxPath = join(resolvedPath, idxFile);
        try {
          const idxStat = await stat(idxPath);
          if (idxStat.isFile()) {
            resolvedPath = idxPath;
            fileStat = idxStat;
            break;
          }
        } catch {
          // try next
        }
      }

      // If still a directory (no index found), 404
      if (fileStat.isDirectory()) {
        await next();
        return;
      }
    }

    if (!fileStat.isFile()) {
      await next();
      return;
    }

    // Custom headers
    if (options.setHeaders) {
      options.setHeaders(ctx.response.raw, resolvedPath, fileStat);
    }

    const mimeType = getMimeType(resolvedPath);
    const etagValue = etag ? generateETag(fileStat) : undefined;
    const lastModifiedDate = lastModified ? fileStat.mtime : undefined;

    // Check freshness (304 Not Modified)
    if (ctx.request.isFresh(etagValue, lastModifiedDate)) {
      ctx.response.status(304).end();
      return;
    }

    // Set response headers
    ctx.response.setHeader('Content-Type', mimeType);
    ctx.response.setHeader('Accept-Ranges', 'bytes');

    if (etagValue) {
      ctx.response.setHeader('ETag', etagValue);
    }
    if (lastModifiedDate) {
      ctx.response.setHeader('Last-Modified', lastModifiedDate.toUTCString());
    }
    if (maxAge > 0) {
      ctx.response.setHeader('Cache-Control', `public, max-age=${maxAge}`);
    } else {
      ctx.response.setHeader('Cache-Control', 'no-cache');
    }

    // Range request handling
    const rangeHeader = ctx.request.getHeaderString('range');
    if (rangeHeader) {
      const range = parseRangeHeader(rangeHeader, fileStat.size);
      if (!range) {
        ctx.response.status(416);
        ctx.response.setHeader('Content-Range', `bytes */${fileStat.size}`);
        ctx.response.end();
        return;
      }

      ctx.response.status(206);
      ctx.response.setHeader(
        'Content-Range',
        `bytes ${range.start}-${range.end}/${fileStat.size}`,
      );
      ctx.response.setHeader('Content-Length', range.length);

      if (ctx.method === 'HEAD') {
        ctx.response.end();
        return;
      }

      const stream = createReadStream(resolvedPath, { start: range.start, end: range.end });
      ctx.response.stream(stream, mimeType);
      return;
    }

    // Full file
    ctx.response.setHeader('Content-Length', fileStat.size);
    ctx.response.status(200);

    if (ctx.method === 'HEAD') {
      ctx.response.end();
      return;
    }

    const stream = createReadStream(resolvedPath);
    ctx.response.stream(stream, mimeType);
  };
}
