/**
 * web-starter - Main App Component
 *
 * Root component that wires up client-side routing and renders the
 * appropriate page based on the current URL path.
 */

import React, { useState, useEffect } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary.js';
import { Home } from './pages/Home.js';
import { Login } from './pages/Login.js';
import { Register } from './pages/Register.js';
import { Dashboard } from './pages/Dashboard.js';
import { Profile } from './pages/Profile.js';
import { NotFound } from './pages/NotFound.js';
import { router } from './lib/router.js';

type RouteKey =
  | '/'
  | '/login'
  | '/register'
  | '/dashboard'
  | '/profile'
  | '/404';

function matchRoute(pathname: string): RouteKey {
  if (pathname === '/') return '/';
  if (pathname === '/login') return '/login';
  if (pathname === '/register') return '/register';
  if (pathname === '/dashboard') return '/dashboard';
  if (pathname === '/profile') return '/profile';
  return '/404';
}

function CurrentPage({ route }: { route: RouteKey }) {
  switch (route) {
    case '/': return <Home />;
    case '/login': return <Login />;
    case '/register': return <Register />;
    case '/dashboard': return <Dashboard />;
    case '/profile': return <Profile />;
    default: return <NotFound />;
  }
}

export function App() {
  const [currentRoute, setCurrentRoute] = useState<RouteKey>(() => {
    if (typeof window === 'undefined') return '/';
    return matchRoute(window.location.pathname);
  });

  useEffect(() => {
    // Subscribe to route changes
    const unsubscribe = router.onChange(({ path }) => {
      setCurrentRoute(matchRoute(path));
    });

    // Handle browser back/forward
    const handlePopState = () => {
      setCurrentRoute(matchRoute(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);

    return () => {
      unsubscribe();
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  return (
    <ErrorBoundary>
      <CurrentPage route={currentRoute} />
    </ErrorBoundary>
  );
}
