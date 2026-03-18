// Statistics card component displaying icon, title, value, and change percentage

import React from 'react';
import type { StatCardData } from '../types.js';

interface StatCardProps extends StatCardData {
  loading?: boolean;
}

const ICON_MAP: Record<string, string> = {
  users: '👥',
  posts: '📝',
  revenue: '💰',
  growth: '📈',
  views: '👁',
  sessions: '🖥',
  comments: '💬',
  signups: '✨',
  errors: '⚠️',
  uptime: '🟢',
};

export function StatCard({ title, value, change, changeLabel, icon, color, loading }: StatCardProps) {
  const isPositive = change >= 0;
  const emoji = ICON_MAP[icon] ?? icon;

  const containerStyle: React.CSSProperties = {
    background: '#ffffff',
    borderRadius: 12,
    padding: '24px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.08), 0 1px 2px rgba(0,0,0,0.04)',
    display: 'flex',
    flexDirection: 'column',
    gap: 16,
    position: 'relative',
    overflow: 'hidden',
    transition: 'box-shadow 0.2s',
  };

  const accentBarStyle: React.CSSProperties = {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    background: color,
    borderRadius: '12px 12px 0 0',
  };

  const headerStyle: React.CSSProperties = {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  };

  const iconWrapStyle: React.CSSProperties = {
    width: 44,
    height: 44,
    borderRadius: 10,
    background: `${color}18`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 22,
  };

  const changeStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 3,
    padding: '3px 8px',
    borderRadius: 20,
    fontSize: 12,
    fontWeight: 600,
    background: isPositive ? '#dcfce7' : '#fee2e2',
    color: isPositive ? '#16a34a' : '#dc2626',
  };

  const titleStyle: React.CSSProperties = {
    fontSize: 13,
    fontWeight: 500,
    color: '#6b7280',
    margin: 0,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  };

  const valueStyle: React.CSSProperties = {
    fontSize: 30,
    fontWeight: 700,
    color: '#111827',
    margin: 0,
    lineHeight: 1,
  };

  const labelStyle: React.CSSProperties = {
    fontSize: 12,
    color: '#9ca3af',
    marginTop: 4,
  };

  if (loading) {
    return (
      <div style={containerStyle}>
        <div style={accentBarStyle} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {[80, 48, 120, 60].map((w, i) => (
            <div key={i} style={{ height: i === 2 ? 32 : 14, width: w, background: '#f3f4f6', borderRadius: 6, animation: 'pulse 1.5s ease-in-out infinite' }} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div style={containerStyle}>
      <div style={accentBarStyle} />
      <div style={headerStyle}>
        <div style={iconWrapStyle}>{emoji}</div>
        <span style={changeStyle}>
          {isPositive ? '↑' : '↓'} {Math.abs(change)}%
        </span>
      </div>
      <div>
        <p style={titleStyle}>{title}</p>
        <p style={valueStyle}>{typeof value === 'number' ? value.toLocaleString() : value}</p>
        <p style={labelStyle}>{changeLabel}</p>
      </div>
    </div>
  );
}
