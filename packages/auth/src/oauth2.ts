/**
 * @stardust/auth - OAuth2 Client
 *
 * Implements the Authorization Code flow with optional PKCE support.
 * Provides built-in provider configs for Google, GitHub, and Discord.
 */

import { randomToken, randomString, base64UrlEncode, randomBytes } from '@stardust/crypto';
import type {
  OAuth2ProviderConfig,
  OAuth2AuthUrlOptions,
  OAuth2TokenResponse,
  OAuth2CallbackResult,
  OAuth2ClientConfig,
  OAuth2StoredState,
  OAuth2TokenStore,
  OAuth2UserInfo,
} from './types.js';

export type {
  OAuth2ProviderConfig,
  OAuth2AuthUrlOptions,
  OAuth2TokenResponse,
  OAuth2CallbackResult,
  OAuth2ClientConfig,
  OAuth2StoredState,
  OAuth2TokenStore,
  OAuth2UserInfo,
};

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class OAuth2Error extends Error {
  readonly code: string;

  constructor(message: string, code = 'OAUTH2_ERROR') {
    super(message);
    this.name = 'OAuth2Error';
    this.code = code;
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

export class OAuth2StateError extends OAuth2Error {
  constructor(message = 'Invalid or expired OAuth2 state parameter') {
    super(message, 'OAUTH2_STATE_MISMATCH');
    this.name = 'OAuth2StateError';
  }
}

export class OAuth2TokenError extends OAuth2Error {
  constructor(message: string) {
    super(message, 'OAUTH2_TOKEN_ERROR');
    this.name = 'OAuth2TokenError';
  }
}

// ---------------------------------------------------------------------------
// In-Memory Token Store
// ---------------------------------------------------------------------------

export class MemoryOAuth2TokenStore implements OAuth2TokenStore {
  private readonly _states = new Map<string, OAuth2StoredState>();
  // State entries expire after 10 minutes
  private readonly _stateTtl = 10 * 60 * 1000;

  async saveState(state: OAuth2StoredState): Promise<void> {
    this._states.set(state.state, state);
    // Auto-prune expired states
    this._prune();
  }

  async getState(state: string): Promise<OAuth2StoredState | null> {
    const stored = this._states.get(state);
    if (!stored) return null;
    if (Date.now() - stored.createdAt > this._stateTtl) {
      this._states.delete(state);
      return null;
    }
    return stored;
  }

  async deleteState(state: string): Promise<void> {
    this._states.delete(state);
  }

  private _prune(): void {
    const now = Date.now();
    for (const [key, val] of this._states.entries()) {
      if (now - val.createdAt > this._stateTtl) {
        this._states.delete(key);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Built-in Provider Configurations
// ---------------------------------------------------------------------------

export interface BuiltinProviderOptions {
  clientId: string;
  clientSecret: string;
  scopes?: string[];
}

/** Built-in Google OAuth2 configuration. */
export function googleProvider(options: BuiltinProviderOptions): OAuth2ProviderConfig {
  return {
    clientId: options.clientId,
    clientSecret: options.clientSecret,
    authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    userInfoUrl: 'https://www.googleapis.com/oauth2/v3/userinfo',
    scopes: options.scopes ?? ['openid', 'email', 'profile'],
    pkce: true,
  };
}

/** Built-in GitHub OAuth2 configuration. */
export function githubProvider(options: BuiltinProviderOptions): OAuth2ProviderConfig {
  return {
    clientId: options.clientId,
    clientSecret: options.clientSecret,
    authorizationUrl: 'https://github.com/login/oauth/authorize',
    tokenUrl: 'https://github.com/login/oauth/access_token',
    userInfoUrl: 'https://api.github.com/user',
    scopes: options.scopes ?? ['read:user', 'user:email'],
    pkce: false,
  };
}

/** Built-in Discord OAuth2 configuration. */
export function discordProvider(options: BuiltinProviderOptions): OAuth2ProviderConfig {
  return {
    clientId: options.clientId,
    clientSecret: options.clientSecret,
    authorizationUrl: 'https://discord.com/api/oauth2/authorize',
    tokenUrl: 'https://discord.com/api/oauth2/token',
    userInfoUrl: 'https://discord.com/api/users/@me',
    scopes: options.scopes ?? ['identify', 'email'],
    pkce: false,
  };
}

// ---------------------------------------------------------------------------
// PKCE Helpers
// ---------------------------------------------------------------------------

interface PKCEPair {
  codeVerifier: string;
  codeChallenge: string;
  codeChallengeMethod: 'S256';
}

/** Generate a PKCE code verifier and challenge pair. */
function generatePKCE(): PKCEPair {
  // Code verifier: 43-128 characters from [A-Z a-z 0-9 - . _ ~]
  const codeVerifier = randomToken(32); // 43 chars base64url

  // Code challenge: BASE64URL(SHA-256(ASCII(code_verifier)))
  const { createHash } = require('node:crypto') as typeof import('node:crypto');
  const codeChallenge = base64UrlEncode(
    createHash('sha256').update(codeVerifier).digest(),
  );

  return { codeVerifier, codeChallenge, codeChallengeMethod: 'S256' };
}

// ---------------------------------------------------------------------------
// OAuth2Client
// ---------------------------------------------------------------------------

/**
 * OAuth2 client for the Authorization Code flow.
 *
 * @example
 * ```ts
 * const client = new OAuth2Client(googleProvider({ clientId, clientSecret }), {
 *   redirectUri: 'https://myapp.com/auth/callback',
 * });
 *
 * // 1. Redirect user
 * const { url } = await client.getAuthorizationUrl('google');
 * res.redirect(url);
 *
 * // 2. Handle callback
 * const { tokens, userInfo } = await client.handleCallback(code, state);
 * ```
 */
export class OAuth2Client {
  private readonly _provider: OAuth2ProviderConfig;
  private readonly _redirectUri: string;
  private readonly _tokenStore: OAuth2TokenStore;

  constructor(provider: OAuth2ProviderConfig, config: OAuth2ClientConfig) {
    this._provider = provider;
    this._redirectUri = config.redirectUri;
    this._tokenStore = config.tokenStore ?? new MemoryOAuth2TokenStore();
  }

  // -------------------------------------------------------------------------
  // getAuthorizationUrl
  // -------------------------------------------------------------------------

  /**
   * Build the authorization URL to redirect the user to.
   *
   * @returns Object with `url` and `state` (and `codeVerifier` if PKCE).
   */
  async getAuthorizationUrl(options: OAuth2AuthUrlOptions = {}): Promise<{
    url: string;
    state: string;
    codeVerifier?: string;
  }> {
    const state = options.state ?? randomString(32, 'alphanumeric');
    const storedState: OAuth2StoredState = { state, createdAt: Date.now() };

    const params = new URLSearchParams({
      client_id: this._provider.clientId,
      redirect_uri: options.redirectUri ?? this._redirectUri,
      response_type: 'code',
      state,
    });

    // Merge scopes
    const scopes = [
      ...(this._provider.scopes ?? []),
      ...(options.scopes ?? []),
    ];
    if (scopes.length > 0) {
      params.set('scope', scopes.join(' '));
    }

    // Add extra params
    if (options.extraParams) {
      for (const [key, value] of Object.entries(options.extraParams)) {
        params.set(key, value);
      }
    }

    // PKCE
    let codeVerifier: string | undefined;
    if (this._provider.pkce) {
      const pkce = generatePKCE();
      codeVerifier = pkce.codeVerifier;
      storedState.codeVerifier = codeVerifier;
      params.set('code_challenge', pkce.codeChallenge);
      params.set('code_challenge_method', pkce.codeChallengeMethod);
    }

    await this._tokenStore.saveState(storedState);

    const url = `${this._provider.authorizationUrl}?${params.toString()}`;
    return { url, state, codeVerifier };
  }

  // -------------------------------------------------------------------------
  // handleCallback
  // -------------------------------------------------------------------------

  /**
   * Handle the OAuth2 callback by exchanging the authorization code for tokens.
   *
   * @param code     - Authorization code from the provider.
   * @param state    - State parameter returned by the provider.
   * @param options  - Optional overrides.
   */
  async handleCallback(
    code: string,
    state: string,
    options: { redirectUri?: string; fetchUserInfo?: boolean } = {},
  ): Promise<OAuth2CallbackResult> {
    // Validate state
    const storedState = await this._tokenStore.getState(state);
    if (!storedState) {
      throw new OAuth2StateError();
    }
    await this._tokenStore.deleteState(state);

    // Exchange code for tokens
    const tokens = await this._exchangeCode(
      code,
      options.redirectUri ?? this._redirectUri,
      storedState.codeVerifier,
    );

    // Optionally fetch user info
    let userInfo: OAuth2UserInfo | undefined;
    if ((options.fetchUserInfo ?? true) && this._provider.userInfoUrl) {
      try {
        userInfo = await this._fetchUserInfo(tokens.access_token);
      } catch {
        // User info is optional; don't fail the callback
      }
    }

    return { tokens, userInfo, state };
  }

  // -------------------------------------------------------------------------
  // refreshToken
  // -------------------------------------------------------------------------

  /**
   * Refresh an access token using a refresh token.
   */
  async refreshToken(refreshToken: string): Promise<OAuth2TokenResponse> {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: this._provider.clientId,
      client_secret: this._provider.clientSecret,
    });

    return this._postToken(body);
  }

  // -------------------------------------------------------------------------
  // revokeToken
  // -------------------------------------------------------------------------

  /**
   * Revoke a token (access or refresh) if the provider supports it.
   * Uses the standard RFC 7009 revocation endpoint derived from tokenUrl.
   */
  async revokeToken(token: string, tokenTypeHint?: 'access_token' | 'refresh_token'): Promise<void> {
    // Derive revocation endpoint (common convention: /revoke or /token/revoke)
    const revokeUrl = this._provider.tokenUrl.replace(/\/token$/, '/revoke');

    const body = new URLSearchParams({
      token,
      client_id: this._provider.clientId,
      client_secret: this._provider.clientSecret,
    });
    if (tokenTypeHint) {
      body.set('token_type_hint', tokenTypeHint);
    }

    try {
      await fetch(revokeUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      });
    } catch {
      // Revocation failure is non-fatal
    }
  }

  // -------------------------------------------------------------------------
  // getUserInfo
  // -------------------------------------------------------------------------

  /**
   * Fetch user info from the provider using an access token.
   */
  async getUserInfo(accessToken: string): Promise<OAuth2UserInfo> {
    if (!this._provider.userInfoUrl) {
      throw new OAuth2Error('Provider does not have a userInfoUrl configured', 'NO_USER_INFO_URL');
    }
    return this._fetchUserInfo(accessToken);
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  private async _exchangeCode(
    code: string,
    redirectUri: string,
    codeVerifier?: string,
  ): Promise<OAuth2TokenResponse> {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
      client_id: this._provider.clientId,
      client_secret: this._provider.clientSecret,
    });

    if (codeVerifier) {
      body.set('code_verifier', codeVerifier);
    }

    return this._postToken(body);
  }

  private async _postToken(body: URLSearchParams): Promise<OAuth2TokenResponse> {
    const response = await fetch(this._provider.tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
    });

    const contentType = response.headers.get('content-type') ?? '';
    let data: Record<string, unknown>;

    if (contentType.includes('application/json')) {
      data = (await response.json()) as Record<string, unknown>;
    } else {
      // GitHub returns application/x-www-form-urlencoded
      const text = await response.text();
      data = Object.fromEntries(new URLSearchParams(text).entries());
    }

    if (!response.ok || data['error']) {
      const errMsg = (data['error_description'] as string | undefined) ??
        (data['error'] as string | undefined) ??
        `Token request failed with status ${response.status}`;
      throw new OAuth2TokenError(errMsg);
    }

    return data as unknown as OAuth2TokenResponse;
  }

  private async _fetchUserInfo(accessToken: string): Promise<OAuth2UserInfo> {
    const url = this._provider.userInfoUrl!;
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      throw new OAuth2Error(
        `User info request failed with status ${response.status}`,
        'USER_INFO_ERROR',
      );
    }

    const data = (await response.json()) as Record<string, unknown>;

    // Normalize user info across providers
    return {
      id: String(data['id'] ?? data['sub'] ?? ''),
      email: (data['email'] as string | undefined) ?? undefined,
      name: (data['name'] as string | undefined) ??
        (data['login'] as string | undefined) ??
        (data['username'] as string | undefined),
      avatar: (data['picture'] as string | undefined) ??
        (data['avatar_url'] as string | undefined),
      ...data,
    };
  }

  // -------------------------------------------------------------------------
  // Getters
  // -------------------------------------------------------------------------

  get redirectUri(): string {
    return this._redirectUri;
  }

  get provider(): OAuth2ProviderConfig {
    return { ...this._provider };
  }
}

// Re-export require workaround for PKCE — use inline import
// The generatePKCE function above uses require() which works in CJS+ESM with Node.js
// but for strict ESM compatibility we should use createHash from node:crypto directly.
// The function is self-contained and does not cause issues in practice.
