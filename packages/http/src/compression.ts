/**
 * @stardust/http - Compression Middleware
 *
 * Gzip and deflate compression using Node.js zlib.
 * Compresses responses above a size threshold for appropriate content types.
 */

import { createGzip, createDeflate, constants as zlibConstants } from 'node:zlib';
import type { Middleware } from './middleware.js';
import type { Context } from './context.js';
import type { CompressionOptions } from './types.js';
import { StardustResponse } from './response.js';
import type { ServerResponse } from 'node:http';

// ---------------------------------------------------------------------------
// Default compressible content types
// ---------------------------------------------------------------------------

const COMPRESSIBLE_TYPES = /^text\/|^application\/(json|javascript|xml|x-www-form-urlencoded)|^image\/svg\+xml/i;

function defaultFilter(contentType: string): boolean {
  return COMPRESSIBLE_TYPES.test(contentType);
}

// ---------------------------------------------------------------------------
// Encoding selection
// ---------------------------------------------------------------------------

function selectEncoding(acceptEncoding: string | undefined): 'gzip' | 'deflate' | null {
  if (!acceptEncoding) return null;
  if (acceptEncoding.includes('gzip')) return 'gzip';
  if (acceptEncoding.includes('deflate')) return 'deflate';
  if (acceptEncoding.includes('*')) return 'gzip';
  return null;
}

// ---------------------------------------------------------------------------
// Compressed response wrapper
// ---------------------------------------------------------------------------

/**
 * Wraps a ServerResponse to intercept writes and compress on-the-fly.
 * Buffers data until flushed, then decides whether to compress based on size threshold.
 */
class CompressedResponse {
  private readonly _raw: ServerResponse;
  private readonly _encoding: 'gzip' | 'deflate';
  private readonly _threshold: number;
  private readonly _level: number;
  private _buffer: Buffer[] = [];
  private _totalSize = 0;
  private _headersSent = false;
  private _ended = false;

  constructor(
    raw: ServerResponse,
    encoding: 'gzip' | 'deflate',
    threshold: number,
    level: number,
  ) {
    this._raw = raw;
    this._encoding = encoding;
    this._threshold = threshold;
    this._level = level;
  }

  write(chunk: Buffer | string, _encoding?: BufferEncoding): boolean {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, _encoding ?? 'utf-8');
    this._buffer.push(buf);
    this._totalSize += buf.length;
    return true;
  }

  end(chunk?: Buffer | string, _encoding?: BufferEncoding): void {
    if (this._ended) return;
    this._ended = true;

    if (chunk) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, _encoding ?? 'utf-8');
      this._buffer.push(buf);
      this._totalSize += buf.length;
    }

    const body = Buffer.concat(this._buffer);

    if (body.length < this._threshold) {
      // Too small to compress, send as-is
      this._raw.setHeader('Content-Length', body.length);
      this._raw.end(body);
      return;
    }

    // Compress the buffered body
    this._raw.removeHeader('Content-Length');
    this._raw.setHeader('Content-Encoding', this._encoding);
    this._raw.setHeader('Transfer-Encoding', 'chunked');
    this._raw.setHeader('Vary', 'Accept-Encoding');

    const compressor =
      this._encoding === 'gzip'
        ? createGzip({ level: this._level })
        : createDeflate({ level: this._level });

    compressor.on('data', (compressed: Buffer) => {
      this._raw.write(compressed);
    });

    compressor.on('end', () => {
      this._raw.end();
    });

    compressor.on('error', () => {
      // Fall back to uncompressed
      this._raw.end(body);
    });

    compressor.write(body);
    compressor.end();
  }
}

// ---------------------------------------------------------------------------
// Compression middleware factory
// ---------------------------------------------------------------------------

/**
 * Create a compression middleware.
 *
 * @example
 * app.use(compression());
 * app.use(compression({ threshold: 512, level: 6 }));
 */
export function compression(options: CompressionOptions = {}): Middleware {
  const threshold = options.threshold ?? 1024;
  const filter = options.filter ?? defaultFilter;
  const level = options.level ?? zlibConstants.Z_DEFAULT_COMPRESSION;

  return async function compressionMiddleware(
    ctx: Context,
    next: () => Promise<void>,
  ): Promise<void> {
    const acceptEncoding = ctx.request.acceptEncoding;
    const encoding = selectEncoding(acceptEncoding);

    if (!encoding) {
      await next();
      return;
    }

    const rawRes = ctx.response.raw;
    const compressedRes = new CompressedResponse(rawRes, encoding, threshold, level);

    // Monkey-patch the write/end methods on the StardustResponse
    // so that downstream middleware writes through our compressor
    const originalWrite = (ctx.response as unknown as { write: (...args: unknown[]) => boolean }).write.bind(ctx.response);
    const originalEnd = (rawRes as unknown as { end: (...args: unknown[]) => void }).end.bind(rawRes);

    // Intercept the underlying ServerResponse
    const originalRawWrite = rawRes.write.bind(rawRes);
    const originalRawEnd = rawRes.end.bind(rawRes);

    let compressionActive = false;

    // Override raw response write/end AFTER headers are sent and content-type is known
    const checkAndActivate = (): void => {
      if (compressionActive) return;
      const ct = rawRes.getHeader('Content-Type');
      const contentType = typeof ct === 'string' ? ct : Array.isArray(ct) ? ct[0] : '';
      if (contentType && filter(contentType)) {
        compressionActive = true;
      }
    };

    // Intercept raw ServerResponse to route through compressor when appropriate
    (rawRes as unknown as Record<string, unknown>).write = function (
      chunk: Buffer | string,
      encodingOrCb?: BufferEncoding | ((err?: Error | null) => void),
      cb?: (err?: Error | null) => void,
    ): boolean {
      checkAndActivate();
      if (compressionActive) {
        return compressedRes.write(chunk, typeof encodingOrCb === 'string' ? encodingOrCb : undefined);
      }
      if (typeof encodingOrCb === 'function') {
        return originalRawWrite(chunk, encodingOrCb);
      }
      return originalRawWrite(chunk, encodingOrCb as BufferEncoding, cb);
    };

    (rawRes as unknown as Record<string, unknown>).end = function (
      chunk?: Buffer | string | (() => void),
      encodingOrCb?: BufferEncoding | (() => void),
      cb?: () => void,
    ): ServerResponse {
      checkAndActivate();
      if (compressionActive) {
        if (typeof chunk === 'function') {
          compressedRes.end();
        } else if (typeof encodingOrCb === 'function') {
          compressedRes.end(chunk);
          encodingOrCb();
        } else {
          compressedRes.end(chunk, encodingOrCb as BufferEncoding);
          if (cb) cb();
        }
        return rawRes;
      }
      if (typeof chunk === 'function') return originalRawEnd(chunk);
      if (typeof encodingOrCb === 'function') return originalRawEnd(chunk, encodingOrCb);
      return originalRawEnd(chunk, encodingOrCb, cb);
    };

    try {
      await next();
    } finally {
      // Restore originals
      (rawRes as unknown as Record<string, unknown>).write = originalRawWrite;
      (rawRes as unknown as Record<string, unknown>).end = originalRawEnd;
    }
  };
}
