import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  OAuth2Client,
  OAuth2Error,
  OAuth2StateError,
  OAuth2TokenError,
  MemoryOAuth2TokenStore,
  googleProvider,
  githubProvider,
  discordProvider,
} from '../oauth2.js';
import type { OAuth2ProviderConfig } from '../types.js';

// ---------------------------------------------------------------------------
// Test provider config
// ---------------------------------------------------------------------------

const TEST_PROVIDER: OAuth2ProviderConfig = {
  clientId: 'test-client-id',
  clientSecret: 'test-client-secret',
  authorizationUrl: 'https://provider.example.com/auth',
  tokenUrl: 'https://provider.example.com/token',
  userInfoUrl: 'https://provider.example.com/userinfo',
  scopes: ['read', 'profile'],
  pkce: false,
};

const TEST_REDIRECT_URI = 'https://myapp.example.com/callback';

describe('MemoryOAuth2TokenStore', () => {
  let store: MemoryOAuth2TokenStore;

  beforeEach(() => {
    store = new MemoryOAuth2TokenStore();
  });

  it('saves and retrieves state', async () => {
    await store.saveState({ state: 'abc123', createdAt: Date.now() });
    const found = await store.getState('abc123');
    expect(found).not.toBeNull();
    expect(found!.state).toBe('abc123');
  });

  it('returns null for unknown state', async () => {
    expect(await store.getState('unknown')).toBeNull();
  });

  it('deletes state after retrieval', async () => {
    await store.saveState({ state: 'del-me', createdAt: Date.now() });
    await store.deleteState('del-me');
    expect(await store.getState('del-me')).toBeNull();
  });

  it('returns null for expired state', async () => {
    await store.saveState({ state: 'expired', createdAt: Date.now() - 11 * 60 * 1000 });
    expect(await store.getState('expired')).toBeNull();
  });
});

describe('Built-in provider configs', () => {
  it('googleProvider has correct authorizationUrl', () => {
    const config = googleProvider({ clientId: 'cid', clientSecret: 'csec' });
    expect(config.authorizationUrl).toContain('accounts.google.com');
  });

  it('googleProvider enables pkce', () => {
    const config = googleProvider({ clientId: 'cid', clientSecret: 'csec' });
    expect(config.pkce).toBe(true);
  });

  it('githubProvider has correct tokenUrl', () => {
    const config = githubProvider({ clientId: 'cid', clientSecret: 'csec' });
    expect(config.tokenUrl).toContain('github.com');
  });

  it('discordProvider has correct authorizationUrl', () => {
    const config = discordProvider({ clientId: 'cid', clientSecret: 'csec' });
    expect(config.authorizationUrl).toContain('discord.com');
  });

  it('allows custom scopes to be overridden', () => {
    const config = googleProvider({ clientId: 'cid', clientSecret: 'csec', scopes: ['openid'] });
    expect(config.scopes).toEqual(['openid']);
  });
});

describe('OAuth2Client', () => {
  let client: OAuth2Client;

  beforeEach(() => {
    client = new OAuth2Client(TEST_PROVIDER, { redirectUri: TEST_REDIRECT_URI });
  });

  // -------------------------------------------------------------------------
  // getAuthorizationUrl
  // -------------------------------------------------------------------------

  describe('getAuthorizationUrl', () => {
    it('returns a URL containing the provider authorizationUrl', async () => {
      const { url } = await client.getAuthorizationUrl();
      expect(url).toContain('provider.example.com/auth');
    });

    it('includes client_id in URL', async () => {
      const { url } = await client.getAuthorizationUrl();
      expect(url).toContain('client_id=test-client-id');
    });

    it('includes redirect_uri in URL', async () => {
      const { url } = await client.getAuthorizationUrl();
      expect(url).toContain(encodeURIComponent(TEST_REDIRECT_URI));
    });

    it('includes state parameter', async () => {
      const { url, state } = await client.getAuthorizationUrl();
      expect(url).toContain(`state=${state}`);
    });

    it('generates unique state values', async () => {
      const { state: s1 } = await client.getAuthorizationUrl();
      const { state: s2 } = await client.getAuthorizationUrl();
      expect(s1).not.toBe(s2);
    });

    it('includes provider scopes', async () => {
      const { url } = await client.getAuthorizationUrl();
      expect(url).toContain('scope=');
      expect(url).toContain('read');
    });

    it('merges extra scopes', async () => {
      const { url } = await client.getAuthorizationUrl({ scopes: ['write'] });
      expect(url).toContain('write');
    });

    it('accepts custom state', async () => {
      const { state } = await client.getAuthorizationUrl({ state: 'my-state' });
      expect(state).toBe('my-state');
    });

    it('adds PKCE parameters for pkce=true provider', async () => {
      const pkceProvider = { ...TEST_PROVIDER, pkce: true };
      const pkceClient = new OAuth2Client(pkceProvider, { redirectUri: TEST_REDIRECT_URI });
      const { url, codeVerifier } = await pkceClient.getAuthorizationUrl();
      expect(url).toContain('code_challenge=');
      expect(url).toContain('code_challenge_method=S256');
      expect(codeVerifier).toBeTruthy();
    });
  });

  // -------------------------------------------------------------------------
  // handleCallback
  // -------------------------------------------------------------------------

  describe('handleCallback', () => {
    it('throws OAuth2StateError for unknown state', async () => {
      await expect(client.handleCallback('code123', 'bad-state')).rejects.toThrow(OAuth2StateError);
    });

    it('exchanges code for tokens', async () => {
      const { state } = await client.getAuthorizationUrl();

      const mockTokenResponse = {
        access_token: 'access-token-value',
        token_type: 'Bearer',
        expires_in: 3600,
      };

      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => mockTokenResponse,
      } as unknown as Response);

      const result = await client.handleCallback('auth-code', state, { fetchUserInfo: false });
      expect(result.tokens.access_token).toBe('access-token-value');
      expect(result.state).toBe(state);
    });

    it('throws OAuth2TokenError on provider error response', async () => {
      const { state } = await client.getAuthorizationUrl();

      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 400,
        headers: { get: () => 'application/json' },
        json: async () => ({ error: 'invalid_grant', error_description: 'Code expired' }),
      } as unknown as Response);

      await expect(client.handleCallback('bad-code', state, { fetchUserInfo: false }))
        .rejects.toThrow(OAuth2TokenError);
    });
  });

  // -------------------------------------------------------------------------
  // refreshToken
  // -------------------------------------------------------------------------

  describe('refreshToken', () => {
    it('sends a refresh_token grant request', async () => {
      const mockTokenResponse = {
        access_token: 'new-access-token',
        token_type: 'Bearer',
        expires_in: 3600,
      };

      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => mockTokenResponse,
      } as unknown as Response);

      const tokens = await client.refreshToken('refresh-token-value');
      expect(tokens.access_token).toBe('new-access-token');

      const fetchCall = (global.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
      const body = new URLSearchParams(fetchCall[1].body as string);
      expect(body.get('grant_type')).toBe('refresh_token');
      expect(body.get('refresh_token')).toBe('refresh-token-value');
    });
  });

  // -------------------------------------------------------------------------
  // getUserInfo
  // -------------------------------------------------------------------------

  describe('getUserInfo', () => {
    it('fetches user info with bearer token', async () => {
      const mockUserInfo = { id: '42', email: 'user@example.com', name: 'Test User' };

      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: true,
        json: async () => mockUserInfo,
      } as unknown as Response);

      const info = await client.getUserInfo('my-access-token');
      expect(info.id).toBe('42');
      expect(info.email).toBe('user@example.com');
    });

    it('throws OAuth2Error for providers without userInfoUrl', async () => {
      const noUserInfoProvider = { ...TEST_PROVIDER, userInfoUrl: undefined };
      const c = new OAuth2Client(noUserInfoProvider, { redirectUri: TEST_REDIRECT_URI });
      await expect(c.getUserInfo('token')).rejects.toThrow(OAuth2Error);
    });
  });
});
