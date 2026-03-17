/**
 * web-starter - Profile Page
 *
 * View and edit the authenticated user's profile information.
 */

import React, { useState, useEffect } from 'react';
import { Layout } from '../components/Layout.js';
import { ProtectedRoute } from '../components/ProtectedRoute.js';
import { useAuth } from '../hooks/useAuth.js';
import { useMutation } from '../hooks/useApi.js';
import { usersApi } from '../lib/api.js';
import type { User } from '../types.js';

function Avatar({ user }: { user: User }) {
  if (user.avatarUrl) {
    return (
      <img
        src={user.avatarUrl}
        alt={user.name}
        style={{ width: '80px', height: '80px', borderRadius: '50%', objectFit: 'cover' }}
      />
    );
  }
  return (
    <div style={{
      width: '80px', height: '80px', borderRadius: '50%',
      background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      color: '#fff', fontSize: '2rem', fontWeight: '700',
    }}>
      {user.name.charAt(0).toUpperCase()}
    </div>
  );
}

export function Profile() {
  const { user, isLoading: authLoading } = useAuth();
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (user) {
      setName(user.name);
      setBio(user.bio ?? '');
      setAvatarUrl(user.avatarUrl ?? '');
    }
  }, [user]);

  const { execute: updateProfile, isLoading: saving, error: saveError } = useMutation(
    (data: { name: string; bio?: string; avatarUrl?: string }) =>
      usersApi.update(user!.id, data),
    {
      onSuccess: () => {
        setIsEditing(false);
        setSuccessMsg('Profile updated successfully');
        setTimeout(() => setSuccessMsg(''), 3000);
      },
    },
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateProfile({
      name: name.trim(),
      bio: bio.trim() || undefined,
      avatarUrl: avatarUrl.trim() || undefined,
    });
  };

  if (authLoading || !user) {
    return (
      <Layout>
        <div style={{ textAlign: 'center', padding: '4rem', color: '#6b7280' }}>Loading…</div>
      </Layout>
    );
  }

  return (
    <ProtectedRoute>
      <Layout title="My Profile">
        <div style={{ maxWidth: '640px', margin: '0 auto' }}>
          {/* Profile card */}
          <div style={{
            background: '#fff', border: '1px solid #e5e7eb',
            borderRadius: '1rem', overflow: 'hidden', marginBottom: '1.5rem',
          }}>
            {/* Header banner */}
            <div style={{
              height: '120px',
              background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 50%, #ec4899 100%)',
            }} />

            {/* Avatar + name */}
            <div style={{ padding: '1.5rem' }}>
              <div style={{ marginTop: '-3rem', marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                <div style={{ border: '4px solid #fff', borderRadius: '50%', boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
                  <Avatar user={user} />
                </div>
                {!isEditing && (
                  <button
                    onClick={() => setIsEditing(true)}
                    style={{
                      background: '#fff', color: '#374151', border: '1px solid #e5e7eb',
                      borderRadius: '0.5rem', padding: '0.5rem 1rem',
                      cursor: 'pointer', fontSize: '0.875rem',
                    }}
                  >
                    Edit profile
                  </button>
                )}
              </div>

              <h2 style={{ margin: '0 0 0.25rem', fontSize: '1.25rem', fontWeight: '700', color: '#111827' }}>
                {user.name}
              </h2>
              <p style={{ margin: '0 0 0.5rem', color: '#6b7280', fontSize: '0.875rem' }}>{user.email}</p>

              <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
                <span style={{
                  background: '#ede9fe', color: '#6366f1',
                  padding: '0.125rem 0.625rem', borderRadius: '9999px',
                  fontSize: '0.75rem', fontWeight: '500', textTransform: 'capitalize',
                }}>
                  {user.role}
                </span>
                {user.emailVerified && (
                  <span style={{
                    background: '#d1fae5', color: '#059669',
                    padding: '0.125rem 0.625rem', borderRadius: '9999px',
                    fontSize: '0.75rem', fontWeight: '500',
                  }}>
                    ✓ Verified
                  </span>
                )}
                {!user.isActive && (
                  <span style={{
                    background: '#fee2e2', color: '#dc2626',
                    padding: '0.125rem 0.625rem', borderRadius: '9999px',
                    fontSize: '0.75rem', fontWeight: '500',
                  }}>
                    Inactive
                  </span>
                )}
              </div>

              {user.bio && !isEditing && (
                <p style={{ margin: 0, color: '#374151', fontSize: '0.875rem', lineHeight: 1.6 }}>
                  {user.bio}
                </p>
              )}
            </div>
          </div>

          {/* Success message */}
          {successMsg && (
            <div style={{
              background: '#d1fae5', border: '1px solid #a7f3d0',
              borderRadius: '0.5rem', padding: '0.75rem 1rem',
              marginBottom: '1.5rem', color: '#059669', fontSize: '0.875rem',
            }}>
              {successMsg}
            </div>
          )}

          {/* Edit form */}
          {isEditing && (
            <div style={{
              background: '#fff', border: '1px solid #e5e7eb',
              borderRadius: '1rem', padding: '1.5rem',
            }}>
              <h3 style={{ margin: '0 0 1.5rem', fontSize: '1rem', fontWeight: '600', color: '#111827' }}>
                Edit profile
              </h3>

              {saveError && (
                <div style={{
                  background: '#fef2f2', border: '1px solid #fecaca',
                  borderRadius: '0.5rem', padding: '0.75rem 1rem',
                  marginBottom: '1rem', color: '#dc2626', fontSize: '0.875rem',
                }}>
                  {saveError}
                </div>
              )}

              <form onSubmit={handleSave}>
                <div style={{ marginBottom: '1rem' }}>
                  <label style={labelStyle}>Full name</label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    minLength={2}
                    style={inputStyle}
                  />
                </div>

                <div style={{ marginBottom: '1rem' }}>
                  <label style={labelStyle}>Bio</label>
                  <textarea
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Tell the world about yourself…"
                    maxLength={500}
                    rows={3}
                    style={{ ...inputStyle, resize: 'vertical' }}
                  />
                  <p style={{ margin: '0.25rem 0 0', fontSize: '0.75rem', color: '#9ca3af' }}>
                    {bio.length}/500 characters
                  </p>
                </div>

                <div style={{ marginBottom: '1.5rem' }}>
                  <label style={labelStyle}>Avatar URL</label>
                  <input
                    type="url"
                    value={avatarUrl}
                    onChange={(e) => setAvatarUrl(e.target.value)}
                    placeholder="https://example.com/avatar.jpg"
                    style={inputStyle}
                  />
                </div>

                <div style={{ display: 'flex', gap: '0.75rem' }}>
                  <button
                    type="submit"
                    disabled={saving}
                    style={{
                      background: saving ? '#a5b4fc' : '#6366f1', color: '#fff',
                      border: 'none', borderRadius: '0.5rem',
                      padding: '0.625rem 1.25rem', cursor: saving ? 'not-allowed' : 'pointer',
                      fontWeight: '500', fontSize: '0.875rem',
                    }}
                  >
                    {saving ? 'Saving…' : 'Save changes'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setIsEditing(false); setName(user.name); setBio(user.bio ?? ''); setAvatarUrl(user.avatarUrl ?? ''); }}
                    style={{
                      background: '#fff', color: '#374151', border: '1px solid #e5e7eb',
                      borderRadius: '0.5rem', padding: '0.625rem 1.25rem',
                      cursor: 'pointer', fontSize: '0.875rem',
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Account info */}
          {!isEditing && (
            <div style={{
              background: '#fff', border: '1px solid #e5e7eb',
              borderRadius: '1rem', padding: '1.5rem',
            }}>
              <h3 style={{ margin: '0 0 1rem', fontSize: '1rem', fontWeight: '600', color: '#111827' }}>
                Account information
              </h3>
              <dl style={{ margin: 0 }}>
                {[
                  { label: 'Member since', value: new Date(user.createdAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) },
                  { label: 'Last updated', value: new Date(user.updatedAt).toLocaleDateString() },
                  { label: 'Last login', value: user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : 'N/A' },
                  { label: 'User ID', value: user.id },
                ].map(({ label, value }) => (
                  <div key={label} style={{
                    display: 'flex', justifyContent: 'space-between',
                    padding: '0.75rem 0', borderBottom: '1px solid #f3f4f6',
                    fontSize: '0.875rem',
                  }}>
                    <dt style={{ color: '#6b7280' }}>{label}</dt>
                    <dd style={{ margin: 0, color: '#374151', fontFamily: label === 'User ID' ? 'monospace' : 'inherit', fontSize: label === 'User ID' ? '0.75rem' : '0.875rem' }}>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      </Layout>
    </ProtectedRoute>
  );
}

const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: '0.875rem', fontWeight: '500', color: '#374151', marginBottom: '0.375rem',
};
const inputStyle: React.CSSProperties = {
  width: '100%', padding: '0.625rem 0.75rem', border: '1px solid #d1d5db',
  borderRadius: '0.5rem', fontSize: '0.875rem', outline: 'none',
  boxSizing: 'border-box', fontFamily: 'inherit',
};
