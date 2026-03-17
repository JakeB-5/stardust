/**
 * web-starter - Authentication Hook
 *
 * Manages authentication state, login, logout, and registration.
 * Persists tokens to localStorage and syncs across tabs.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import type { User, TokenPair, AuthState } from '../types.js';
import { authApi, ApiClientError } from '../lib/api.js';

// ---------------------------------------------------------------------------
// Initial state
// ---------------------------------------------------------------------------

function loadInitialState(): AuthState {
  try {
    const tokensRaw = localStorage.getItem('stardust:tokens');
    const userRaw = localStorage.getItem('stardust:user');

    if (tokensRaw && userRaw) {
      return {
        user: JSON.parse(userRaw) as User,
        tokens: JSON.parse(tokensRaw) as TokenPair,
        isAuthenticated: true,
        isLoading: true, // Will verify on mount
      };
    }
  } catch { /* ignore */ }

  return {
    user: null,
    tokens: null,
    isAuthenticated: false,
    isLoading: false,
  };
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export interface UseAuthReturn extends AuthState {
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  refreshSession: () => Promise<boolean>;
  error: string | null;
  clearError: () => void;
}

export function useAuth(): UseAuthReturn {
  const [state, setState] = useState<AuthState>(loadInitialState);
  const [error, setError] = useState<string | null>(null);
  const initRef = useRef(false);

  // Verify session on mount
  useEffect(() => {
    if (initRef.current) return;
    initRef.current = true;

    const tokens = localStorage.getItem('stardust:tokens');
    if (!tokens) {
      setState((s) => ({ ...s, isLoading: false }));
      return;
    }

    authApi.me()
      .then((user) => {
        localStorage.setItem('stardust:user', JSON.stringify(user));
        setState({
          user,
          tokens: JSON.parse(tokens) as TokenPair,
          isAuthenticated: true,
          isLoading: false,
        });
      })
      .catch(() => {
        localStorage.removeItem('stardust:tokens');
        localStorage.removeItem('stardust:user');
        setState({ user: null, tokens: null, isAuthenticated: false, isLoading: false });
      });
  }, []);

  // Listen for logout events (from API client on 401)
  useEffect(() => {
    const handler = () => {
      setState({ user: null, tokens: null, isAuthenticated: false, isLoading: false });
    };
    window.addEventListener('stardust:logout', handler);
    return () => window.removeEventListener('stardust:logout', handler);
  }, []);

  // Cross-tab sync
  useEffect(() => {
    const handler = (e: StorageEvent) => {
      if (e.key === 'stardust:tokens' && !e.newValue) {
        setState({ user: null, tokens: null, isAuthenticated: false, isLoading: false });
      }
    };
    window.addEventListener('storage', handler);
    return () => window.removeEventListener('storage', handler);
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<void> => {
    setError(null);
    setState((s) => ({ ...s, isLoading: true }));
    try {
      const { user, tokens } = await authApi.login({ email, password });
      localStorage.setItem('stardust:user', JSON.stringify(user));
      setState({ user, tokens, isAuthenticated: true, isLoading: false });
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Login failed';
      setError(msg);
      setState((s) => ({ ...s, isLoading: false }));
      throw err;
    }
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    try {
      await authApi.logout();
    } finally {
      localStorage.removeItem('stardust:user');
      setState({ user: null, tokens: null, isAuthenticated: false, isLoading: false });
    }
  }, []);

  const register = useCallback(async (name: string, email: string, password: string): Promise<void> => {
    setError(null);
    setState((s) => ({ ...s, isLoading: true }));
    try {
      const { user, tokens } = await authApi.register({
        name,
        email,
        password,
        confirmPassword: password,
      });
      localStorage.setItem('stardust:user', JSON.stringify(user));
      setState({ user, tokens, isAuthenticated: true, isLoading: false });
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Registration failed';
      setError(msg);
      setState((s) => ({ ...s, isLoading: false }));
      throw err;
    }
  }, []);

  const refreshSession = useCallback(async (): Promise<boolean> => {
    const tokensRaw = localStorage.getItem('stardust:tokens');
    if (!tokensRaw) return false;
    const tokens = JSON.parse(tokensRaw) as TokenPair;
    const newTokens = await authApi.refresh(tokens.refreshToken);
    if (!newTokens) {
      setState({ user: null, tokens: null, isAuthenticated: false, isLoading: false });
      return false;
    }
    setState((s) => ({ ...s, tokens: newTokens }));
    return true;
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return { ...state, login, logout, register, refreshSession, error, clearError };
}
