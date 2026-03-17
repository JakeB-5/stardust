/**
 * web-starter - 404 Not Found Page
 */

import React from 'react';
import { Layout } from '../components/Layout.js';
import { router } from '../lib/router.js';

export function NotFound() {
  return (
    <Layout>
      <div style={{
        textAlign: 'center',
        padding: '6rem 2rem',
        maxWidth: '480px',
        margin: '0 auto',
      }}>
        <div style={{
          fontSize: '6rem',
          fontWeight: '900',
          color: '#e5e7eb',
          lineHeight: 1,
          marginBottom: '1rem',
          userSelect: 'none',
        }}>
          404
        </div>
        <h1 style={{ fontSize: '1.75rem', fontWeight: '700', color: '#111827', margin: '0 0 0.75rem' }}>
          Page not found
        </h1>
        <p style={{ color: '#6b7280', fontSize: '1rem', lineHeight: 1.6, marginBottom: '2rem' }}>
          The page you're looking for doesn't exist or has been moved.
          Check the URL or go back to the home page.
        </p>
        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
          <button
            onClick={() => router.back()}
            style={{
              background: '#fff',
              color: '#374151',
              border: '1px solid #e5e7eb',
              borderRadius: '0.5rem',
              padding: '0.625rem 1.25rem',
              cursor: 'pointer',
              fontSize: '0.875rem',
            }}
          >
            ← Go back
          </button>
          <button
            onClick={() => router.navigate('/')}
            style={{
              background: '#6366f1',
              color: '#fff',
              border: 'none',
              borderRadius: '0.5rem',
              padding: '0.625rem 1.25rem',
              cursor: 'pointer',
              fontSize: '0.875rem',
              fontWeight: '500',
            }}
          >
            Home
          </button>
        </div>

        {/* Decorative stars */}
        <div style={{ marginTop: '3rem', color: '#d1d5db', fontSize: '1.5rem', letterSpacing: '0.5rem' }}>
          ✦ ✦ ✦
        </div>
      </div>
    </Layout>
  );
}
