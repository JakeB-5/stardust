/**
 * web-starter - Dashboard Page
 *
 * Shows user stats, recent posts, and quick actions.
 * Protected — requires authentication.
 */

import React, { useState } from 'react';
import { Layout } from '../components/Layout.js';
import { ProtectedRoute } from '../components/ProtectedRoute.js';
import { useAuth } from '../hooks/useAuth.js';
import { useApi, useMutation } from '../hooks/useApi.js';
import { postsApi } from '../lib/api.js';
import { router } from '../lib/router.js';
import type { Post, DashboardStats } from '../types.js';

function StatCard({ label, value, icon, color }: { label: string; value: number | string; icon: string; color: string }) {
  return (
    <div style={{
      background: '#fff',
      border: '1px solid #e5e7eb',
      borderRadius: '0.75rem',
      padding: '1.5rem',
      display: 'flex',
      alignItems: 'center',
      gap: '1rem',
    }}>
      <div style={{
        width: '48px', height: '48px', borderRadius: '0.75rem',
        background: color, display: 'flex', alignItems: 'center',
        justifyContent: 'center', fontSize: '1.5rem', flexShrink: 0,
      }}>
        {icon}
      </div>
      <div>
        <p style={{ margin: 0, fontSize: '0.875rem', color: '#6b7280' }}>{label}</p>
        <p style={{ margin: 0, fontSize: '1.75rem', fontWeight: '700', color: '#111827' }}>
          {typeof value === 'number' ? value.toLocaleString() : value}
        </p>
      </div>
    </div>
  );
}

function PostRow({ post, onDelete }: { post: Post; onDelete: (id: string) => void }) {
  const statusColors: Record<string, string> = {
    published: '#dcfce7',
    draft: '#fef9c3',
    archived: '#f3f4f6',
  };
  const statusTextColors: Record<string, string> = {
    published: '#16a34a',
    draft: '#ca8a04',
    archived: '#6b7280',
  };

  return (
    <tr>
      <td style={{ padding: '0.75rem 1rem', color: '#111827', fontWeight: '500' }}>
        <button
          onClick={() => router.navigate(`/posts/${post.slug}`)}
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#111827', fontWeight: '500', textDecoration: 'underline', padding: 0 }}
        >
          {post.title}
        </button>
      </td>
      <td style={{ padding: '0.75rem 1rem' }}>
        <span style={{
          background: statusColors[post.status] ?? '#f3f4f6',
          color: statusTextColors[post.status] ?? '#6b7280',
          padding: '0.125rem 0.625rem',
          borderRadius: '9999px',
          fontSize: '0.75rem',
          fontWeight: '500',
        }}>
          {post.status}
        </span>
      </td>
      <td style={{ padding: '0.75rem 1rem', color: '#6b7280', fontSize: '0.875rem' }}>
        {post.viewCount.toLocaleString()}
      </td>
      <td style={{ padding: '0.75rem 1rem', color: '#6b7280', fontSize: '0.875rem' }}>
        {new Date(post.updatedAt).toLocaleDateString()}
      </td>
      <td style={{ padding: '0.75rem 1rem' }}>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          {post.status === 'draft' && (
            <button
              onClick={() => postsApi.publish(post.id)}
              style={{ ...actionBtn, background: '#d1fae5', color: '#059669' }}
            >
              Publish
            </button>
          )}
          <button
            onClick={() => onDelete(post.id)}
            style={{ ...actionBtn, background: '#fee2e2', color: '#dc2626' }}
          >
            Delete
          </button>
        </div>
      </td>
    </tr>
  );
}

const actionBtn: React.CSSProperties = {
  border: 'none', borderRadius: '0.375rem',
  padding: '0.25rem 0.625rem', fontSize: '0.75rem',
  cursor: 'pointer', fontWeight: '500',
};

export function Dashboard() {
  const { user } = useAuth();
  const [showNewPostForm, setShowNewPostForm] = useState(false);
  const [newPostTitle, setNewPostTitle] = useState('');
  const [newPostContent, setNewPostContent] = useState('');

  const { data: myPosts, isLoading, refetch } = useApi(
    () => postsApi.list({ authorId: user?.id, limit: 20 }),
    [user?.id],
    { enabled: !!user?.id },
  );

  const { execute: createPost, isLoading: creating } = useMutation(
    (data: { title: string; content: string }) => postsApi.create(data),
    { onSuccess: () => { setShowNewPostForm(false); setNewPostTitle(''); setNewPostContent(''); refetch(); } },
  );

  const { execute: deletePost } = useMutation(
    (id: string) => postsApi.delete(id),
    { onSuccess: () => refetch() },
  );

  const posts = myPosts?.data ?? [];

  const stats: DashboardStats = {
    totalPosts: posts.length,
    publishedPosts: posts.filter((p) => p.status === 'published').length,
    draftPosts: posts.filter((p) => p.status === 'draft').length,
    totalViews: posts.reduce((sum, p) => sum + p.viewCount, 0),
  };

  return (
    <ProtectedRoute>
      <Layout title="Dashboard">
        {/* Welcome */}
        <div style={{ marginBottom: '2rem' }}>
          <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.25rem', color: '#111827' }}>
            Welcome back, {user?.name}! 👋
          </h2>
          <p style={{ margin: 0, color: '#6b7280', fontSize: '0.875rem' }}>
            Here's an overview of your content.
          </p>
        </div>

        {/* Stats */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
          gap: '1rem',
          marginBottom: '2rem',
        }}>
          <StatCard label="Total posts" value={stats.totalPosts} icon="📝" color="#ede9fe" />
          <StatCard label="Published" value={stats.publishedPosts} icon="✅" color="#d1fae5" />
          <StatCard label="Drafts" value={stats.draftPosts} icon="📋" color="#fef9c3" />
          <StatCard label="Total views" value={stats.totalViews} icon="👁" color="#dbeafe" />
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
          <button
            onClick={() => setShowNewPostForm(!showNewPostForm)}
            style={{
              background: '#6366f1', color: '#fff', border: 'none',
              borderRadius: '0.5rem', padding: '0.625rem 1.25rem',
              cursor: 'pointer', fontWeight: '500', fontSize: '0.875rem',
            }}
          >
            {showNewPostForm ? 'Cancel' : '+ New post'}
          </button>
          <button
            onClick={() => router.navigate('/profile')}
            style={{
              background: '#fff', color: '#374151', border: '1px solid #e5e7eb',
              borderRadius: '0.5rem', padding: '0.625rem 1.25rem',
              cursor: 'pointer', fontSize: '0.875rem',
            }}
          >
            Edit profile
          </button>
        </div>

        {/* New post form */}
        {showNewPostForm && (
          <div style={{
            background: '#f9fafb', border: '1px solid #e5e7eb',
            borderRadius: '0.75rem', padding: '1.5rem', marginBottom: '1.5rem',
          }}>
            <h3 style={{ margin: '0 0 1rem', fontSize: '1rem', color: '#111827' }}>Create new post</h3>
            <div style={{ marginBottom: '0.75rem' }}>
              <input
                value={newPostTitle}
                onChange={(e) => setNewPostTitle(e.target.value)}
                placeholder="Post title"
                style={{
                  width: '100%', padding: '0.625rem 0.75rem', border: '1px solid #d1d5db',
                  borderRadius: '0.5rem', fontSize: '0.875rem', boxSizing: 'border-box', fontFamily: 'inherit',
                }}
              />
            </div>
            <div style={{ marginBottom: '0.75rem' }}>
              <textarea
                value={newPostContent}
                onChange={(e) => setNewPostContent(e.target.value)}
                placeholder="Write your content here…"
                rows={5}
                style={{
                  width: '100%', padding: '0.625rem 0.75rem', border: '1px solid #d1d5db',
                  borderRadius: '0.5rem', fontSize: '0.875rem', boxSizing: 'border-box',
                  fontFamily: 'inherit', resize: 'vertical',
                }}
              />
            </div>
            <button
              onClick={() => createPost({ title: newPostTitle, content: newPostContent })}
              disabled={creating || !newPostTitle || !newPostContent}
              style={{
                background: creating ? '#a5b4fc' : '#6366f1', color: '#fff',
                border: 'none', borderRadius: '0.5rem',
                padding: '0.5rem 1rem', cursor: creating ? 'not-allowed' : 'pointer',
                fontSize: '0.875rem', fontWeight: '500',
              }}
            >
              {creating ? 'Saving…' : 'Save as draft'}
            </button>
          </div>
        )}

        {/* Posts table */}
        <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: '0.75rem', overflow: 'hidden' }}>
          <div style={{ padding: '1rem 1.5rem', borderBottom: '1px solid #f3f4f6' }}>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: '600', color: '#111827' }}>Your posts</h3>
          </div>

          {isLoading ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: '#6b7280' }}>Loading…</div>
          ) : posts.length === 0 ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: '#6b7280' }}>
              <p>You haven't written any posts yet.</p>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#f9fafb', borderBottom: '1px solid #f3f4f6' }}>
                    {['Title', 'Status', 'Views', 'Updated', 'Actions'].map((h) => (
                      <th key={h} style={{ padding: '0.75rem 1rem', textAlign: 'left', fontSize: '0.75rem', fontWeight: '600', color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {posts.map((post) => (
                    <PostRow key={post.id} post={post} onDelete={(id) => deletePost(id)} />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Layout>
    </ProtectedRoute>
  );
}
