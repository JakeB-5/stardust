// Top header with breadcrumb, search, notifications, and user menu

import React, { useState, useRef, useEffect } from 'react';
import type { Page, Notification } from '../types.js';
import { SearchBar } from './SearchBar.js';
import { formatRelativeTime } from '../lib/formatters.js';

interface HeaderProps {
  currentPage: Page;
  onNavigate: (page: Page) => void;
  globalSearch: string;
  onGlobalSearch: (v: string) => void;
}

const BREADCRUMB_MAP: Record<string, { label: string; parent?: Page }> = {
  dashboard:   { label: 'Dashboard' },
  users:       { label: 'Users' },
  'user-detail': { label: 'User Detail', parent: 'users' },
  posts:       { label: 'Posts' },
  analytics:   { label: 'Analytics' },
  settings:    { label: 'Settings' },
  logs:        { label: 'Logs' },
};

const MOCK_NOTIFICATIONS: Notification[] = [
  { id: 'n1', title: 'New user registered', message: 'Iris Patel just signed up.', type: 'info', read: false, createdAt: new Date(Date.now() - 8 * 60000).toISOString() },
  { id: 'n2', title: 'Post pending review', message: '"Understanding Event Sourcing" needs your review.', type: 'warning', read: false, createdAt: new Date(Date.now() - 35 * 60000).toISOString() },
  { id: 'n3', title: 'Deploy succeeded', message: 'Production deployment v1.4.2 completed.', type: 'success', read: false, createdAt: new Date(Date.now() - 2 * 3600000).toISOString() },
  { id: 'n4', title: 'High error rate detected', message: 'Error rate spiked to 4.2% in the last 5 minutes.', type: 'error', read: true, createdAt: new Date(Date.now() - 5 * 3600000).toISOString() },
  { id: 'n5', title: 'Weekly digest ready', message: 'Your weekly analytics summary is available.', type: 'info', read: true, createdAt: new Date(Date.now() - 24 * 3600000).toISOString() },
];

const NOTIF_COLORS: Record<Notification['type'], { bg: string; icon: string }> = {
  info:    { bg: '#dbeafe', icon: 'ℹ️' },
  success: { bg: '#d1fae5', icon: '✅' },
  warning: { bg: '#fef3c7', icon: '⚠️' },
  error:   { bg: '#fee2e2', icon: '🚨' },
};

export function Header({ currentPage, onNavigate, globalSearch, onGlobalSearch }: HeaderProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>(MOCK_NOTIFICATIONS);
  const notifRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter(n => !n.read).length;

  const crumb = BREADCRUMB_MAP[currentPage];

  // Close dropdowns on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (userRef.current && !userRef.current.contains(e.target as Node)) setUserMenuOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const markAllRead = () => setNotifications(prev => prev.map(n => ({ ...n, read: true })));
  const markRead = (id: string) => setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));

  const headerStyle: React.CSSProperties = {
    height: 64,
    background: '#ffffff',
    borderBottom: '1px solid #e5e7eb',
    display: 'flex',
    alignItems: 'center',
    padding: '0 24px',
    gap: 16,
    position: 'sticky',
    top: 0,
    zIndex: 9,
    boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
  };

  const breadcrumbStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 13,
    color: '#6b7280',
  };

  const iconBtnStyle: React.CSSProperties = {
    width: 36,
    height: 36,
    borderRadius: 8,
    border: '1.5px solid #e5e7eb',
    background: '#ffffff',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    fontSize: 17,
    color: '#374151',
    position: 'relative',
    transition: 'background 0.15s, border-color 0.15s',
    flexShrink: 0,
  };

  const badgeStyle: React.CSSProperties = {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 18,
    height: 18,
    borderRadius: '50%',
    background: '#ef4444',
    color: '#ffffff',
    fontSize: 10,
    fontWeight: 700,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: '2px solid #ffffff',
  };

  const dropdownStyle: React.CSSProperties = {
    position: 'absolute',
    top: 'calc(100% + 8px)',
    right: 0,
    background: '#ffffff',
    borderRadius: 12,
    boxShadow: '0 8px 30px rgba(0,0,0,0.12)',
    border: '1px solid #e5e7eb',
    zIndex: 100,
  };

  const avatarStyle: React.CSSProperties = {
    width: 36,
    height: 36,
    borderRadius: '50%',
    background: 'linear-gradient(135deg, #f59e0b, #ef4444)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 14,
    fontWeight: 700,
    color: '#ffffff',
    cursor: 'pointer',
    flexShrink: 0,
    border: '2px solid #e5e7eb',
    transition: 'border-color 0.15s',
  };

  return (
    <header style={headerStyle}>
      {/* Breadcrumb */}
      <div style={breadcrumbStyle}>
        <span
          style={{ color: '#9ca3af', cursor: 'pointer' }}
          onClick={() => onNavigate('dashboard')}
        >
          Home
        </span>
        {crumb?.parent && (
          <>
            <span style={{ color: '#d1d5db' }}>›</span>
            <span
              style={{ cursor: 'pointer', color: '#9ca3af' }}
              onClick={() => onNavigate(crumb.parent as Page)}
            >
              {BREADCRUMB_MAP[crumb.parent]?.label}
            </span>
          </>
        )}
        {crumb && (
          <>
            <span style={{ color: '#d1d5db' }}>›</span>
            <span style={{ color: '#111827', fontWeight: 600 }}>{crumb.label}</span>
          </>
        )}
      </div>

      {/* Spacer */}
      <div style={{ flex: 1 }} />

      {/* Search */}
      <div style={{ width: 280 }}>
        <SearchBar
          value={globalSearch}
          onChange={onGlobalSearch}
          placeholder="Search anything..."
          shortcut="⌘K"
        />
      </div>

      {/* Notifications */}
      <div ref={notifRef} style={{ position: 'relative' }}>
        <button
          style={iconBtnStyle}
          onClick={() => { setNotifOpen(p => !p); setUserMenuOpen(false); }}
          title="Notifications"
        >
          🔔
          {unreadCount > 0 && <span style={badgeStyle}>{unreadCount}</span>}
        </button>

        {notifOpen && (
          <div style={{ ...dropdownStyle, width: 360 }}>
            <div style={{ padding: '14px 16px', borderBottom: '1px solid #f3f4f6', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 14, fontWeight: 600, color: '#111827' }}>Notifications</span>
              {unreadCount > 0 && (
                <button onClick={markAllRead} style={{ background: 'none', border: 'none', color: '#6366f1', fontSize: 12, cursor: 'pointer', fontWeight: 500 }}>
                  Mark all read
                </button>
              )}
            </div>
            <div style={{ maxHeight: 360, overflowY: 'auto' }}>
              {notifications.map(n => {
                const cfg = NOTIF_COLORS[n.type];
                return (
                  <div
                    key={n.id}
                    onClick={() => markRead(n.id)}
                    style={{
                      padding: '12px 16px',
                      borderBottom: '1px solid #f9fafb',
                      display: 'flex',
                      gap: 12,
                      cursor: 'pointer',
                      background: n.read ? '#ffffff' : '#fafafa',
                      transition: 'background 0.1s',
                    }}
                  >
                    <div style={{ width: 32, height: 32, borderRadius: '50%', background: cfg.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, flexShrink: 0 }}>
                      {cfg.icon}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontSize: 13, fontWeight: n.read ? 400 : 600, color: '#111827' }}>{n.title}</span>
                        {!n.read && <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#6366f1', flexShrink: 0 }} />}
                      </div>
                      <p style={{ fontSize: 12, color: '#6b7280', margin: '2px 0 0', lineHeight: 1.4 }}>{n.message}</p>
                      <span style={{ fontSize: 11, color: '#9ca3af' }}>{formatRelativeTime(n.createdAt)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* User menu */}
      <div ref={userRef} style={{ position: 'relative' }}>
        <div
          style={avatarStyle}
          onClick={() => { setUserMenuOpen(p => !p); setNotifOpen(false); }}
          title="User menu"
        >
          A
        </div>

        {userMenuOpen && (
          <div style={{ ...dropdownStyle, width: 200, right: 0 }}>
            <div style={{ padding: '14px 16px', borderBottom: '1px solid #f3f4f6' }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: '#111827' }}>Admin User</div>
              <div style={{ fontSize: 12, color: '#6b7280' }}>admin@stardust.io</div>
            </div>
            {[
              { label: '⚙️  Settings', action: () => { onNavigate('settings'); setUserMenuOpen(false); } },
              { label: '📊  Analytics', action: () => { onNavigate('analytics'); setUserMenuOpen(false); } },
              { label: '📋  Logs', action: () => { onNavigate('logs'); setUserMenuOpen(false); } },
            ].map(item => (
              <div
                key={item.label}
                onClick={item.action}
                style={{ padding: '10px 16px', fontSize: 13, color: '#374151', cursor: 'pointer', transition: 'background 0.1s' }}
                onMouseEnter={e => (e.currentTarget.style.background = '#f9fafb')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                {item.label}
              </div>
            ))}
            <div style={{ borderTop: '1px solid #f3f4f6' }}>
              <div
                style={{ padding: '10px 16px', fontSize: 13, color: '#ef4444', cursor: 'pointer' }}
                onMouseEnter={e => (e.currentTarget.style.background = '#fef2f2')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                🚪  Sign out
              </div>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
