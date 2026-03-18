// Documentation layout: sidebar navigation + main content area + TOC

import React, { useState } from 'react';
import { TableOfContents } from './TableOfContents';
import type { TOCEntry, NavItem } from '../types';

interface DocLayoutProps {
  children: React.ReactNode;
  tocEntries?: TOCEntry[];
  sidebarItems: NavItem[];
  currentPath: string;
  onNavigate: (page: string) => void;
}

const styles = {
  layout: {
    display: 'flex',
    minHeight: '100vh',
    paddingTop: '60px',
    background: '#0a0d18',
  } as React.CSSProperties,
  sidebar: {
    width: '240px',
    flexShrink: 0,
    position: 'sticky' as const,
    top: '60px',
    height: 'calc(100vh - 60px)',
    overflowY: 'auto' as const,
    borderRight: '1px solid #1e2540',
    padding: '24px 0',
    background: '#0d1020',
  },
  sidebarSection: {
    marginBottom: '24px',
  } as React.CSSProperties,
  sidebarLabel: {
    fontSize: '10px',
    fontWeight: 700,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.1em',
    color: '#3d4f6a',
    padding: '0 20px',
    marginBottom: '6px',
  } as React.CSSProperties,
  sidebarItem: (active: boolean, hasChildren: boolean): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '6px 20px',
    fontSize: '13px',
    color: active ? '#818cf8' : '#8892b0',
    cursor: 'pointer',
    background: active ? 'rgba(99,102,241,0.08)' : 'transparent',
    borderLeft: active ? '2px solid #6366f1' : '2px solid transparent',
    transition: 'all 0.15s',
    fontWeight: active ? 500 : 400,
  }),
  sidebarChild: (active: boolean): React.CSSProperties => ({
    display: 'block',
    padding: '4px 20px 4px 32px',
    fontSize: '12px',
    color: active ? '#818cf8' : '#6b7280',
    cursor: 'pointer',
    background: active ? 'rgba(99,102,241,0.05)' : 'transparent',
    transition: 'color 0.15s',
    borderLeft: active ? '2px solid rgba(99,102,241,0.5)' : '2px solid transparent',
  }),
  chevron: (open: boolean): React.CSSProperties => ({
    fontSize: '10px',
    color: '#4a5568',
    transform: open ? 'rotate(90deg)' : 'rotate(0deg)',
    transition: 'transform 0.2s',
  }),
  divider: {
    height: '1px',
    background: '#1e2540',
    margin: '12px 20px',
  } as React.CSSProperties,
  main: {
    flex: 1,
    minWidth: 0,
    padding: '40px 48px',
    maxWidth: '860px',
  } as React.CSSProperties,
  tocWrapper: {
    width: '220px',
    flexShrink: 0,
    padding: '24px 16px 40px',
  } as React.CSSProperties,
};

function SidebarItem({
  item,
  currentPath,
  onNavigate,
}: {
  item: NavItem;
  currentPath: string;
  onNavigate: (page: string) => void;
}) {
  const [expanded, setExpanded] = useState(
    item.children?.some((c) => c.href === currentPath) ?? false
  );
  const isActive = item.href === currentPath;
  const hasChildren = (item.children?.length ?? 0) > 0;

  return (
    <div>
      <div
        style={styles.sidebarItem(isActive, hasChildren)}
        onClick={() => {
          if (hasChildren) {
            setExpanded((e) => !e);
          } else {
            onNavigate(item.href);
          }
        }}
      >
        <span>{item.label}</span>
        {hasChildren && <span style={styles.chevron(expanded)}>▶</span>}
      </div>

      {hasChildren && expanded && (
        <div>
          {item.children!.map((child) => (
            <div
              key={child.href}
              style={styles.sidebarChild(child.href === currentPath)}
              onClick={() => onNavigate(child.href)}
            >
              {child.label}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function DocLayout({
  children,
  tocEntries = [],
  sidebarItems,
  currentPath,
  onNavigate,
}: DocLayoutProps) {
  return (
    <div style={styles.layout}>
      {/* Sidebar */}
      <aside style={styles.sidebar}>
        {sidebarItems.map((section, i) => (
          <div key={i} style={styles.sidebarSection}>
            {section.label && (
              <div style={styles.sidebarLabel}>{section.label}</div>
            )}
            {section.children?.map((item) => (
              <SidebarItem
                key={item.href}
                item={item}
                currentPath={currentPath}
                onNavigate={onNavigate}
              />
            ))}
            {i < sidebarItems.length - 1 && <div style={styles.divider} />}
          </div>
        ))}
      </aside>

      {/* Main content */}
      <main style={styles.main}>{children}</main>

      {/* Table of Contents */}
      {tocEntries.length > 0 && (
        <div style={styles.tocWrapper}>
          <TableOfContents entries={tocEntries} />
        </div>
      )}
    </div>
  );
}

// Standard sidebar navigation items
export const docsSidebarItems: NavItem[] = [
  {
    label: 'Introduction',
    href: '',
    children: [
      { label: 'Overview', href: 'home' },
      { label: 'Getting Started', href: 'getting-started' },
    ],
  },
  {
    label: 'Packages',
    href: '',
    children: [
      { label: 'All Packages', href: 'packages' },
      { label: 'Core', href: 'packages/core' },
      { label: 'UI Components', href: 'packages/ui' },
      { label: 'HTTP Client', href: 'packages/http' },
      { label: 'Authentication', href: 'packages/auth' },
      { label: 'Database', href: 'packages/db' },
      { label: 'Cache', href: 'packages/cache' },
      { label: 'Events', href: 'packages/events' },
      { label: 'Queue', href: 'packages/queue' },
      { label: 'Logging', href: 'packages/logging' },
      { label: 'Metrics', href: 'packages/metrics' },
      { label: 'Router', href: 'packages/router' },
      { label: 'Validation', href: 'packages/validation' },
      { label: 'Crypto', href: 'packages/crypto' },
      { label: 'Storage', href: 'packages/storage' },
      { label: 'Mail', href: 'packages/mail' },
      { label: 'Realtime', href: 'packages/realtime' },
      { label: 'Rate Limit', href: 'packages/ratelimit' },
      { label: 'AI', href: 'packages/ai' },
      { label: 'GraphQL', href: 'packages/graphql' },
      { label: 'Testing', href: 'packages/testing' },
      { label: 'CLI', href: 'packages/cli' },
    ],
  },
  {
    label: 'Reference',
    href: '',
    children: [
      { label: 'API Reference', href: 'api-reference' },
      { label: 'Examples', href: 'examples' },
    ],
  },
];
