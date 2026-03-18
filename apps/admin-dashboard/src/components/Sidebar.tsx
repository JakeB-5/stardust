// Navigation sidebar with collapsible sections and active state

import React, { useState } from 'react';
import type { Page, NavSection } from '../types.js';

interface SidebarProps {
  currentPage: Page;
  onNavigate: (page: Page) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

const NAV_SECTIONS: NavSection[] = [
  {
    title: 'Overview',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: '🏠' },
      { id: 'analytics', label: 'Analytics', icon: '📊' },
    ],
  },
  {
    title: 'Content',
    items: [
      { id: 'users', label: 'Users', icon: '👥' },
      { id: 'posts', label: 'Posts', icon: '📝' },
    ],
  },
  {
    title: 'System',
    items: [
      { id: 'logs', label: 'Logs', icon: '📋' },
      { id: 'settings', label: 'Settings', icon: '⚙️' },
    ],
  },
];

export function Sidebar({ currentPage, onNavigate, collapsed = false, onToggleCollapse }: SidebarProps) {
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(new Set());

  const toggleSection = (title: string) => {
    setCollapsedSections(prev => {
      const next = new Set(prev);
      if (next.has(title)) next.delete(title); else next.add(title);
      return next;
    });
  };

  const sidebarStyle: React.CSSProperties = {
    width: collapsed ? 64 : 240,
    minHeight: '100vh',
    background: '#1e1b4b',
    display: 'flex',
    flexDirection: 'column',
    transition: 'width 0.2s ease',
    flexShrink: 0,
    position: 'relative',
    zIndex: 10,
  };

  const logoAreaStyle: React.CSSProperties = {
    padding: collapsed ? '20px 0' : '20px 20px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: collapsed ? 'center' : 'space-between',
    borderBottom: '1px solid rgba(255,255,255,0.08)',
    minHeight: 64,
  };

  const logoStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    overflow: 'hidden',
  };

  const logoIconStyle: React.CSSProperties = {
    width: 32,
    height: 32,
    borderRadius: 8,
    background: 'linear-gradient(135deg, #818cf8 0%, #6366f1 100%)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 16,
    flexShrink: 0,
  };

  const logoTextStyle: React.CSSProperties = {
    fontSize: 15,
    fontWeight: 700,
    color: '#ffffff',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    opacity: collapsed ? 0 : 1,
    transition: 'opacity 0.15s',
    letterSpacing: 0.3,
  };

  const collapseButtonStyle: React.CSSProperties = {
    background: 'none',
    border: 'none',
    color: 'rgba(255,255,255,0.4)',
    cursor: 'pointer',
    padding: 4,
    borderRadius: 4,
    fontSize: 14,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'color 0.15s',
    flexShrink: 0,
  };

  const navStyle: React.CSSProperties = {
    flex: 1,
    overflowY: 'auto',
    padding: collapsed ? '12px 0' : '12px 12px',
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
  };

  const sectionTitleStyle: React.CSSProperties = {
    fontSize: 10,
    fontWeight: 700,
    color: 'rgba(255,255,255,0.3)',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    padding: collapsed ? '8px 0' : '8px 8px 4px',
    display: collapsed ? 'none' : 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    cursor: 'pointer',
    userSelect: 'none',
  };

  const navItemStyle = (active: boolean): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: collapsed ? '10px 0' : '9px 12px',
    borderRadius: 8,
    cursor: 'pointer',
    background: active ? 'rgba(99,102,241,0.25)' : 'transparent',
    color: active ? '#a5b4fc' : 'rgba(255,255,255,0.6)',
    fontSize: 13,
    fontWeight: active ? 600 : 400,
    transition: 'background 0.15s, color 0.15s',
    justifyContent: collapsed ? 'center' : 'flex-start',
    userSelect: 'none',
    position: 'relative',
    textDecoration: 'none',
  });

  const navIconStyle: React.CSSProperties = {
    fontSize: 17,
    flexShrink: 0,
    width: 20,
    textAlign: 'center',
  };

  const activeDotStyle: React.CSSProperties = {
    position: 'absolute',
    left: 0,
    top: '50%',
    transform: 'translateY(-50%)',
    width: 3,
    height: 18,
    background: '#6366f1',
    borderRadius: '0 3px 3px 0',
  };

  const footerStyle: React.CSSProperties = {
    padding: collapsed ? '16px 0' : '16px',
    borderTop: '1px solid rgba(255,255,255,0.08)',
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    justifyContent: collapsed ? 'center' : 'flex-start',
  };

  const avatarStyle: React.CSSProperties = {
    width: 32,
    height: 32,
    borderRadius: '50%',
    background: 'linear-gradient(135deg, #f59e0b, #ef4444)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 13,
    fontWeight: 700,
    color: '#ffffff',
    flexShrink: 0,
  };

  const userInfoStyle: React.CSSProperties = {
    overflow: 'hidden',
    opacity: collapsed ? 0 : 1,
    transition: 'opacity 0.15s',
    pointerEvents: collapsed ? 'none' : 'auto',
  };

  return (
    <aside style={sidebarStyle}>
      {/* Logo */}
      <div style={logoAreaStyle}>
        <div style={logoStyle}>
          <div style={logoIconStyle}>⭐</div>
          <span style={logoTextStyle}>Stardust Admin</span>
        </div>
        {onToggleCollapse && !collapsed && (
          <button onClick={onToggleCollapse} style={collapseButtonStyle} title="Collapse sidebar">
            ◀
          </button>
        )}
        {onToggleCollapse && collapsed && (
          <button
            onClick={onToggleCollapse}
            style={{ ...collapseButtonStyle, position: 'absolute', right: -12, top: 20, background: '#312e81', borderRadius: '50%', width: 24, height: 24, fontSize: 12, border: '2px solid #1e1b4b', color: 'rgba(255,255,255,0.8)' }}
            title="Expand sidebar"
          >
            ▶
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav style={navStyle}>
        {NAV_SECTIONS.map(section => {
          const isSectionCollapsed = collapsedSections.has(section.title);
          return (
            <div key={section.title} style={{ marginBottom: 4 }}>
              <div
                style={sectionTitleStyle}
                onClick={() => !collapsed && toggleSection(section.title)}
              >
                <span>{section.title}</span>
                {!collapsed && <span style={{ fontSize: 10 }}>{isSectionCollapsed ? '▶' : '▼'}</span>}
              </div>
              {!isSectionCollapsed && section.items.map(item => {
                const isActive = currentPage === item.id || (currentPage === 'user-detail' && item.id === 'users');
                return (
                  <div
                    key={item.id}
                    style={navItemStyle(isActive)}
                    onClick={() => onNavigate(item.id as Page)}
                    title={collapsed ? item.label : undefined}
                  >
                    {isActive && <span style={activeDotStyle} />}
                    <span style={navIconStyle}>{item.icon}</span>
                    {!collapsed && <span style={{ flex: 1 }}>{item.label}</span>}
                    {!collapsed && item.badge != null && (
                      <span style={{ background: '#ef4444', color: '#fff', fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 10, minWidth: 18, textAlign: 'center' }}>
                        {item.badge}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Footer user info */}
      <div style={footerStyle}>
        <div style={avatarStyle}>A</div>
        <div style={userInfoStyle}>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            Admin User
          </div>
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', whiteSpace: 'nowrap' }}>
            admin@stardust.io
          </div>
        </div>
      </div>
    </aside>
  );
}
