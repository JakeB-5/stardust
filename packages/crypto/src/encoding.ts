// ---------------------------------------------------------------------------
// Base64 (standard)
// ---------------------------------------------------------------------------

/**
 * Encode a Buffer or string to standard Base64.
 */
export function base64Encode(data: Buffer | string): string {
  const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  return buf.toString('base64');
}

/**
 * Decode a standard Base64 string to a Buffer.
 */
export function base64Decode(data: string): Buffer {
  return Buffer.from(data, 'base64');
}

// ---------------------------------------------------------------------------
// Base64url (URL-safe, no padding)
// ---------------------------------------------------------------------------

/**
 * Encode a Buffer or string to URL-safe Base64 (no padding).
 */
export function base64UrlEncode(data: Buffer | string): string {
  const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  return buf
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

/**
 * Decode a URL-safe Base64 string (with or without padding) to a Buffer.
 */
export function base64UrlDecode(data: string): Buffer {
  // Restore standard base64 characters and padding.
  const padded = data.replace(/-/g, '+').replace(/_/g, '/');
  const pad = padded.length % 4;
  const b64 = pad === 0 ? padded : padded + '='.repeat(4 - pad);
  return Buffer.from(b64, 'base64');
}

// ---------------------------------------------------------------------------
// Hex encoding
// ---------------------------------------------------------------------------

/**
 * Encode a Buffer or string to lowercase hexadecimal.
 */
export function hexEncode(data: Buffer | string): string {
  const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  return buf.toString('hex');
}

/**
 * Decode a hexadecimal string to a Buffer.
 */
export function hexDecode(data: string): Buffer {
  if (data.length % 2 !== 0) {
    throw new Error('Hex string must have an even number of characters');
  }
  if (!/^[0-9a-fA-F]*$/.test(data)) {
    throw new Error('Invalid hex string: contains non-hex characters');
  }
  return Buffer.from(data, 'hex');
}

// ---------------------------------------------------------------------------
// UTF-8 encoding
// ---------------------------------------------------------------------------

/**
 * Encode a JavaScript string to a UTF-8 Buffer.
 */
export function utf8Encode(str: string): Buffer {
  return Buffer.from(str, 'utf8');
}

/**
 * Decode a UTF-8 Buffer (or Uint8Array) to a JavaScript string.
 */
export function utf8Decode(buf: Buffer | Uint8Array): string {
  return Buffer.isBuffer(buf) ? buf.toString('utf8') : Buffer.from(buf).toString('utf8');
}
