/**
 * @stardust/auth - Authentication and Authorization
 *
 * Exports all public APIs for JWT, sessions, OAuth2, password auth, RBAC,
 * middleware, and MFA.
 */

// Types
export type {
  AuthUser,
  JWTAlgorithm,
  JWTClaims,
  JWTSignOptions,
  JWTVerifyOptions,
  JWTServiceConfig,
  Session,
  SessionStore,
  SessionManagerConfig,
  OAuth2ProviderConfig,
  OAuth2AuthUrlOptions,
  OAuth2TokenResponse,
  OAuth2CallbackResult,
  OAuth2ClientConfig,
  OAuth2StoredState,
  OAuth2TokenStore,
  OAuth2UserInfo,
  UserCredentials,
  PasswordAuthStore,
  PasswordAuthConfig,
  RegisterResult,
  LoginResult,
  RoleDefinition,
  RBACStore,
  TOTPSecret,
  BackupCode,
  MFAStore,
  AuthenticateOptions,
  ApiKeyAuthOptions,
  BasicAuthOptions,
} from './types.js';

// JWT
export {
  JWTService,
  JWTError,
  TokenExpiredError,
  TokenBlacklistedError,
  TokenInvalidError,
  MemoryTokenBlacklist,
} from './jwt.js';
export type { TokenBlacklist, DecodedToken } from './jwt.js';

// Session
export {
  SessionManager,
  MemorySessionStore,
  SessionError,
  SessionNotFoundError,
  SessionExpiredError,
} from './session.js';

// OAuth2
export {
  OAuth2Client,
  OAuth2Error,
  OAuth2StateError,
  OAuth2TokenError,
  MemoryOAuth2TokenStore,
  googleProvider,
  githubProvider,
  discordProvider,
} from './oauth2.js';

// Password Auth
export {
  PasswordAuth,
  PasswordAuthError,
  InvalidCredentialsError,
  UserAlreadyExistsError,
  UserNotFoundError,
  InvalidResetTokenError,
  InactiveAccountError,
  MemoryPasswordStore,
} from './password.js';

// RBAC
export {
  RBAC,
  RBACError,
  RoleNotFoundError,
  CircularRoleInheritanceError,
  MemoryRBACStore,
} from './rbac.js';

// Middleware
export {
  authenticate,
  bearerAuth,
  authorize,
  authorizeAny,
  requireRole,
  apiKeyAuth,
  basicAuth,
  optionalAuthenticate,
  currentUser,
  requireUser,
} from './middleware.js';

// MFA
export {
  MFAService,
  MFAError,
  InvalidTOTPCodeError,
  InvalidBackupCodeError,
  MemoryMFAStore,
} from './mfa.js';
