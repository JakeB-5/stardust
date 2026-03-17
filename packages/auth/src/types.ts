/**
 * @stardust/auth - Types and Interfaces
 *
 * Core type definitions for authentication and authorization.
 */

// ---------------------------------------------------------------------------
// Auth User
// ---------------------------------------------------------------------------

/** Represents an authenticated user identity. */
export interface AuthUser {
  id: string;
  email?: string;
  roles?: string[];
  permissions?: string[];
  [key: string]: unknown;
}

// ---------------------------------------------------------------------------
// JWT Types
// ---------------------------------------------------------------------------

export type JWTAlgorithm = 'HS256' | 'HS384' | 'HS512';

export interface JWTClaims {
  /** Issuer */
  iss?: string;
  /** Subject (user id) */
  sub?: string;
  /** Audience */
  aud?: string | string[];
  /** Expiration time (Unix seconds) */
  exp?: number;
  /** Not before (Unix seconds) */
  nbf?: number;
  /** Issued at (Unix seconds) */
  iat?: number;
  /** JWT ID */
  jti?: string;
  /** Custom claims */
  [key: string]: unknown;
}

export interface JWTSignOptions {
  /** HMAC algorithm. Default: 'HS256' */
  algorithm?: JWTAlgorithm;
  /** Lifetime: seconds or string like '1h', '7d' */
  expiresIn?: number | string;
  /** Issuer claim */
  issuer?: string;
  /** Audience claim */
  audience?: string | string[];
  /** Not-before offset in seconds from now */
  notBefore?: number;
  /** Custom JWT ID (auto-generated if omitted) */
  jwtId?: string;
}

export interface JWTVerifyOptions {
  /** Expected issuer */
  issuer?: string;
  /** Expected audience */
  audience?: string | string[];
  /** Clock tolerance in seconds. Default: 0 */
  clockTolerance?: number;
  /** Skip expiration check. Default: false */
  ignoreExpiration?: boolean;
}

export interface JWTServiceConfig {
  /** HMAC secret used to sign/verify tokens */
  secret: string | Buffer;
  /** Default algorithm. Default: 'HS256' */
  algorithm?: JWTAlgorithm;
  /** Default expiry. Default: '1h' */
  expiresIn?: number | string;
  /** Default issuer */
  issuer?: string;
  /** Default audience */
  audience?: string | string[];
}

// ---------------------------------------------------------------------------
// Session Types
// ---------------------------------------------------------------------------

export interface Session {
  /** Unique session identifier */
  id: string;
  /** User ID this session belongs to */
  userId: string;
  /** Arbitrary session data */
  data: Record<string, unknown>;
  /** Creation timestamp (ms) */
  createdAt: number;
  /** Last accessed timestamp (ms) */
  lastAccessedAt: number;
  /** Expiry timestamp (ms), undefined means no expiry */
  expiresAt?: number;
}

export interface SessionStore {
  get(sessionId: string): Promise<Session | null>;
  set(session: Session): Promise<void>;
  delete(sessionId: string): Promise<void>;
  deleteByUserId(userId: string): Promise<void>;
  touch(sessionId: string, expiresAt?: number): Promise<void>;
}

export interface SessionManagerConfig {
  /** Session lifetime in seconds. Default: 86400 (24 h) */
  ttl?: number;
  /** Auto-renew session on access. Default: true */
  rolling?: boolean;
  /** Store implementation. Defaults to MemorySessionStore */
  store?: SessionStore;
  /** Cookie name. Default: 'sid' */
  cookieName?: string;
}

// ---------------------------------------------------------------------------
// OAuth2 Types
// ---------------------------------------------------------------------------

export interface OAuth2TokenResponse {
  access_token: string;
  token_type: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  id_token?: string;
  [key: string]: unknown;
}

export interface OAuth2UserInfo {
  id: string;
  email?: string;
  name?: string;
  avatar?: string;
  [key: string]: unknown;
}

export interface OAuth2ProviderConfig {
  /** OAuth2 client ID */
  clientId: string;
  /** OAuth2 client secret */
  clientSecret: string;
  /** Authorization endpoint URL */
  authorizationUrl: string;
  /** Token endpoint URL */
  tokenUrl: string;
  /** User-info endpoint URL */
  userInfoUrl?: string;
  /** Default scopes */
  scopes?: string[];
  /** Whether PKCE is required. Default: false */
  pkce?: boolean;
}

export interface OAuth2AuthUrlOptions {
  /** Scopes to request (merged with provider defaults) */
  scopes?: string[];
  /** State parameter (auto-generated if omitted) */
  state?: string;
  /** Redirect URI */
  redirectUri?: string;
  /** Additional query parameters */
  extraParams?: Record<string, string>;
}

export interface OAuth2CallbackResult {
  tokens: OAuth2TokenResponse;
  userInfo?: OAuth2UserInfo;
  state: string;
}

export interface OAuth2ClientConfig {
  /** Redirect URI used for the authorization code flow */
  redirectUri: string;
  /** Token storage implementation */
  tokenStore?: OAuth2TokenStore;
}

export interface OAuth2StoredState {
  state: string;
  codeVerifier?: string;
  createdAt: number;
}

export interface OAuth2TokenStore {
  saveState(state: OAuth2StoredState): Promise<void>;
  getState(state: string): Promise<OAuth2StoredState | null>;
  deleteState(state: string): Promise<void>;
}

// ---------------------------------------------------------------------------
// Password Auth Types
// ---------------------------------------------------------------------------

export interface UserCredentials {
  /** Unique user identifier */
  id: string;
  email: string;
  /** Hashed password */
  passwordHash: string;
  /** Whether the account is active */
  active?: boolean;
  [key: string]: unknown;
}

export interface PasswordAuthStore {
  findByEmail(email: string): Promise<UserCredentials | null>;
  findById(id: string): Promise<UserCredentials | null>;
  create(email: string, passwordHash: string): Promise<UserCredentials>;
  updatePassword(userId: string, passwordHash: string): Promise<void>;
  saveResetToken(userId: string, tokenHash: string, expiresAt: number): Promise<void>;
  getResetToken(tokenHash: string): Promise<{ userId: string; expiresAt: number } | null>;
  deleteResetToken(tokenHash: string): Promise<void>;
}

export interface PasswordAuthConfig {
  /** Store implementation */
  store?: PasswordAuthStore;
  /** JWT service for issuing tokens on login */
  jwtService?: import('./jwt.js').JWTService;
  /** Session manager for session-based auth */
  sessionManager?: import('./session.js').SessionManager;
  /** Password reset token TTL in seconds. Default: 3600 */
  resetTokenTtl?: number;
  /** Issue JWT tokens instead of sessions. Default: true */
  useJwt?: boolean;
}

export interface RegisterResult {
  user: UserCredentials;
  token?: string;
  sessionId?: string;
}

export interface LoginResult {
  user: UserCredentials;
  token?: string;
  sessionId?: string;
}

// ---------------------------------------------------------------------------
// RBAC Types
// ---------------------------------------------------------------------------

export interface RoleDefinition {
  name: string;
  permissions: string[];
  /** Roles this role inherits from */
  inherits?: string[];
}

export interface UserRoleAssignment {
  userId: string;
  roles: Set<string>;
}

export interface RBACStore {
  getUserRoles(userId: string): Promise<string[]>;
  assignRole(userId: string, role: string): Promise<void>;
  removeRole(userId: string, role: string): Promise<void>;
  clearRoles(userId: string): Promise<void>;
}

// ---------------------------------------------------------------------------
// MFA Types
// ---------------------------------------------------------------------------

export interface TOTPSecret {
  /** Base32-encoded secret */
  secret: string;
  /** Algorithm. Default: SHA1 */
  algorithm: 'SHA1' | 'SHA256' | 'SHA512';
  /** Digits in the OTP. Default: 6 */
  digits: number;
  /** Period in seconds. Default: 30 */
  period: number;
}

export interface BackupCode {
  code: string;
  used: boolean;
}

export interface MFAStore {
  saveBackupCodes(userId: string, codes: BackupCode[]): Promise<void>;
  getBackupCodes(userId: string): Promise<BackupCode[]>;
  markBackupCodeUsed(userId: string, code: string): Promise<void>;
}

// ---------------------------------------------------------------------------
// Middleware Types
// ---------------------------------------------------------------------------

export interface AuthenticateOptions {
  /** Where to extract the token from. Default: ['bearer', 'cookie', 'query'] */
  from?: Array<'bearer' | 'cookie' | 'query' | 'basic'>;
  /** Cookie name. Default: 'token' */
  cookieName?: string;
  /** Query param name. Default: 'token' */
  queryParam?: string;
  /** Whether missing auth results in 401. Default: true */
  required?: boolean;
  /** JWT verify options */
  jwtOptions?: JWTVerifyOptions;
}

export interface ApiKeyAuthOptions {
  /** Function to validate an API key, returns user or null */
  validate: (key: string) => Promise<AuthUser | null> | AuthUser | null;
  /** Where to look for the key. Default: ['header', 'query'] */
  from?: Array<'header' | 'query'>;
  /** Header name. Default: 'x-api-key' */
  headerName?: string;
  /** Query param name. Default: 'api_key' */
  queryParam?: string;
}

export interface BasicAuthOptions {
  /** Function to validate credentials, returns user or null */
  validate: (username: string, password: string) => Promise<AuthUser | null> | AuthUser | null;
  /** Realm shown in WWW-Authenticate header. Default: 'Restricted' */
  realm?: string;
}
