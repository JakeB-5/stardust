// API reference page with searchable function/class listings

import React, { useState, useMemo } from 'react';
import { DocLayout, docsSidebarItems } from '../components/DocLayout';
import { CodeBlock } from '../components/CodeBlock';
import { packages, layerColors } from '../content/packages';
import type { ApiEntry } from '../types';

interface APIReferenceProps {
  onNavigate: (page: string) => void;
}

const kindIcons: Record<string, string> = {
  function: 'ƒ',
  class: 'C',
  interface: 'I',
  type: 'T',
  constant: 'K',
};

const kindColors: Record<string, string> = {
  function: '#10b981',
  class: '#6366f1',
  interface: '#0ea5e9',
  type: '#f59e0b',
  constant: '#ef4444',
};

interface FlatApiEntry extends ApiEntry {
  packageName: string;
  packageFullName: string;
  packageLayer: string;
}

const allEntries: FlatApiEntry[] = packages.flatMap((pkg) =>
  pkg.apiSummary.map((entry) => ({
    ...entry,
    packageName: pkg.name,
    packageFullName: pkg.fullName,
    packageLayer: pkg.layer,
  }))
);

const styles = {
  content: {
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    color: '#e2e8f0',
  } as React.CSSProperties,
  h1: {
    fontSize: '32px',
    fontWeight: 800,
    color: '#e2e8f0',
    margin: '0 0 12px',
    letterSpacing: '-0.5px',
  } as React.CSSProperties,
  lead: {
    fontSize: '15px',
    color: '#8892b0',
    marginBottom: '28px',
    lineHeight: '1.6',
  } as React.CSSProperties,
  toolbar: {
    display: 'flex',
    gap: '10px',
    marginBottom: '24px',
    flexWrap: 'wrap' as const,
    alignItems: 'center',
  } as React.CSSProperties,
  searchWrapper: {
    position: 'relative' as const,
    flex: 1,
    minWidth: '220px',
    maxWidth: '360px',
  } as React.CSSProperties,
  searchIcon: {
    position: 'absolute' as const,
    left: '10px',
    top: '50%',
    transform: 'translateY(-50%)',
    color: '#4a5568',
    fontSize: '14px',
    pointerEvents: 'none' as const,
  } as React.CSSProperties,
  searchInput: {
    width: '100%',
    padding: '8px 14px 8px 36px',
    background: '#161b2e',
    border: '1px solid #252d45',
    borderRadius: '8px',
    color: '#e2e8f0',
    fontSize: '13px',
    outline: 'none',
    fontFamily: 'inherit',
    boxSizing: 'border-box' as const,
  } as React.CSSProperties,
  filterRow: {
    display: 'flex',
    gap: '6px',
    flexWrap: 'wrap' as const,
  } as React.CSSProperties,
  filterBtn: (active: boolean, color?: string): React.CSSProperties => ({
    padding: '5px 12px',
    borderRadius: '6px',
    border: '1px solid',
    borderColor: active ? (color ?? '#6366f1') : '#252d45',
    background: active ? `${color ?? '#6366f1'}15` : 'transparent',
    color: active ? (color ?? '#818cf8') : '#6b7280',
    fontSize: '12px',
    fontWeight: active ? 600 : 400,
    cursor: 'pointer',
    transition: 'all 0.15s',
  }),
  resultCount: {
    fontSize: '12px',
    color: '#4a5568',
    marginLeft: 'auto',
    alignSelf: 'center',
    whiteSpace: 'nowrap' as const,
  } as React.CSSProperties,
  table: {
    width: '100%',
    borderCollapse: 'collapse' as const,
    fontSize: '13px',
  } as React.CSSProperties,
  thead: {
    position: 'sticky' as const,
    top: '60px',
    zIndex: 10,
  } as React.CSSProperties,
  th: {
    textAlign: 'left' as const,
    padding: '10px 14px',
    fontSize: '11px',
    fontWeight: 700,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.08em',
    color: '#4a5568',
    background: '#0d1020',
    borderBottom: '1px solid #1e2540',
    whiteSpace: 'nowrap' as const,
  } as React.CSSProperties,
  row: (hovering: boolean): React.CSSProperties => ({
    background: hovering ? '#111827' : 'transparent',
    borderBottom: '1px solid #1a2040',
    transition: 'background 0.1s',
    cursor: 'pointer',
  }),
  td: {
    padding: '10px 14px',
    verticalAlign: 'top',
  } as React.CSSProperties,
  kindBadge: (kind: string): React.CSSProperties => ({
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '20px',
    height: '20px',
    borderRadius: '4px',
    background: `${kindColors[kind] ?? '#888'}18`,
    border: `1px solid ${kindColors[kind] ?? '#888'}30`,
    fontSize: '10px',
    fontWeight: 800,
    color: kindColors[kind] ?? '#888',
    fontFamily: 'monospace',
  }),
  entryName: {
    fontFamily: 'monospace',
    fontWeight: 600,
    color: '#c9d1d9',
    fontSize: '13px',
  } as React.CSSProperties,
  signature: {
    fontFamily: 'monospace',
    fontSize: '11px',
    color: '#4a7aaf',
    display: 'block',
    marginTop: '3px',
    whiteSpace: 'pre-wrap' as const,
    wordBreak: 'break-all' as const,
  } as React.CSSProperties,
  packageBadge: (layer: string): React.CSSProperties => ({
    fontSize: '11px',
    padding: '2px 8px',
    borderRadius: '4px',
    background: `${layerColors[layer] ?? '#888'}10`,
    color: layerColors[layer] ?? '#888',
    border: `1px solid ${layerColors[layer] ?? '#888'}25`,
    fontFamily: 'monospace',
    whiteSpace: 'nowrap',
  }),
  desc: {
    fontSize: '12px',
    color: '#6b7280',
    lineHeight: '1.5',
  } as React.CSSProperties,
  expandedRow: {
    background: '#0d1020',
    borderBottom: '1px solid #1a2040',
  } as React.CSSProperties,
  expandedCell: {
    padding: '16px 20px',
  } as React.CSSProperties,
  emptyState: {
    textAlign: 'center' as const,
    padding: '60px 0',
    color: '#4a5568',
    fontSize: '14px',
  } as React.CSSProperties,
  statsBar: {
    display: 'flex',
    gap: '24px',
    padding: '14px 20px',
    background: '#0d1020',
    borderRadius: '10px',
    border: '1px solid #1e2540',
    marginBottom: '24px',
    flexWrap: 'wrap' as const,
  } as React.CSSProperties,
  stat: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '2px',
  } as React.CSSProperties,
  statValue: {
    fontSize: '20px',
    fontWeight: 800,
    color: '#818cf8',
    lineHeight: 1,
  } as React.CSSProperties,
  statLabel: {
    fontSize: '10px',
    color: '#4a5568',
    textTransform: 'uppercase' as const,
    letterSpacing: '0.08em',
  } as React.CSSProperties,
};

const kinds = ['function', 'class', 'interface', 'type', 'constant'] as const;

function ApiRow({ entry, onNavigate }: { entry: FlatApiEntry; onNavigate: (p: string) => void }) {
  const [hovering, setHovering] = useState(false);
  const [expanded, setExpanded] = useState(false);

  return (
    <>
      <tr
        style={styles.row(hovering)}
        onMouseEnter={() => setHovering(true)}
        onMouseLeave={() => setHovering(false)}
        onClick={() => setExpanded((e) => !e)}
      >
        <td style={styles.td}>
          <span style={styles.kindBadge(entry.kind)}>{kindIcons[entry.kind] ?? '?'}</span>
        </td>
        <td style={styles.td}>
          <span style={styles.entryName}>{entry.name}</span>
          <code style={styles.signature}>{entry.signature.length > 80 ? entry.signature.slice(0, 80) + '…' : entry.signature}</code>
        </td>
        <td style={styles.td}>
          <span
            style={styles.packageBadge(entry.packageLayer)}
            onClick={(e) => { e.stopPropagation(); onNavigate(`packages/${entry.packageName}`); }}
          >
            {entry.packageFullName}
          </span>
        </td>
        <td style={styles.td}>
          <span style={styles.desc}>{entry.description}</span>
        </td>
        <td style={{ ...styles.td, color: '#4a5568', fontSize: '12px' }}>{expanded ? '▲' : '▼'}</td>
      </tr>
      {expanded && (
        <tr style={styles.expandedRow}>
          <td colSpan={5} style={styles.expandedCell}>
            <div style={{ marginBottom: '10px' }}>
              <p style={{ fontSize: '11px', fontWeight: 700, color: '#4a5568', textTransform: 'uppercase', letterSpacing: '0.08em', margin: '0 0 6px' }}>Full Signature</p>
              <CodeBlock code={entry.signature} language="typescript" />
            </div>
            <p style={{ fontSize: '13px', color: '#8892b0', margin: '0 0 12px', lineHeight: '1.6' }}>{entry.description}</p>
            {entry.returns && (
              <p style={{ fontSize: '12px', color: '#6b7280', margin: 0 }}>
                <strong style={{ color: '#4a5568', textTransform: 'uppercase', fontSize: '10px', letterSpacing: '0.08em' }}>Returns: </strong>
                <code style={{ fontFamily: 'monospace', color: '#10b981' }}>{entry.returns}</code>
              </p>
            )}
            {entry.example && (
              <div style={{ marginTop: '12px' }}>
                <p style={{ fontSize: '11px', fontWeight: 700, color: '#4a5568', textTransform: 'uppercase', letterSpacing: '0.08em', margin: '0 0 6px' }}>Example</p>
                <CodeBlock code={entry.example} language="typescript" />
              </div>
            )}
            <div style={{ marginTop: '12px' }}>
              <span
                style={{ fontSize: '12px', color: '#6366f1', cursor: 'pointer' }}
                onClick={() => onNavigate(`packages/${entry.packageName}`)}
              >
                View full docs for {entry.packageFullName} →
              </span>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

export function APIReference({ onNavigate }: APIReferenceProps) {
  const [query, setQuery] = useState('');
  const [activeKind, setActiveKind] = useState<string>('all');
  const [activePackage, setActivePackage] = useState<string>('all');

  const filtered = useMemo(() => {
    let list = allEntries;
    if (activeKind !== 'all') list = list.filter((e) => e.kind === activeKind);
    if (activePackage !== 'all') list = list.filter((e) => e.packageName === activePackage);
    if (query.trim()) {
      const q = query.toLowerCase();
      list = list.filter(
        (e) =>
          e.name.toLowerCase().includes(q) ||
          e.signature.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q) ||
          e.packageName.includes(q)
      );
    }
    return list;
  }, [query, activeKind, activePackage]);

  const kindCounts = useMemo(
    () =>
      kinds.reduce<Record<string, number>>((acc, k) => {
        acc[k] = allEntries.filter((e) => e.kind === k).length;
        return acc;
      }, {}),
    []
  );

  return (
    <DocLayout
      sidebarItems={docsSidebarItems}
      currentPath="api-reference"
      onNavigate={onNavigate}
    >
      <div style={styles.content}>
        <h1 style={styles.h1}>API Reference</h1>
        <p style={styles.lead}>
          Complete API reference for all {allEntries.length} exported symbols across{' '}
          {packages.length} packages. Click any row to expand the full signature and examples.
        </p>

        {/* Stats */}
        <div style={styles.statsBar}>
          <div style={styles.stat}>
            <span style={styles.statValue}>{allEntries.length}</span>
            <span style={styles.statLabel}>Total Symbols</span>
          </div>
          {kinds.map((k) => (
            <div key={k} style={styles.stat}>
              <span style={{ ...styles.statValue, color: kindColors[k] ?? '#818cf8' }}>
                {kindCounts[k] ?? 0}
              </span>
              <span style={styles.statLabel}>{k}s</span>
            </div>
          ))}
        </div>

        {/* Toolbar */}
        <div style={styles.toolbar}>
          <div style={styles.searchWrapper}>
            <span style={styles.searchIcon}>🔍</span>
            <input
              style={styles.searchInput}
              placeholder="Search by name, signature, or description..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div style={styles.filterRow}>
            <button
              style={styles.filterBtn(activeKind === 'all')}
              onClick={() => setActiveKind('all')}
            >
              All kinds
            </button>
            {kinds.map((k) => (
              <button
                key={k}
                style={styles.filterBtn(activeKind === k, kindColors[k])}
                onClick={() => setActiveKind(k)}
              >
                {k}s ({kindCounts[k] ?? 0})
              </button>
            ))}
          </div>

          <span style={styles.resultCount}>{filtered.length} symbols</span>
        </div>

        {/* Package filter */}
        <div style={{ ...styles.filterRow, marginBottom: '20px', flexWrap: 'wrap' }}>
          <button
            style={styles.filterBtn(activePackage === 'all')}
            onClick={() => setActivePackage('all')}
          >
            All packages
          </button>
          {packages.map((pkg) => (
            <button
              key={pkg.name}
              style={styles.filterBtn(
                activePackage === pkg.name,
                layerColors[pkg.layer]
              )}
              onClick={() => setActivePackage(pkg.name)}
            >
              {pkg.name}
            </button>
          ))}
        </div>

        {/* Table */}
        {filtered.length === 0 ? (
          <div style={styles.emptyState}>
            No symbols found matching your filters.
          </div>
        ) : (
          <table style={styles.table}>
            <thead style={styles.thead}>
              <tr>
                <th style={{ ...styles.th, width: '36px' }}>Kind</th>
                <th style={styles.th}>Name / Signature</th>
                <th style={styles.th}>Package</th>
                <th style={styles.th}>Description</th>
                <th style={{ ...styles.th, width: '24px' }}></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((entry) => (
                <ApiRow
                  key={`${entry.packageName}.${entry.name}`}
                  entry={entry}
                  onNavigate={onNavigate}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </DocLayout>
  );
}
