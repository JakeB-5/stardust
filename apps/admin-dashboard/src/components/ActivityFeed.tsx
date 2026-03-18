// Recent activity feed with timestamps and type icons

import React from 'react';
import type { ActivityItem } from '../types.js';
import { formatRelativeTime } from '../lib/formatters.js';

interface ActivityFeedProps {
  items: ActivityItem[];
  maxItems?: number;
  showHeader?: boolean;
}

const TYPE_CONFIG: Record<ActivityItem['type'], { icon: string; color: string; bg: string }> = {
  user_signup:      { icon: '✨', color: '#059669', bg: '#d1fae5' },
  post_published:   { icon: '📝', color: '#2563eb', bg: '#dbeafe' },
  comment_added:    { icon: '💬', color: '#7c3aed', bg: '#ede9fe' },
  user_banned:      { icon: '🚫', color: '#dc2626', bg: '#fee2e2' },
  settings_changed: { icon: '⚙️', color: '#d97706', bg: '#fef3c7' },
  login:            { icon: '🔑', color: '#0891b2', bg: '#cffafe' },
  error:            { icon: '⚠️', color: '#dc2626', bg: '#fee2e2' },
};

function ActivityItemRow({ item }: { item: ActivityItem }) {
  const cfg = TYPE_CONFIG[item.type] ?? { icon: '•', color: '#6b7280', bg: '#f3f4f6' };

  const rowStyle: React.CSSProperties = {
    display: 'flex',
    gap: 12,
    alignItems: 'flex-start',
    padding: '12px 0',
    borderBottom: '1px solid #f3f4f6',
  };

  const iconWrapStyle: React.CSSProperties = {
    flexShrink: 0,
    width: 36,
    height: 36,
    borderRadius: '50%',
    background: cfg.bg,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 16,
  };

  const contentStyle: React.CSSProperties = {
    flex: 1,
    minWidth: 0,
  };

  const descStyle: React.CSSProperties = {
    fontSize: 13,
    color: '#374151',
    margin: 0,
    lineHeight: 1.5,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  };

  const metaStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  };

  const timeStyle: React.CSSProperties = {
    fontSize: 11,
    color: '#9ca3af',
  };

  const userStyle: React.CSSProperties = {
    fontSize: 11,
    color: cfg.color,
    fontWeight: 500,
  };

  return (
    <div style={rowStyle}>
      <div style={iconWrapStyle}>{cfg.icon}</div>
      <div style={contentStyle}>
        <p style={descStyle}>{item.description}</p>
        <div style={metaStyle}>
          {item.userName && <span style={userStyle}>@{item.userName}</span>}
          <span style={timeStyle}>{formatRelativeTime(item.timestamp)}</span>
        </div>
      </div>
    </div>
  );
}

export function ActivityFeed({ items, maxItems = 10, showHeader = true }: ActivityFeedProps) {
  const displayed = items.slice(0, maxItems);

  const containerStyle: React.CSSProperties = {
    background: '#ffffff',
    borderRadius: 12,
    padding: '0 20px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
  };

  const headerStyle: React.CSSProperties = {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '16px 0 4px',
    borderBottom: '1px solid #f3f4f6',
    marginBottom: 4,
  };

  const titleStyle: React.CSSProperties = {
    fontSize: 15,
    fontWeight: 600,
    color: '#111827',
    margin: 0,
  };

  const countStyle: React.CSSProperties = {
    fontSize: 12,
    color: '#6b7280',
    background: '#f3f4f6',
    padding: '2px 8px',
    borderRadius: 12,
  };

  const emptyStyle: React.CSSProperties = {
    padding: '40px 0',
    textAlign: 'center',
    color: '#9ca3af',
    fontSize: 14,
  };

  return (
    <div style={containerStyle}>
      {showHeader && (
        <div style={headerStyle}>
          <h3 style={titleStyle}>Recent Activity</h3>
          <span style={countStyle}>{items.length} events</span>
        </div>
      )}
      {displayed.length === 0 ? (
        <p style={emptyStyle}>No recent activity</p>
      ) : (
        displayed.map(item => (
          <ActivityItemRow key={item.id} item={item} />
        ))
      )}
      {items.length > maxItems && (
        <div style={{ padding: '12px 0', textAlign: 'center' }}>
          <span style={{ fontSize: 12, color: '#6366f1', cursor: 'pointer', fontWeight: 500 }}>
            View all {items.length} events →
          </span>
        </div>
      )}
    </div>
  );
}
