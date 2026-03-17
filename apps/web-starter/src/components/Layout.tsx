/**
 * web-starter - Main Layout Component
 *
 * Provides the top navbar, optional sidebar, and main content area
 * with responsive layout and authenticated user menu.
 */

import React, { useState } from 'react';
import type { NavItem } from '../types.js';
import { useAuth } from '../hooks/useAuth.js';
import { router } from '../lib/router.js';

interface LayoutProps {
  children: React.ReactNode;
  showSidebar?: boolean;
  title?: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Home', href: '/', exact: true },
  { label: 'Posts', href: '/posts' },
  { label: 'Dashboard', href: '/dashboard' },
];

function NavLink({ item, currentPath }: { item: NavItem; currentPath: string }) {
  const isActive = item.exact
    ? currentPath === item.href
    : currentPath.startsWith(item.href);

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    router.navigate(item.href);
  };

  return (
    <a
      href={item.href}
      onClick={handleClick}
      style={{
        padding: '0.5rem 1rem',
        color: isActive ? '#6366f1' : '#374151',
        fontWeight: isActive ? '600' : '400',
        textDecoration: 'none',
        borderBottom: isActive ? '2px solid #6366f1' : '2px solid transparent',
        transition: 'color 0.15s, border-color 0.15s',
      }}
    >
      {item.label}
    </a>
  );
}

export function Layout({ children, showSidebar = false, title }: LayoutProps) {
  const { user, isAuthenticated, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const currentPath = typeof window !== 'undefined' ? window.location.pathname : '/';

  const handleLogout = async () => {
    await logout();
    router.navigate('/');
  };

  const handleLogin = () => router.navigate('/login');
  const handleRegister = () => router.navigate('/register');
  const handleProfile = () => router.navigate('/profile');

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', fontFamily: 'system-ui, sans-serif' }}>
      {/* Navbar */}
      <header style={{
        background: '#ffffff',
        borderBottom: '1px solid #e5e7eb',
        padding: '0 1.5rem',
        height: '64px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        position: 'sticky',
        top: 0,
        zIndex: 100,
        boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
      }}>
        {/* Logo + nav */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '2rem' }}>
          <a
            href="/"
            onClick={(e) => { e.preventDefault(); router.navigate('/'); }}
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', textDecoration: 'none' }}
          >
            <span style={{ fontSize: '1.5rem' }}>✦</span>
            <span style={{ fontWeight: '700', fontSize: '1.1rem', color: '#111827' }}>Stardust</span>
          </a>
          <nav style={{ display: 'flex', gap: '0.25rem' }}>
            {NAV_ITEMS.map((item) => (
              <NavLink key={item.href} item={item} currentPath={currentPath} />
            ))}
          </nav>
        </div>

        {/* User menu */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', position: 'relative' }}>
          {isAuthenticated && user ? (
            <>
              <button
                onClick={() => setMenuOpen((o) => !o)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  background: 'none',
                  border: '1px solid #e5e7eb',
                  borderRadius: '9999px',
                  padding: '0.25rem 0.75rem',
                  cursor: 'pointer',
                  fontSize: '0.875rem',
                }}
              >
                <div style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  background: '#6366f1',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: '600',
                  fontSize: '0.75rem',
                }}>
                  {user.name.charAt(0).toUpperCase()}
                </div>
                <span>{user.name}</span>
                <span style={{ fontSize: '0.625rem' }}>▼</span>
              </button>

              {menuOpen && (
                <div style={{
                  position: 'absolute',
                  top: '100%',
                  right: 0,
                  background: '#fff',
                  border: '1px solid #e5e7eb',
                  borderRadius: '0.5rem',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                  minWidth: '180px',
                  zIndex: 200,
                  padding: '0.5rem',
                }}>
                  <button onClick={handleProfile} style={menuItemStyle}>
                    Profile
                  </button>
                  {user.role === 'admin' && (
                    <button onClick={() => { router.navigate('/dashboard'); setMenuOpen(false); }} style={menuItemStyle}>
                      Dashboard
                    </button>
                  )}
                  <hr style={{ margin: '0.25rem 0', border: 'none', borderTop: '1px solid #f3f4f6' }} />
                  <button onClick={handleLogout} style={{ ...menuItemStyle, color: '#ef4444' }}>
                    Log out
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <button onClick={handleLogin} style={outlineButtonStyle}>Log in</button>
              <button onClick={handleRegister} style={primaryButtonStyle}>Sign up</button>
            </>
          )}
        </div>
      </header>

      {/* Page title */}
      {title && (
        <div style={{ background: '#f9fafb', borderBottom: '1px solid #e5e7eb', padding: '1rem 1.5rem' }}>
          <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#111827' }}>{title}</h1>
        </div>
      )}

      {/* Content area */}
      <div style={{ flex: 1, display: 'flex' }}>
        {showSidebar && (
          <aside style={{
            width: '240px',
            flexShrink: 0,
            background: '#f9fafb',
            borderRight: '1px solid #e5e7eb',
            padding: '1.5rem 1rem',
          }}>
            {/* Sidebar slot — children can inject via portal or layout variant */}
          </aside>
        )}
        <main style={{ flex: 1, padding: '2rem 1.5rem', maxWidth: '1200px', margin: '0 auto', width: '100%' }}>
          {children}
        </main>
      </div>

      {/* Footer */}
      <footer style={{
        background: '#111827',
        color: '#9ca3af',
        padding: '1.5rem',
        textAlign: 'center',
        fontSize: '0.875rem',
      }}>
        <p style={{ margin: 0 }}>
          Built with <strong style={{ color: '#6366f1' }}>Stardust</strong> — the modern TypeScript platform
        </p>
      </footer>
    </div>
  );
}

const menuItemStyle: React.CSSProperties = {
  display: 'block',
  width: '100%',
  textAlign: 'left',
  background: 'none',
  border: 'none',
  padding: '0.5rem 0.75rem',
  borderRadius: '0.375rem',
  cursor: 'pointer',
  fontSize: '0.875rem',
  color: '#374151',
};

const primaryButtonStyle: React.CSSProperties = {
  background: '#6366f1',
  color: '#fff',
  border: 'none',
  borderRadius: '0.375rem',
  padding: '0.5rem 1rem',
  cursor: 'pointer',
  fontSize: '0.875rem',
  fontWeight: '500',
};

const outlineButtonStyle: React.CSSProperties = {
  background: 'none',
  color: '#374151',
  border: '1px solid #e5e7eb',
  borderRadius: '0.375rem',
  padding: '0.5rem 1rem',
  cursor: 'pointer',
  fontSize: '0.875rem',
};
