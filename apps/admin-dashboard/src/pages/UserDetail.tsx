// Single user detail view with profile info and activity history

import React, { useState, useEffect } from 'react';
import type { User, ActivityItem, UserRole, UserStatus } from '../types.js';
import { formatDate, formatRelativeTime, getInitials } from '../lib/formatters.js';
import { ActivityFeed } from '../components/ActivityFeed.js';
import { UserForm } from '../components/UserForm.js';
import type { UserFormData } from '../types.js';

interface UserDetailProps {
  userId: string;
  onBack: () => void;
  onUpdateUser: (id: string, data: Partial<UserFormData>) => Promise<void>;
}

const MOCK_USERS: Record<string, User> = {
  u1: { id: 'u1', email: 'alice@example.com', name: 'Alice Johnson', username: 'alicej', role: 'admin', status: 'active', createdAt: '2023-01-15T10:00:00Z', updatedAt: '2024-11-20T08:30:00Z', lastLoginAt: '2025-03-16T14:22:00Z', postsCount: 42, location: 'San Francisco, CA', bio: 'Platform administrator and lead developer.' },
  u2: { id: 'u2', email: 'bob@example.com', name: 'Bob Smith', username: 'bobs', role: 'editor', status: 'active', createdAt: '2023-02-20T09:00:00Z', updatedAt: '2025-01-10T11:00:00Z', lastLoginAt: '2025-03-15T10:05:00Z', postsCount: 128, location: 'New York, NY', bio: 'Content editor with a focus on tech topics.' },
  u3: { id: 'u3', email: 'carol@example.com', name: 'Carol White', username: 'carolw', role: 'moderator', status: 'active', createdAt: '2023-03-10T14:00:00Z', updatedAt: '2025-02-01T09:45:00Z', lastLoginAt: '2025-03-14T16:30:00Z', postsCount: 15, location: 'Austin, TX', bio: 'Community moderator.' },
  u9: { id: 'u9', email: 'iris@example.com', name: 'Iris Patel', username: 'irisp', role: 'viewer', status: 'pending', createdAt: '2025-03-10T09:00:00Z', updatedAt: '2025-03-10T09:00:00Z', postsCount: 0, location: 'Denver, CO' },
};

function generateUserActivity(userName: string): ActivityItem[] {
  const now = Date.now();
  return [
    { id: 'ua1', type: 'login', description: `Logged in from 192.168.1.10`, userId: 'self', userName, timestamp: new Date(now - 2 * 3600000).toISOString() },
    { id: 'ua2', type: 'post_published', description: 'Published "TypeScript Tips & Tricks"', userId: 'self', userName, timestamp: new Date(now - 26 * 3600000).toISOString() },
    { id: 'ua3', type: 'comment_added', description: 'Commented on "CSS Grid Masterclass"', userId: 'self', userName, timestamp: new Date(now - 3 * 86400000).toISOString() },
    { id: 'ua4', type: 'settings_changed', description: 'Updated notification preferences', userId: 'self', userName, timestamp: new Date(now - 7 * 86400000).toISOString() },
    { id: 'ua5', type: 'login', description: 'Logged in from 10.0.0.5', userId: 'self', userName, timestamp: new Date(now - 9 * 86400000).toISOString() },
  ];
}

const ROLE_COLORS: Record<UserRole, { bg: string; color: string }> = {
  admin:     { bg: '#ede9fe', color: '#7c3aed' },
  moderator: { bg: '#dbeafe', color: '#1d4ed8' },
  editor:    { bg: '#d1fae5', color: '#065f46' },
  viewer:    { bg: '#f3f4f6', color: '#374151' },
};

const STATUS_COLORS: Record<UserStatus, { bg: string; color: string }> = {
  active:    { bg: '#d1fae5', color: '#065f46' },
  inactive:  { bg: '#f3f4f6', color: '#6b7280' },
  suspended: { bg: '#fee2e2', color: '#991b1b' },
  pending:   { bg: '#fef3c7', color: '#92400e' },
};

export function UserDetail({ userId, onBack, onUpdateUser }: UserDetailProps) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [editOpen, setEditOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'overview' | 'activity' | 'security'>('overview');

  useEffect(() => {
    setLoading(true);
    const t = setTimeout(() => {
      const found = MOCK_USERS[userId] ?? Object.values(MOCK_USERS)[0]!;
      setUser({ ...found });
      setActivity(generateUserActivity(found.username));
      setLoading(false);
    }, 250);
    return () => clearTimeout(t);
  }, [userId]);

  const handleUpdate = async (data: UserFormData) => {
    if (!user) return;
    await onUpdateUser(user.id, data);
    setUser(prev => prev ? { ...prev, ...data, updatedAt: new Date().toISOString() } : prev);
    setEditOpen(false);
  };

  const pageStyle: React.CSSProperties = { padding: 24, display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 900 };

  const backBtnStyle: React.CSSProperties = {
    background: 'none',
    border: 'none',
    color: '#6366f1',
    fontSize: 13,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    padding: 0,
    fontWeight: 500,
  };

  const cardStyle: React.CSSProperties = {
    background: '#ffffff',
    borderRadius: 12,
    padding: 24,
    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
  };

  const tabBarStyle: React.CSSProperties = {
    display: 'flex',
    gap: 4,
    borderBottom: '1px solid #e5e7eb',
    marginBottom: 20,
  };

  const tabStyle = (active: boolean): React.CSSProperties => ({
    padding: '8px 16px',
    fontSize: 13,
    fontWeight: active ? 600 : 400,
    color: active ? '#6366f1' : '#6b7280',
    border: 'none',
    borderBottom: active ? '2px solid #6366f1' : '2px solid transparent',
    background: 'none',
    cursor: 'pointer',
    marginBottom: -1,
    transition: 'color 0.15s',
  });

  const infoRowStyle: React.CSSProperties = {
    display: 'flex',
    gap: 8,
    padding: '10px 0',
    borderBottom: '1px solid #f3f4f6',
    alignItems: 'flex-start',
  };

  if (loading || !user) {
    return (
      <div style={pageStyle}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {[1, 0.8, 0.6].map((op, i) => (
            <div key={i} style={{ height: 80, background: '#f9fafb', borderRadius: 12, opacity: op }} />
          ))}
        </div>
      </div>
    );
  }

  const roleColor = ROLE_COLORS[user.role];
  const statusColor = STATUS_COLORS[user.status];
  const initials = getInitials(user.name);
  const avatarHue = user.id.charCodeAt(1) * 30;

  const modalOverlayStyle: React.CSSProperties = {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    zIndex: 200, padding: 24,
  };

  return (
    <div style={pageStyle}>
      {/* Back button */}
      <button style={backBtnStyle} onClick={onBack}>
        ← Back to Users
      </button>

      {/* Profile card */}
      <div style={cardStyle}>
        <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          {/* Avatar */}
          <div style={{
            width: 80, height: 80, borderRadius: '50%',
            background: `hsl(${avatarHue}, 65%, 55%)`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 28, fontWeight: 700, color: '#ffffff', flexShrink: 0,
          }}>
            {initials}
          </div>

          {/* Info */}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
              <h1 style={{ fontSize: 22, fontWeight: 700, color: '#111827', margin: 0 }}>{user.name}</h1>
              <span style={{ padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600, background: roleColor.bg, color: roleColor.color, textTransform: 'capitalize' }}>
                {user.role}
              </span>
              <span style={{ padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600, background: statusColor.bg, color: statusColor.color, textTransform: 'capitalize' }}>
                {user.status}
              </span>
            </div>
            <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 4 }}>@{user.username} · {user.email}</div>
            {user.location && <div style={{ fontSize: 13, color: '#9ca3af' }}>📍 {user.location}</div>}
            {user.bio && <p style={{ fontSize: 13, color: '#374151', margin: '8px 0 0', lineHeight: 1.6 }}>{user.bio}</p>}
          </div>

          {/* Actions */}
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => setEditOpen(true)}
              style={{ padding: '8px 16px', background: '#6366f1', color: '#fff', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
            >
              Edit Profile
            </button>
          </div>
        </div>

        {/* Stats row */}
        <div style={{ display: 'flex', gap: 24, marginTop: 20, paddingTop: 20, borderTop: '1px solid #f3f4f6', flexWrap: 'wrap' }}>
          {[
            { label: 'Posts', value: user.postsCount },
            { label: 'Joined', value: formatDate(user.createdAt) },
            { label: 'Last Login', value: user.lastLoginAt ? formatRelativeTime(user.lastLoginAt) : 'Never' },
            { label: 'Updated', value: formatRelativeTime(user.updatedAt) },
          ].map(stat => (
            <div key={stat.label}>
              <div style={{ fontSize: 11, color: '#9ca3af', fontWeight: 500, textTransform: 'uppercase', letterSpacing: 0.5 }}>{stat.label}</div>
              <div style={{ fontSize: 14, fontWeight: 600, color: '#111827', marginTop: 2 }}>{stat.value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Tabs */}
      <div style={cardStyle}>
        <div style={tabBarStyle}>
          {(['overview', 'activity', 'security'] as const).map(tab => (
            <button key={tab} style={tabStyle(activeTab === tab)} onClick={() => setActiveTab(tab)}>
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>

        {activeTab === 'overview' && (
          <div>
            <div style={infoRowStyle}>
              <span style={{ width: 140, fontSize: 13, color: '#9ca3af', flexShrink: 0 }}>User ID</span>
              <code style={{ fontSize: 12, background: '#f3f4f6', padding: '2px 8px', borderRadius: 4, color: '#374151' }}>{user.id}</code>
            </div>
            <div style={infoRowStyle}>
              <span style={{ width: 140, fontSize: 13, color: '#9ca3af', flexShrink: 0 }}>Full Name</span>
              <span style={{ fontSize: 13, color: '#111827' }}>{user.name}</span>
            </div>
            <div style={infoRowStyle}>
              <span style={{ width: 140, fontSize: 13, color: '#9ca3af', flexShrink: 0 }}>Email</span>
              <span style={{ fontSize: 13, color: '#111827' }}>{user.email}</span>
            </div>
            <div style={infoRowStyle}>
              <span style={{ width: 140, fontSize: 13, color: '#9ca3af', flexShrink: 0 }}>Username</span>
              <span style={{ fontSize: 13, color: '#111827' }}>@{user.username}</span>
            </div>
            <div style={infoRowStyle}>
              <span style={{ width: 140, fontSize: 13, color: '#9ca3af', flexShrink: 0 }}>Role</span>
              <span style={{ fontSize: 13, color: '#111827', textTransform: 'capitalize' }}>{user.role}</span>
            </div>
            <div style={infoRowStyle}>
              <span style={{ width: 140, fontSize: 13, color: '#9ca3af', flexShrink: 0 }}>Status</span>
              <span style={{ fontSize: 13, color: '#111827', textTransform: 'capitalize' }}>{user.status}</span>
            </div>
            {user.location && (
              <div style={infoRowStyle}>
                <span style={{ width: 140, fontSize: 13, color: '#9ca3af', flexShrink: 0 }}>Location</span>
                <span style={{ fontSize: 13, color: '#111827' }}>{user.location}</span>
              </div>
            )}
            {user.bio && (
              <div style={infoRowStyle}>
                <span style={{ width: 140, fontSize: 13, color: '#9ca3af', flexShrink: 0 }}>Bio</span>
                <span style={{ fontSize: 13, color: '#111827', lineHeight: 1.5 }}>{user.bio}</span>
              </div>
            )}
            <div style={{ ...infoRowStyle, borderBottom: 'none' }}>
              <span style={{ width: 140, fontSize: 13, color: '#9ca3af', flexShrink: 0 }}>Member Since</span>
              <span style={{ fontSize: 13, color: '#111827' }}>{formatDate(user.createdAt)}</span>
            </div>
          </div>
        )}

        {activeTab === 'activity' && (
          <ActivityFeed items={activity} showHeader={false} maxItems={10} />
        )}

        {activeTab === 'security' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {[
              { label: 'Password', value: '••••••••••••', action: 'Reset', color: '#6366f1' },
              { label: 'Two-Factor Auth', value: 'Not enabled', action: 'Enable', color: '#10b981' },
              { label: 'Active Sessions', value: '1 active session', action: 'Revoke All', color: '#ef4444' },
              { label: 'API Keys', value: '0 keys', action: 'Manage', color: '#6366f1' },
            ].map(item => (
              <div key={item.label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 0', borderBottom: '1px solid #f3f4f6' }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 500, color: '#374151' }}>{item.label}</div>
                  <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 2 }}>{item.value}</div>
                </div>
                <button style={{ padding: '6px 14px', border: `1.5px solid ${item.color}`, borderRadius: 8, background: 'none', color: item.color, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                  {item.action}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Edit modal */}
      {editOpen && (
        <div style={modalOverlayStyle} onClick={e => { if (e.target === e.currentTarget) setEditOpen(false); }}>
          <div style={{ background: '#fff', borderRadius: 16, padding: 28, width: '100%', maxWidth: 560, boxShadow: '0 20px 60px rgba(0,0,0,0.2)', maxHeight: '90vh', overflowY: 'auto' }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: '#111827', margin: '0 0 20px' }}>Edit User</h2>
            <UserForm user={user} onSubmit={handleUpdate} onCancel={() => setEditOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
