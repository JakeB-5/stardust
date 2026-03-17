/**
 * web-starter - Home Page
 *
 * Landing page with hero section, feature highlights, and recent posts.
 */

import React from 'react';
import { Layout } from '../components/Layout.js';
import { useAuth } from '../hooks/useAuth.js';
import { useApi } from '../hooks/useApi.js';
import { postsApi } from '../lib/api.js';
import { router } from '../lib/router.js';
import type { Post } from '../types.js';

const FEATURES = [
  {
    icon: '⚡',
    title: 'High Performance',
    description: 'Built on Node.js with zero-dependency HTTP server for maximum throughput.',
  },
  {
    icon: '🔐',
    title: 'Secure by Default',
    description: 'JWT auth, RBAC, rate limiting, and CORS configured out of the box.',
  },
  {
    icon: '🗄️',
    title: 'Flexible Storage',
    description: 'Query builder with migrations, connection pooling, and in-memory testing.',
  },
  {
    icon: '📡',
    title: 'Real-time Ready',
    description: 'WebSocket rooms, presence, and pub/sub channels built in.',
  },
  {
    icon: '✅',
    title: 'Type Safe',
    description: 'End-to-end TypeScript with runtime validation via @stardust/validation.',
  },
  {
    icon: '🧪',
    title: 'Testable',
    description: 'In-memory adapters and factories for fast, deterministic tests.',
  },
];

function PostCard({ post }: { post: Post }) {
  const handleClick = () => router.navigate(`/posts/${post.slug}`);
  return (
    <article
      onClick={handleClick}
      style={{
        background: '#fff',
        border: '1px solid #e5e7eb',
        borderRadius: '0.75rem',
        padding: '1.5rem',
        cursor: 'pointer',
        transition: 'box-shadow 0.15s, transform 0.15s',
      }}
      onMouseEnter={(e) => {
        (e.currentTarget as HTMLElement).style.boxShadow = '0 4px 12px rgba(0,0,0,0.08)';
        (e.currentTarget as HTMLElement).style.transform = 'translateY(-2px)';
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLElement).style.boxShadow = 'none';
        (e.currentTarget as HTMLElement).style.transform = 'none';
      }}
    >
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem', flexWrap: 'wrap' }}>
        {post.tags.slice(0, 3).map((tag) => (
          <span key={tag} style={{
            background: '#ede9fe',
            color: '#6366f1',
            fontSize: '0.75rem',
            fontWeight: '500',
            padding: '0.125rem 0.5rem',
            borderRadius: '9999px',
          }}>
            {tag}
          </span>
        ))}
      </div>
      <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.1rem', color: '#111827' }}>{post.title}</h3>
      <p style={{ margin: '0 0 1rem', color: '#6b7280', fontSize: '0.875rem', lineHeight: 1.6 }}>
        {post.excerpt}
      </p>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: '#9ca3af' }}>
        <span>{new Date(post.createdAt).toLocaleDateString()}</span>
        <span>👁 {post.viewCount.toLocaleString()} views</span>
      </div>
    </article>
  );
}

export function Home() {
  const { isAuthenticated } = useAuth();
  const { data: recentPosts, isLoading } = useApi(
    () => postsApi.getRecent(6),
    [],
  );

  return (
    <Layout>
      {/* Hero */}
      <section style={{
        textAlign: 'center',
        padding: '4rem 1rem',
        background: 'linear-gradient(135deg, #ede9fe 0%, #e0f2fe 100%)',
        borderRadius: '1rem',
        marginBottom: '4rem',
      }}>
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.5rem',
          background: '#ede9fe',
          color: '#6366f1',
          borderRadius: '9999px',
          padding: '0.25rem 1rem',
          fontSize: '0.875rem',
          fontWeight: '500',
          marginBottom: '1.5rem',
        }}>
          <span>✦</span> Stardust Platform v1.0
        </div>
        <h1 style={{ fontSize: '3rem', fontWeight: '800', color: '#111827', margin: '0 0 1rem', lineHeight: 1.2 }}>
          Build faster with<br />
          <span style={{ color: '#6366f1' }}>Stardust</span>
        </h1>
        <p style={{ fontSize: '1.125rem', color: '#4b5563', maxWidth: '540px', margin: '0 auto 2rem', lineHeight: 1.7 }}>
          A modern TypeScript platform with 21 production-ready packages.
          From HTTP to auth, database to real-time — everything you need.
        </p>
        <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center', flexWrap: 'wrap' }}>
          {!isAuthenticated ? (
            <>
              <button
                onClick={() => router.navigate('/register')}
                style={{
                  background: '#6366f1',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '0.5rem',
                  padding: '0.75rem 1.75rem',
                  fontSize: '1rem',
                  fontWeight: '600',
                  cursor: 'pointer',
                }}
              >
                Get started free
              </button>
              <button
                onClick={() => router.navigate('/posts')}
                style={{
                  background: '#fff',
                  color: '#374151',
                  border: '1px solid #e5e7eb',
                  borderRadius: '0.5rem',
                  padding: '0.75rem 1.75rem',
                  fontSize: '1rem',
                  cursor: 'pointer',
                }}
              >
                Read the docs
              </button>
            </>
          ) : (
            <button
              onClick={() => router.navigate('/dashboard')}
              style={{
                background: '#6366f1',
                color: '#fff',
                border: 'none',
                borderRadius: '0.5rem',
                padding: '0.75rem 1.75rem',
                fontSize: '1rem',
                fontWeight: '600',
                cursor: 'pointer',
              }}
            >
              Go to Dashboard
            </button>
          )}
        </div>
      </section>

      {/* Features grid */}
      <section style={{ marginBottom: '4rem' }}>
        <h2 style={{ textAlign: 'center', fontSize: '1.75rem', fontWeight: '700', color: '#111827', marginBottom: '2rem' }}>
          Everything you need, nothing you don't
        </h2>
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
          gap: '1.5rem',
        }}>
          {FEATURES.map((f) => (
            <div key={f.title} style={{
              background: '#fff',
              border: '1px solid #e5e7eb',
              borderRadius: '0.75rem',
              padding: '1.5rem',
            }}>
              <div style={{ fontSize: '2rem', marginBottom: '0.75rem' }}>{f.icon}</div>
              <h3 style={{ margin: '0 0 0.5rem', fontSize: '1rem', fontWeight: '600', color: '#111827' }}>{f.title}</h3>
              <p style={{ margin: 0, color: '#6b7280', fontSize: '0.875rem', lineHeight: 1.6 }}>{f.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Recent posts */}
      <section>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
          <h2 style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#111827' }}>Recent posts</h2>
          <button
            onClick={() => router.navigate('/posts')}
            style={{ background: 'none', border: 'none', color: '#6366f1', cursor: 'pointer', fontWeight: '500' }}
          >
            View all →
          </button>
        </div>

        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '2rem', color: '#6b7280' }}>Loading posts…</div>
        ) : recentPosts && recentPosts.length > 0 ? (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
            gap: '1.5rem',
          }}>
            {recentPosts.map((post) => <PostCard key={post.id} post={post} />)}
          </div>
        ) : (
          <div style={{
            textAlign: 'center',
            padding: '3rem',
            background: '#f9fafb',
            borderRadius: '0.75rem',
            color: '#6b7280',
          }}>
            <p>No posts yet. Be the first to publish!</p>
            {isAuthenticated && (
              <button
                onClick={() => router.navigate('/dashboard')}
                style={{
                  background: '#6366f1',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '0.375rem',
                  padding: '0.5rem 1rem',
                  cursor: 'pointer',
                  marginTop: '1rem',
                }}
              >
                Create post
              </button>
            )}
          </div>
        )}
      </section>
    </Layout>
  );
}
