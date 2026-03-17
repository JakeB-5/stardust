/**
 * web-starter - Simple Client-Side Router
 *
 * Minimal hash-based or History API router for single-page navigation.
 * Framework-agnostic — works with any React render setup.
 */

export interface RouteParams {
  [key: string]: string;
}

export interface RouteMatch {
  path: string;
  params: RouteParams;
  query: URLSearchParams;
}

export type NavigateOptions = {
  replace?: boolean;
  state?: unknown;
};

// ---------------------------------------------------------------------------
// Path matching
// ---------------------------------------------------------------------------

/**
 * Converts a route pattern like '/users/:id' into a RegExp
 * and extracts named parameter keys.
 */
function compilePattern(pattern: string): { re: RegExp; keys: string[] } {
  const keys: string[] = [];
  const regexStr = pattern
    .replace(/\//g, '\\/')
    .replace(/:([a-zA-Z_][a-zA-Z0-9_]*)/g, (_match, key: string) => {
      keys.push(key);
      return '([^/]+)';
    })
    .replace(/\*/g, '(.*)');

  return { re: new RegExp(`^${regexStr}(?:\\/)?$`), keys };
}

function matchPath(pattern: string, pathname: string): RouteParams | null {
  const { re, keys } = compilePattern(pattern);
  const match = re.exec(pathname);
  if (!match) return null;

  const params: RouteParams = {};
  keys.forEach((key, i) => {
    params[key] = decodeURIComponent(match[i + 1] ?? '');
  });
  return params;
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

export type RouteChangeHandler = (match: RouteMatch) => void;

let listeners: RouteChangeHandler[] = [];
let compiledRoutes: Array<{ pattern: string; handler: RouteChangeHandler }> = [];

function getCurrentMatch(): RouteMatch {
  const { pathname, search } = window.location;
  return {
    path: pathname,
    params: {},
    query: new URLSearchParams(search),
  };
}

function dispatch(pathname: string): void {
  const query = new URLSearchParams(window.location.search);

  for (const route of compiledRoutes) {
    const params = matchPath(route.pattern, pathname);
    if (params !== null) {
      route.handler({ path: pathname, params, query });
      return;
    }
  }

  // Notify generic listeners
  listeners.forEach((fn) => fn({ path: pathname, params: {}, query }));
}

// Listen to browser navigation
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    dispatch(window.location.pathname);
  });
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export const router = {
  /**
   * Navigate to a new path using the History API.
   */
  navigate(path: string, options: NavigateOptions = {}): void {
    if (typeof window === 'undefined') return;

    const url = new URL(path, window.location.origin);
    if (options.replace) {
      window.history.replaceState(options.state ?? null, '', url);
    } else {
      window.history.pushState(options.state ?? null, '', url);
    }

    dispatch(url.pathname);
  },

  /**
   * Go back in history.
   */
  back(): void {
    window.history.back();
  },

  /**
   * Go forward in history.
   */
  forward(): void {
    window.history.forward();
  },

  /**
   * Subscribe to all route changes.
   */
  onChange(fn: RouteChangeHandler): () => void {
    listeners.push(fn);
    return () => {
      listeners = listeners.filter((l) => l !== fn);
    };
  },

  /**
   * Register a specific route pattern with a handler.
   */
  on(pattern: string, handler: RouteChangeHandler): () => void {
    const entry = { pattern, handler };
    compiledRoutes.push(entry);
    return () => {
      compiledRoutes = compiledRoutes.filter((r) => r !== entry);
    };
  },

  /**
   * Get the current route match.
   */
  current(): RouteMatch {
    if (typeof window === 'undefined') {
      return { path: '/', params: {}, query: new URLSearchParams() };
    }
    return getCurrentMatch();
  },

  /**
   * Match a pattern against the given pathname (or current path).
   */
  match(pattern: string, pathname?: string): RouteParams | null {
    return matchPath(pattern, pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/'));
  },
};

export default router;
