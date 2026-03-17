/**
 * web-starter - Generic API Hook
 *
 * Manages async data fetching with loading, error, and refetch states.
 * Supports caching, dependency tracking, and manual triggers.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { ApiClientError } from '../lib/api.js';

export interface UseApiState<T> {
  data: T | null;
  isLoading: boolean;
  error: string | null;
  statusCode: number | null;
}

export interface UseApiReturn<T> extends UseApiState<T> {
  refetch: () => Promise<void>;
  mutate: (newData: T | ((prev: T | null) => T)) => void;
  reset: () => void;
}

export interface UseApiOptions {
  /** If false, fetch is not triggered automatically. Default: true */
  enabled?: boolean;
  /** Re-fetch interval in ms. 0 = disabled. */
  pollingInterval?: number;
  /** Called when fetch succeeds */
  onSuccess?: (data: unknown) => void;
  /** Called when fetch fails */
  onError?: (error: string) => void;
}

const INITIAL_STATE = <T>(): UseApiState<T> => ({
  data: null,
  isLoading: false,
  error: null,
  statusCode: null,
});

/**
 * Hook for data fetching with automatic lifecycle management.
 *
 * @example
 * const { data: posts, isLoading, refetch } = useApi(
 *   () => postsApi.list({ page: 1 }),
 *   [page]
 * );
 */
export function useApi<T>(
  fetcher: () => Promise<T>,
  deps: unknown[] = [],
  options: UseApiOptions = {},
): UseApiReturn<T> {
  const { enabled = true, pollingInterval = 0, onSuccess, onError } = options;

  const [state, setState] = useState<UseApiState<T>>(INITIAL_STATE<T>);
  const mountedRef = useRef(true);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const fetchData = useCallback(async () => {
    if (!mountedRef.current) return;

    setState((s) => ({ ...s, isLoading: true, error: null }));

    try {
      const result = await fetcherRef.current();
      if (!mountedRef.current) return;
      setState({ data: result, isLoading: false, error: null, statusCode: 200 });
      onSuccess?.(result);
    } catch (err) {
      if (!mountedRef.current) return;
      const message = err instanceof ApiClientError ? err.message : 'An unexpected error occurred';
      const statusCode = err instanceof ApiClientError ? err.statusCode : null;
      setState({ data: null, isLoading: false, error: message, statusCode });
      onError?.(message);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    fetchData();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchData, enabled]);

  // Polling
  useEffect(() => {
    if (!enabled || !pollingInterval) return;
    const id = setInterval(fetchData, pollingInterval);
    return () => clearInterval(id);
  }, [fetchData, enabled, pollingInterval]);

  const mutate = useCallback((newData: T | ((prev: T | null) => T)) => {
    setState((s) => ({
      ...s,
      data: typeof newData === 'function'
        ? (newData as (prev: T | null) => T)(s.data)
        : newData,
    }));
  }, []);

  const reset = useCallback(() => setState(INITIAL_STATE<T>()), []);

  return { ...state, refetch: fetchData, mutate, reset };
}

/**
 * Hook for mutations (POST, PATCH, DELETE).
 * Returns a trigger function and state tracking.
 */
export interface UseMutationReturn<TInput, TOutput> {
  execute: (input: TInput) => Promise<TOutput>;
  isLoading: boolean;
  error: string | null;
  data: TOutput | null;
  reset: () => void;
}

export function useMutation<TInput, TOutput>(
  mutator: (input: TInput) => Promise<TOutput>,
  options: {
    onSuccess?: (data: TOutput) => void;
    onError?: (error: string) => void;
  } = {},
): UseMutationReturn<TInput, TOutput> {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<TOutput | null>(null);

  const execute = useCallback(async (input: TInput): Promise<TOutput> => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await mutator(input);
      setData(result);
      options.onSuccess?.(result);
      return result;
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : 'Operation failed';
      setError(message);
      options.onError?.(message);
      throw err;
    } finally {
      setIsLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reset = useCallback(() => {
    setIsLoading(false);
    setError(null);
    setData(null);
  }, []);

  return { execute, isLoading, error, data, reset };
}
