/**
 * @stardust/storage - ImageProcessor
 *
 * Metadata-only image utilities. No external image library dependency.
 * Reads image dimensions from format-specific binary headers (PNG, JPEG,
 * GIF, WebP, BMP, ICO), detects MIME types from magic bytes, and validates
 * that a buffer actually contains a supported image format.
 */

import path from 'node:path';
import type { ImageDimensions, ImageInfo } from './types.js';

// ---------------------------------------------------------------------------
// Magic byte signatures
// ---------------------------------------------------------------------------

/** Known image format signatures. */
const SIGNATURES = {
  PNG:  [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const,
  JPEG: [0xff, 0xd8, 0xff] as const,
  GIF87: [0x47, 0x49, 0x46, 0x38, 0x37, 0x61] as const, // GIF87a
  GIF89: [0x47, 0x49, 0x46, 0x38, 0x39, 0x61] as const, // GIF89a
  WEBP_RIFF: [0x52, 0x49, 0x46, 0x46] as const,          // RIFF header
  WEBP_MARK: [0x57, 0x45, 0x42, 0x50] as const,          // WEBP marker at offset 8
  BMP:  [0x42, 0x4d] as const,
  ICO:  [0x00, 0x00, 0x01, 0x00] as const,
} as const;

// ---------------------------------------------------------------------------
// Byte reading helpers
// ---------------------------------------------------------------------------

function readUInt16BE(buf: Buffer, offset: number): number {
  return (buf[offset] << 8) | buf[offset + 1];
}

function readUInt16LE(buf: Buffer, offset: number): number {
  return buf[offset] | (buf[offset + 1] << 8);
}

function readUInt32BE(buf: Buffer, offset: number): number {
  return ((buf[offset] << 24) | (buf[offset + 1] << 16) | (buf[offset + 2] << 8) | buf[offset + 3]) >>> 0;
}

function readUInt32LE(buf: Buffer, offset: number): number {
  return (buf[offset] | (buf[offset + 1] << 8) | (buf[offset + 2] << 16) | (buf[offset + 3] << 24)) >>> 0;
}

function matchBytes(buf: Buffer, offset: number, bytes: readonly number[]): boolean {
  if (buf.length < offset + bytes.length) return false;
  return bytes.every((b, i) => buf[offset + i] === b);
}

// ---------------------------------------------------------------------------
// Format detection
// ---------------------------------------------------------------------------

type ImageFormat = 'png' | 'jpeg' | 'gif' | 'webp' | 'bmp' | 'ico' | 'unknown';

function detectFormat(buf: Buffer): ImageFormat {
  if (buf.length < 4) return 'unknown';

  if (matchBytes(buf, 0, SIGNATURES.PNG)) return 'png';
  if (matchBytes(buf, 0, SIGNATURES.JPEG)) return 'jpeg';
  if (matchBytes(buf, 0, SIGNATURES.GIF87) || matchBytes(buf, 0, SIGNATURES.GIF89)) return 'gif';
  if (
    matchBytes(buf, 0, SIGNATURES.WEBP_RIFF) &&
    buf.length >= 12 &&
    matchBytes(buf, 8, SIGNATURES.WEBP_MARK)
  ) return 'webp';
  if (matchBytes(buf, 0, SIGNATURES.BMP)) return 'bmp';
  if (matchBytes(buf, 0, SIGNATURES.ICO)) return 'ico';

  return 'unknown';
}

const FORMAT_MIME: Record<ImageFormat, string> = {
  png:     'image/png',
  jpeg:    'image/jpeg',
  gif:     'image/gif',
  webp:    'image/webp',
  bmp:     'image/bmp',
  ico:     'image/x-icon',
  unknown: 'application/octet-stream',
};

// ---------------------------------------------------------------------------
// Dimension readers per format
// ---------------------------------------------------------------------------

function readPngDimensions(buf: Buffer): ImageDimensions | null {
  // PNG IHDR chunk starts at byte 16:  4 bytes width, 4 bytes height
  if (buf.length < 24) return null;
  return {
    width:  readUInt32BE(buf, 16),
    height: readUInt32BE(buf, 20),
  };
}

function readJpegDimensions(buf: Buffer): ImageDimensions | null {
  // Scan for SOF markers: FF C0, FF C1, FF C2 (baseline, extended, progressive)
  let offset = 2; // Skip the initial FF D8

  while (offset + 8 < buf.length) {
    if (buf[offset] !== 0xff) {
      offset++;
      continue;
    }

    const marker = buf[offset + 1];

    // SOF0, SOF1, SOF2
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      // SOF segment: FF Cx LL LL [precision] HH HH WW WW
      if (offset + 9 >= buf.length) return null;
      return {
        height: readUInt16BE(buf, offset + 5),
        width:  readUInt16BE(buf, offset + 7),
      };
    }

    // Skip other markers (read segment length to advance)
    if (marker === 0xd8 || marker === 0xd9) {
      offset += 2;
    } else {
      if (offset + 3 >= buf.length) break;
      const segLen = readUInt16BE(buf, offset + 2);
      offset += 2 + segLen;
    }
  }

  return null;
}

function readGifDimensions(buf: Buffer): ImageDimensions | null {
  // GIF header: 6 bytes signature, then 2 bytes width (LE), 2 bytes height (LE)
  if (buf.length < 10) return null;
  return {
    width:  readUInt16LE(buf, 6),
    height: readUInt16LE(buf, 8),
  };
}

function readWebpDimensions(buf: Buffer): ImageDimensions | null {
  // RIFF header: 4 bytes 'RIFF' + 4 bytes size + 4 bytes 'WEBP' = 12 bytes
  if (buf.length < 30) return null;

  // Determine sub-format from chunk type at offset 12
  const chunkType = buf.slice(12, 16).toString('ascii');

  if (chunkType === 'VP8 ') {
    // Lossy WebP: skip bitstream header, dimensions at offsets 26–30
    // Bitstream tag: 3 bytes, then a 16-bit little-endian field, then dimensions
    if (buf.length < 30) return null;
    const width  = (readUInt16LE(buf, 26) & 0x3fff) + 1;
    const height = (readUInt16LE(buf, 28) & 0x3fff) + 1;
    return { width, height };
  }

  if (chunkType === 'VP8L') {
    // Lossless WebP: 4 bytes 'VP8L' + 4 bytes size + 1 byte signature (0x2F)
    // Then packed bits: 14-bit width-1, 14-bit height-1
    if (buf.length < 25) return null;
    const b0 = buf[21];
    const b1 = buf[22];
    const b2 = buf[23];
    const b3 = buf[24];
    const width  = 1 + ((b0 | (b1 << 8)) & 0x3fff);
    const height = 1 + (((b1 >> 6) | (b2 << 2) | (b3 << 10)) & 0x3fff);
    return { width, height };
  }

  if (chunkType === 'VP8X') {
    // Extended WebP: canvas dimensions at offsets 24 and 27 (3 bytes each, LE, -1)
    if (buf.length < 30) return null;
    const width  = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    return { width, height };
  }

  return null;
}

function readBmpDimensions(buf: Buffer): ImageDimensions | null {
  // BMP file header: 14 bytes, then DIB header
  // Width at offset 18 (4 bytes, signed LE), height at offset 22
  if (buf.length < 26) return null;
  const width  = readUInt32LE(buf, 18);
  const height = Math.abs(readUInt32LE(buf, 22) | 0); // may be negative (top-down)
  return { width, height };
}

function readIcoDimensions(buf: Buffer): ImageDimensions | null {
  // ICO directory entry starts at offset 6 (first image)
  // Byte 6: width (0 = 256), byte 7: height (0 = 256)
  if (buf.length < 8) return null;
  const width  = buf[6] === 0 ? 256 : buf[6];
  const height = buf[7] === 0 ? 256 : buf[7];
  return { width, height };
}

// ---------------------------------------------------------------------------
// ImageProcessor
// ---------------------------------------------------------------------------

/**
 * Metadata-only image analysis utilities.
 *
 * Does NOT depend on sharp, jimp, or any native image processing library.
 * Reads dimensions and format information directly from the binary headers
 * of PNG, JPEG, GIF, WebP, BMP and ICO files.
 */
export class ImageProcessor {
  // -------------------------------------------------------------------------
  // Format detection
  // -------------------------------------------------------------------------

  /**
   * Detect the image format from a buffer's magic bytes.
   *
   * @returns The format string, or `'unknown'` if unrecognised.
   */
  static detectFormat(buf: Buffer): ImageFormat {
    return detectFormat(buf);
  }

  /**
   * Detect the MIME type from a buffer's magic bytes.
   *
   * @returns A MIME type string (e.g. `'image/png'`).
   */
  static detectMimeType(buf: Buffer): string {
    return FORMAT_MIME[detectFormat(buf)];
  }

  // -------------------------------------------------------------------------
  // Dimension reading
  // -------------------------------------------------------------------------

  /**
   * Read the image dimensions (width × height in pixels) from `buf`.
   *
   * @returns `ImageDimensions` or `null` if the buffer is too short or the
   *          format cannot be parsed.
   */
  static readDimensions(buf: Buffer): ImageDimensions | null {
    const format = detectFormat(buf);

    switch (format) {
      case 'png':  return readPngDimensions(buf);
      case 'jpeg': return readJpegDimensions(buf);
      case 'gif':  return readGifDimensions(buf);
      case 'webp': return readWebpDimensions(buf);
      case 'bmp':  return readBmpDimensions(buf);
      case 'ico':  return readIcoDimensions(buf);
      default:     return null;
    }
  }

  // -------------------------------------------------------------------------
  // Full image analysis
  // -------------------------------------------------------------------------

  /**
   * Analyse `buf` and return a complete `ImageInfo` object.
   *
   * @throws {Error} if the buffer does not contain a recognised image format.
   */
  static analyse(buf: Buffer): ImageInfo {
    const format = detectFormat(buf);

    if (format === 'unknown') {
      throw new Error('Buffer does not contain a recognised image format');
    }

    const dimensions = ImageProcessor.readDimensions(buf);
    if (!dimensions) {
      throw new Error(`Could not read dimensions from ${format} image`);
    }

    return {
      width:    dimensions.width,
      height:   dimensions.height,
      mimeType: FORMAT_MIME[format],
      format,
      size:     buf.length,
    };
  }

  // -------------------------------------------------------------------------
  // Validation
  // -------------------------------------------------------------------------

  /**
   * Returns `true` if `buf` is a recognised image format.
   */
  static isImage(buf: Buffer): boolean {
    return detectFormat(buf) !== 'unknown';
  }

  /**
   * Returns `true` if `buf` is a recognised image AND its dimensions can be
   * parsed from the header (i.e. the buffer is not truncated).
   */
  static isValidImage(buf: Buffer): boolean {
    if (!ImageProcessor.isImage(buf)) return false;
    return ImageProcessor.readDimensions(buf) !== null;
  }

  // -------------------------------------------------------------------------
  // Filename helpers
  // -------------------------------------------------------------------------

  /**
   * Generate a thumbnail storage path from an original file path.
   *
   * @example
   * ```ts
   * thumbnailPath('uploads/photo.jpg', 200, 200)
   * // → 'uploads/thumbnails/photo_200x200.jpg'
   * ```
   */
  static thumbnailPath(originalPath: string, width: number, height: number): string {
    const dir  = path.dirname(originalPath);
    const ext  = path.extname(originalPath);
    const base = path.basename(originalPath, ext);
    return path.join(dir, 'thumbnails', `${base}_${width}x${height}${ext}`).replace(/\\/g, '/');
  }

  /**
   * Return all common thumbnail sizes for a given path.
   *
   * Sizes: 64×64, 128×128, 256×256, 512×512, 1024×1024.
   */
  static thumbnailPaths(originalPath: string): Array<{
    width: number;
    height: number;
    path: string;
  }> {
    const sizes = [64, 128, 256, 512, 1024];
    return sizes.map((s) => ({
      width: s,
      height: s,
      path: ImageProcessor.thumbnailPath(originalPath, s, s),
    }));
  }

  // -------------------------------------------------------------------------
  // Extension utilities
  // -------------------------------------------------------------------------

  /**
   * Return the canonical extension for a given MIME type.
   *
   * @example mimeToExtension('image/jpeg') → 'jpg'
   */
  static mimeToExtension(mimeType: string): string {
    const map: Record<string, string> = {
      'image/png':   'png',
      'image/jpeg':  'jpg',
      'image/gif':   'gif',
      'image/webp':  'webp',
      'image/bmp':   'bmp',
      'image/x-icon': 'ico',
      'image/svg+xml': 'svg',
      'image/tiff':  'tif',
      'image/avif':  'avif',
    };
    return map[mimeType] ?? 'bin';
  }

  /**
   * Return the MIME type for a given file extension.
   */
  static extensionToMime(ext: string): string {
    const normalised = ext.replace(/^\./, '').toLowerCase();
    const map: Record<string, string> = {
      png:  'image/png',
      jpg:  'image/jpeg',
      jpeg: 'image/jpeg',
      gif:  'image/gif',
      webp: 'image/webp',
      bmp:  'image/bmp',
      ico:  'image/x-icon',
      svg:  'image/svg+xml',
      tif:  'image/tiff',
      tiff: 'image/tiff',
      avif: 'image/avif',
    };
    return map[normalised] ?? 'application/octet-stream';
  }
}
