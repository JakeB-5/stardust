/**
 * web-starter - Protected Route Component
 *
 * Wraps page components that require authentication.
 * Redirects unauthenticated users to the login page.
 */

import React, { useEffect } from 'react';
import { useAuth } from '../hooks/useAuth.js';
import { router } from '../lib/router.js';

interface ProtectedRouteProps {
  children: React.ReactNode;
  /** Required roles — user must have at least one. */
  roles?: string[];
  /** Path to redirect unauthenticated users to. Default: '/login' */
  redirectTo?: string;
}

export function ProtectedRoute({
  children,
  roles,
  redirectTo = '/login',
}: ProtectedRouteProps) {
  const { isAuthenticated, isLoading, user } = useAuth();

  useEffect(() => {
    if (isLoading) return;

    if (!isAuthenticated) {
      const returnTo = encodeURIComponent(window.location.pathname + window.location.search);
      router.navigate(`${redirectTo}?returnTo=${returnTo}`, { replace: true });
      return;
    }

    if (roles && roles.length > 0 && user) {
      const userRoles = user.role ? [user.role] : [];
      const hasRole = roles.some((r) => userRoles.includes(r));
      if (!hasRole) {
        router.navigate('/403', { replace: true });
      }
    }
  }, [isAuthenticated, isLoading, user, roles, redirectTo]);

  if (isLoading) {
    return (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '50vh',
        flexDirection: 'column',
        gap: '1rem',
      }}>
        <div style={{
          width: '40px',
          height: '40px',
          border: '3px solid #e5e7eb',
          borderTopColor: '#6366f1',
          borderRadius: '50%',
          animation: 'spin 0.8s linear infinite',
        }} />
        <p style={{ color: '#6b7280', fontSize: '0.875rem' }}>Verifying session…</p>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  if (roles && roles.length > 0 && user) {
    const userRoles = user.role ? [user.role] : [];
    const hasRole = roles.some((r) => userRoles.includes(r));
    if (!hasRole) {
      return (
        <div style={{ textAlign: 'center', padding: '4rem 2rem' }}>
          <h2 style={{ color: '#ef4444' }}>403 — Forbidden</h2>
          <p style={{ color: '#6b7280' }}>You do not have permission to access this page.</p>
        </div>
      );
    }
  }

  return <>{children}</>;
}
