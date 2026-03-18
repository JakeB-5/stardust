// Documentation search with keyboard shortcut (Cmd+K)

import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { SearchResult } from '../types';
import { packages } from '../content/packages';

function buildSearchIndex(): SearchResult[] {
  const results: SearchResult[] = [];

  // Pages
  const pages: SearchResult[] = [
    { type: 'page', title: 'Getting Started', description: 'Installation, setup, and your first Stardust app', href: '#getting-started' },
    { type: 'page', title: 'Packages Overview', description: 'Browse all 21 Stardust packages', href: '#packages' },
    { type: 'page', title: 'API Reference', description: 'Full API reference for all packages', href: '#api-reference' },
    { type: 'page', title: 'Examples', description: 'Real-world code examples', href: '#examples' },
  ];
  results.push(...pages);

  // Packages
  for (const pkg of packages) {
    results.push({
      type: 'package',
      title: pkg.fullName,
      description: pkg.description,
      href: `#packages/${pkg.name}`,
      package: pkg.name,
    });

    // API entries
    for (const api of pkg.apiSummary) {
      results.push({
        type: 'api',
        title: api.name,
        description: api.description,
        href: `#packages/${pkg.name}#${api.name.toLowerCase()}`,
        package: pkg.name,
      });
    }
  }

  return results;
}

const searchIndex = buildSearchIndex();

function search(query: string): SearchResult[] {
  if (!query.trim()) return [];
  const q = query.toLowerCase();
  return searchIndex
    .filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        (r.package && r.package.toLowerCase().includes(q))
    )
    .slice(0, 12);
}

const typeIcons: Record<string, string> = {
  page: '📄',
  package: '📦',
  api: '⚡',
  example: '💡',
};

const typeColors: Record<string, string> = {
  page: '#6366f1',
  package: '#10b981',
  api: '#f59e0b',
  example: '#ef4444',
};

const styles = {
  trigger: (isOpen: boolean): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    padding: '6px 12px',
    background: isOpen ? '#1e2235' : '#161b2e',
    border: '1px solid',
    borderColor: isOpen ? '#6366f1' : '#252d45',
    borderRadius: '8px',
    cursor: 'pointer',
    color: '#8892b0',
    fontSize: '13px',
    minWidth: '200px',
    transition: 'all 0.2s',
  }),
  triggerKbd: {
    marginLeft: 'auto',
    fontSize: '10px',
    padding: '1px 5px',
    borderRadius: '4px',
    background: '#1a2040',
    border: '1px solid #252d45',
    color: '#4a5568',
    fontFamily: 'monospace',
  } as React.CSSProperties,
  overlay: {
    position: 'fixed' as const,
    inset: 0,
    background: 'rgba(0,0,0,0.7)',
    zIndex: 1000,
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'center',
    paddingTop: '80px',
  },
  modal: {
    background: '#161b2e',
    border: '1px solid #252d45',
    borderRadius: '14px',
    width: '100%',
    maxWidth: '560px',
    boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
    overflow: 'hidden',
  } as React.CSSProperties,
  inputRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '14px 16px',
    borderBottom: '1px solid #252d45',
  } as React.CSSProperties,
  searchIcon: {
    color: '#4a5568',
    fontSize: '16px',
    flexShrink: 0,
  } as React.CSSProperties,
  input: {
    flex: 1,
    background: 'transparent',
    border: 'none',
    outline: 'none',
    color: '#e2e8f0',
    fontSize: '15px',
    fontFamily: 'inherit',
  } as React.CSSProperties,
  escKbd: {
    fontSize: '10px',
    padding: '2px 6px',
    borderRadius: '4px',
    background: '#1a2040',
    border: '1px solid #252d45',
    color: '#4a5568',
    cursor: 'pointer',
    fontFamily: 'monospace',
  } as React.CSSProperties,
  results: {
    maxHeight: '420px',
    overflowY: 'auto' as const,
  },
  resultGroup: {
    padding: '8px 0',
  } as React.CSSProperties,
  groupLabel: {
    fontSize: '10px',
    fontWeight: 700,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.1em',
    color: '#4a5568',
    padding: '4px 16px',
  } as React.CSSProperties,
  resultItem: (active: boolean): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    padding: '8px 16px',
    cursor: 'pointer',
    background: active ? 'rgba(99,102,241,0.1)' : 'transparent',
    transition: 'background 0.1s',
  }),
  resultIcon: (type: string): React.CSSProperties => ({
    width: '28px',
    height: '28px',
    borderRadius: '6px',
    background: `${typeColors[type] ?? '#888'}18`,
    border: `1px solid ${typeColors[type] ?? '#888'}30`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '13px',
    flexShrink: 0,
  }),
  resultText: {
    flex: 1,
    minWidth: 0,
  } as React.CSSProperties,
  resultTitle: {
    fontSize: '13px',
    fontWeight: 500,
    color: '#c9d1d9',
    fontFamily: 'monospace',
    whiteSpace: 'nowrap' as const,
    overflow: 'hidden' as const,
    textOverflow: 'ellipsis' as const,
  } as React.CSSProperties,
  resultDesc: {
    fontSize: '11px',
    color: '#6b7280',
    whiteSpace: 'nowrap' as const,
    overflow: 'hidden' as const,
    textOverflow: 'ellipsis' as const,
    marginTop: '1px',
  } as React.CSSProperties,
  typeBadge: (type: string): React.CSSProperties => ({
    fontSize: '10px',
    padding: '1px 7px',
    borderRadius: '4px',
    background: `${typeColors[type] ?? '#888'}18`,
    color: typeColors[type] ?? '#888',
    border: `1px solid ${typeColors[type] ?? '#888'}30`,
    textTransform: 'capitalize' as const,
    flexShrink: 0,
  }),
  empty: {
    padding: '32px 16px',
    textAlign: 'center' as const,
    color: '#4a5568',
    fontSize: '13px',
  } as React.CSSProperties,
  footer: {
    padding: '8px 16px',
    borderTop: '1px solid #252d45',
    display: 'flex',
    gap: '16px',
    fontSize: '11px',
    color: '#4a5568',
  } as React.CSSProperties,
  footerKbd: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    fontFamily: 'monospace',
  } as React.CSSProperties,
};

export function SearchBox({ onNavigate }: { onNavigate?: (href: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setResults(search(query));
    setActiveIndex(0);
  }, [query]);

  const openSearch = useCallback(() => {
    setOpen(true);
    setQuery('');
    setTimeout(() => inputRef.current?.focus(), 10);
  }, []);

  const closeSearch = useCallback(() => {
    setOpen(false);
    setQuery('');
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        open ? closeSearch() : openSearch();
      }
      if (e.key === 'Escape' && open) closeSearch();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, openSearch, closeSearch]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && results[activeIndex]) {
      const result = results[activeIndex];
      if (result) {
        onNavigate?.(result.href);
        closeSearch();
      }
    }
  };

  // Group results by type
  const grouped = results.reduce<Record<string, SearchResult[]>>((acc, r) => {
    if (!acc[r.type]) acc[r.type] = [];
    acc[r.type]!.push(r);
    return acc;
  }, {});

  let globalIndex = 0;

  return (
    <>
      <button style={styles.trigger(open)} onClick={openSearch}>
        <span style={{ fontSize: '13px' }}>🔍</span>
        <span>Search docs...</span>
        <kbd style={styles.triggerKbd}>⌘K</kbd>
      </button>

      {open && (
        <div style={styles.overlay} onClick={(e) => { if (e.target === e.currentTarget) closeSearch(); }}>
          <div style={styles.modal}>
            <div style={styles.inputRow}>
              <span style={styles.searchIcon}>🔍</span>
              <input
                ref={inputRef}
                style={styles.input}
                placeholder="Search documentation..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
              />
              <kbd style={styles.escKbd} onClick={closeSearch}>ESC</kbd>
            </div>

            <div style={styles.results}>
              {results.length === 0 && query && (
                <div style={styles.empty}>No results for &ldquo;{query}&rdquo;</div>
              )}
              {results.length === 0 && !query && (
                <div style={styles.empty}>Start typing to search documentation...</div>
              )}
              {Object.entries(grouped).map(([type, items]) => (
                <div key={type} style={styles.resultGroup}>
                  <div style={styles.groupLabel}>{type === 'api' ? 'API' : type.charAt(0).toUpperCase() + type.slice(1)}s</div>
                  {items.map((r) => {
                    const idx = globalIndex++;
                    const isActive = idx === activeIndex;
                    return (
                      <div
                        key={r.href}
                        style={styles.resultItem(isActive)}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => { onNavigate?.(r.href); closeSearch(); }}
                      >
                        <div style={styles.resultIcon(r.type)}>{typeIcons[r.type] ?? '📄'}</div>
                        <div style={styles.resultText}>
                          <div style={styles.resultTitle}>{r.title}</div>
                          <div style={styles.resultDesc}>{r.description}</div>
                        </div>
                        <span style={styles.typeBadge(r.type)}>{r.type}</span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            <div style={styles.footer}>
              <span style={styles.footerKbd}><kbd>↑↓</kbd> Navigate</span>
              <span style={styles.footerKbd}><kbd>↵</kbd> Select</span>
              <span style={styles.footerKbd}><kbd>ESC</kbd> Close</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
