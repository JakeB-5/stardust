import { createHmac, timingSafeEqual } from 'node:crypto';
import { base64UrlEncode, base64UrlDecode } from './encoding.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type JWTAlgorithm = 'HS256' | 'HS384' | 'HS512';

export interface JWTHeader {
  alg: JWTAlgorithm;
  typ: 'JWT';
}

export interface JWTPayload {
  /** Issued at (Unix seconds) */
  iat?: number;
  /** Expiration time (Unix seconds) */
  exp?: number;
  /** Not before (Unix seconds) */
  nbf?: number;
  /** Issuer */
  iss?: string;
  /** Subject */
  sub?: string;
  /** Audience */
  aud?: string | string[];
  /** JWT ID */
  jti?: string;
  /** Custom claims */
  [key: string]: unknown;
}

export interface JWTOptions {
  /** HMAC algorithm. Default: 'HS256' */
  algorithm?: JWTAlgorithm;
  /** Lifetime in seconds, or a string like '1h', '7d', '30m'. */
  expiresIn?: number | string;
  /** Issuer claim */
  issuer?: string;
  /** Audience claim */
  audience?: string | string[];
  /** Not-before offset in seconds from now */
  notBefore?: number;
  /** JWT ID */
  jwtId?: string;
}

export interface JWTVerifyOptions {
  /** Expected issuer */
  issuer?: string;
  /** Expected audience */
  audience?: string | string[];
  /** Clock tolerance in seconds for exp/nbf checks. Default: 0 */
  clockTolerance?: number;
  /** If true, skip expiration validation. Default: false */
  ignoreExpiration?: boolean;
}

export interface JWTDecoded {
  header: JWTHeader;
  payload: JWTPayload;
  signature: string;
}

// ---------------------------------------------------------------------------
// Algorithm → Node.js HMAC digest mapping
// ---------------------------------------------------------------------------

const ALG_DIGEST: Record<JWTAlgorithm, string> = {
  HS256: 'sha256',
  HS384: 'sha384',
  HS512: 'sha512',
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function parseExpiresIn(expiresIn: number | string): number {
  if (typeof expiresIn === 'number') return expiresIn;
  const match = /^(\d+)(s|m|h|d|w)$/.exec(expiresIn);
  if (!match) throw new Error(`Invalid expiresIn value: "${expiresIn}"`);
  const n = parseInt(match[1] ?? '0', 10);
  const unit = match[2];
  switch (unit) {
    case 's': return n;
    case 'm': return n * 60;
    case 'h': return n * 3600;
    case 'd': return n * 86400;
    case 'w': return n * 604800;
    default: throw new Error(`Unknown time unit: ${unit}`);
  }
}

function encodeSegment(obj: unknown): string {
  return base64UrlEncode(JSON.stringify(obj));
}

function hmacSign(
  data: string,
  secret: string | Buffer,
  algorithm: JWTAlgorithm,
): string {
  const key = typeof secret === 'string' ? Buffer.from(secret, 'utf8') : secret;
  const digest = ALG_DIGEST[algorithm];
  return base64UrlEncode(createHmac(digest, key).update(data).digest());
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Create a signed JWT.
 */
export function createJWT(
  payload: JWTPayload,
  secret: string | Buffer,
  options: JWTOptions = {},
): string {
  const alg: JWTAlgorithm = options.algorithm ?? 'HS256';

  const header: JWTHeader = { alg, typ: 'JWT' };

  const now = Math.floor(Date.now() / 1000);
  const claims: JWTPayload = { ...payload, iat: now };

  if (options.expiresIn !== undefined) {
    claims.exp = now + parseExpiresIn(options.expiresIn);
  }
  if (options.notBefore !== undefined) {
    claims.nbf = now + options.notBefore;
  }
  if (options.issuer !== undefined) {
    claims.iss = options.issuer;
  }
  if (options.audience !== undefined) {
    claims.aud = options.audience;
  }
  if (options.jwtId !== undefined) {
    claims.jti = options.jwtId;
  }

  const headerSegment = encodeSegment(header);
  const payloadSegment = encodeSegment(claims);
  const signingInput = `${headerSegment}.${payloadSegment}`;
  const signature = hmacSign(signingInput, secret, alg);

  return `${signingInput}.${signature}`;
}

/**
 * Verify a JWT and return its decoded payload.
 * Throws an error if the token is invalid, expired, or fails validation.
 */
export function verifyJWT(
  token: string,
  secret: string | Buffer,
  options: JWTVerifyOptions = {},
): JWTPayload {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid JWT: must have three parts');
  }

  const [headerPart, payloadPart, sigPart] = parts as [string, string, string];

  // Decode header
  let header: JWTHeader;
  try {
    header = JSON.parse(base64UrlDecode(headerPart).toString('utf8')) as JWTHeader;
  } catch {
    throw new Error('Invalid JWT: malformed header');
  }

  if (!header.alg || !(header.alg in ALG_DIGEST)) {
    throw new Error(`Invalid JWT: unsupported algorithm "${header.alg}"`);
  }

  // Verify signature
  const signingInput = `${headerPart}.${payloadPart}`;
  const expectedSig = hmacSign(signingInput, secret, header.alg);
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  const actualBuf = Buffer.from(sigPart, 'utf8');

  if (expectedBuf.length !== actualBuf.length || !timingSafeEqual(expectedBuf, actualBuf)) {
    throw new Error('Invalid JWT: signature verification failed');
  }

  // Decode payload
  let payload: JWTPayload;
  try {
    payload = JSON.parse(base64UrlDecode(payloadPart).toString('utf8')) as JWTPayload;
  } catch {
    throw new Error('Invalid JWT: malformed payload');
  }

  const now = Math.floor(Date.now() / 1000);
  const tolerance = options.clockTolerance ?? 0;

  // Check expiration
  if (!options.ignoreExpiration && payload.exp !== undefined) {
    if (now > payload.exp + tolerance) {
      throw new Error('Invalid JWT: token has expired');
    }
  }

  // Check not-before
  if (payload.nbf !== undefined && now < payload.nbf - tolerance) {
    throw new Error('Invalid JWT: token not yet valid');
  }

  // Check issuer
  if (options.issuer !== undefined && payload.iss !== options.issuer) {
    throw new Error(`Invalid JWT: issuer mismatch (expected "${options.issuer}", got "${payload.iss}")`);
  }

  // Check audience
  if (options.audience !== undefined) {
    const expected = Array.isArray(options.audience) ? options.audience : [options.audience];
    const actual = Array.isArray(payload.aud) ? payload.aud : [payload.aud ?? ''];
    const hasMatch = expected.some((e) => actual.includes(e));
    if (!hasMatch) {
      throw new Error('Invalid JWT: audience mismatch');
    }
  }

  return payload;
}

/**
 * Decode a JWT without verifying its signature.
 * Useful for inspecting the header/payload in non-sensitive contexts.
 */
export function decodeJWT(token: string): JWTDecoded {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid JWT: must have three parts');
  }

  const [headerPart, payloadPart, sigPart] = parts as [string, string, string];

  const header = JSON.parse(base64UrlDecode(headerPart).toString('utf8')) as JWTHeader;
  const payload = JSON.parse(base64UrlDecode(payloadPart).toString('utf8')) as JWTPayload;

  return { header, payload, signature: sigPart };
}
