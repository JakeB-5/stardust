// Main App with routing between pages

import React, { useState, useEffect, useCallback } from 'react';
import { Navbar } from './components/Navbar';
import { Home } from './pages/Home';
import { GettingStarted } from './pages/GettingStarted';
import { Packages } from './pages/Packages';
import { PackageDetail } from './pages/PackageDetail';
import { APIReference } from './pages/APIReference';
import { Examples } from './pages/Examples';

// Route types
type Page =
  | 'home'
  | 'getting-started'
  | 'packages'
  | 'packages/:name'
  | 'api-reference'
  | 'examples';

interface Route {
  page: Page | string;
  params?: Record<string, string>;
}

function parsePath(path: string): Route {
  const clean = path.replace(/^#\/?/, '').trim();

  if (!clean || clean === 'home') return { page: 'home' };
  if (clean === 'getting-started') return { page: 'getting-started' };
  if (clean === 'packages') return { page: 'packages' };
  if (clean === 'api-reference') return { page: 'api-reference' };
  if (clean === 'examples') return { page: 'examples' };

  const pkgMatch = clean.match(/^packages\/([a-z-]+)(?:#.*)?$/);
  if (pkgMatch?.[1]) return { page: 'packages/:name', params: { name: pkgMatch[1] } };

  return { page: 'home' };
}

function getNavbarPage(route: Route): string {
  if (route.page === 'packages/:name') return 'packages';
  return route.page as string;
}

const globalStyles = `
  * {
    box-sizing: border-box;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
  }

  html {
    scroll-behavior: smooth;
  }

  body {
    margin: 0;
    padding: 0;
    background: #0a0d18;
    color: #e2e8f0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", sans-serif;
    line-height: 1.5;
  }

  ::-webkit-scrollbar {
    width: 6px;
    height: 6px;
  }

  ::-webkit-scrollbar-track {
    background: #0a0d18;
  }

  ::-webkit-scrollbar-thumb {
    background: #252d45;
    border-radius: 3px;
  }

  ::-webkit-scrollbar-thumb:hover {
    background: #3d4f7c;
  }

  a {
    color: inherit;
    text-decoration: none;
  }

  button {
    font-family: inherit;
  }

  code {
    font-family: "Fira Code", "JetBrains Mono", Consolas, monospace;
  }

  h1, h2, h3, h4, h5, h6 {
    margin: 0;
  }

  p {
    margin: 0;
  }

  ul, ol {
    margin: 0;
    padding: 0;
  }
`;

function injectGlobalStyles() {
  if (typeof document === 'undefined') return;
  const id = 'stardust-docs-global';
  if (document.getElementById(id)) return;
  const style = document.createElement('style');
  style.id = id;
  style.textContent = globalStyles;
  document.head.appendChild(style);
}

export function App() {
  const [route, setRoute] = useState<Route>(() => parsePath(window.location.hash));

  useEffect(() => {
    injectGlobalStyles();
  }, []);

  useEffect(() => {
    const handleHashChange = () => {
      setRoute(parsePath(window.location.hash));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const navigate = useCallback((page: string) => {
    const newHash = page === 'home' ? '' : page;
    window.location.hash = newHash;
    setRoute(parsePath(newHash));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  function renderPage() {
    switch (route.page) {
      case 'home':
        return <Home onNavigate={navigate} />;

      case 'getting-started':
        return <GettingStarted onNavigate={navigate} />;

      case 'packages':
        return <Packages onNavigate={navigate} />;

      case 'packages/:name':
        return (
          <PackageDetail
            packageName={route.params?.['name'] ?? ''}
            onNavigate={navigate}
          />
        );

      case 'api-reference':
        return <APIReference onNavigate={navigate} />;

      case 'examples':
        return <Examples onNavigate={navigate} />;

      default:
        return <Home onNavigate={navigate} />;
    }
  }

  return (
    <div style={{ minHeight: '100vh', background: '#0a0d18' }}>
      <Navbar
        currentPage={getNavbarPage(route)}
        onNavigate={navigate}
      />
      {renderPage()}
    </div>
  );
}
