// Package overview page listing all 21 packages with descriptions and links

import React, { useState, useMemo } from 'react';
import { PackageCard } from '../components/PackageCard';
import { DocLayout, docsSidebarItems } from '../components/DocLayout';
import { packages, packagesByLayer, layerLabels, layerColors } from '../content/packages';
import type { PackageLayer } from '../types';

interface PackagesProps {
  onNavigate: (page: string) => void;
}

const layers: PackageLayer[] = ['core', 'infrastructure', 'application', 'developer'];

const layerDescriptions: Record<string, string> = {
  core: 'Foundational primitives used by all other packages. No external runtime dependencies.',
  infrastructure: 'Integrations with databases, caches, queues, and other infrastructure services.',
  application: 'Higher-level patterns for building application features like auth, routing, and real-time.',
  developer: 'Developer experience tools for testing, CLI development, and tooling.',
};

const styles = {
  content: {
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    color: '#e2e8f0',
  } as React.CSSProperties,
  header: {
    marginBottom: '32px',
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
    margin: 0,
    lineHeight: '1.6',
  } as React.CSSProperties,
  toolbar: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    marginBottom: '28px',
    flexWrap: 'wrap' as const,
  } as React.CSSProperties,
  searchInput: {
    flex: 1,
    minWidth: '200px',
    maxWidth: '320px',
    padding: '8px 14px 8px 36px',
    background: '#161b2e',
    border: '1px solid #252d45',
    borderRadius: '8px',
    color: '#e2e8f0',
    fontSize: '13px',
    outline: 'none',
    fontFamily: 'inherit',
    position: 'relative' as const,
  } as React.CSSProperties,
  searchWrapper: {
    position: 'relative' as const,
    flex: 1,
    minWidth: '200px',
    maxWidth: '320px',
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
  filterBtns: {
    display: 'flex',
    gap: '6px',
    flexWrap: 'wrap' as const,
  } as React.CSSProperties,
  filterBtn: (active: boolean, layer: string): React.CSSProperties => ({
    padding: '5px 12px',
    borderRadius: '6px',
    border: '1px solid',
    borderColor: active ? layerColors[layer] ?? '#6366f1' : '#252d45',
    background: active ? `${layerColors[layer] ?? '#6366f1'}15` : 'transparent',
    color: active ? layerColors[layer] ?? '#818cf8' : '#6b7280',
    fontSize: '12px',
    fontWeight: active ? 600 : 400,
    cursor: 'pointer',
    transition: 'all 0.15s',
    letterSpacing: '0.02em',
  }),
  count: {
    fontSize: '12px',
    color: '#4a5568',
    marginLeft: 'auto',
    whiteSpace: 'nowrap' as const,
  } as React.CSSProperties,
  layerSection: {
    marginBottom: '40px',
  } as React.CSSProperties,
  layerHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    marginBottom: '6px',
  } as React.CSSProperties,
  layerDot: (layer: string): React.CSSProperties => ({
    width: '10px',
    height: '10px',
    borderRadius: '50%',
    background: layerColors[layer] ?? '#888',
    flexShrink: 0,
  }),
  layerTitle: (layer: string): React.CSSProperties => ({
    fontSize: '14px',
    fontWeight: 700,
    color: layerColors[layer] ?? '#888',
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
  }),
  layerDesc: {
    fontSize: '12px',
    color: '#4a5568',
    marginBottom: '16px',
    marginLeft: '20px',
  } as React.CSSProperties,
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
    gap: '14px',
  } as React.CSSProperties,
  emptyState: {
    textAlign: 'center' as const,
    padding: '60px 0',
    color: '#4a5568',
  } as React.CSSProperties,
  emptyIcon: {
    fontSize: '40px',
    marginBottom: '12px',
  } as React.CSSProperties,
  emptyText: {
    fontSize: '14px',
    color: '#4a5568',
  } as React.CSSProperties,
  divider: {
    height: '1px',
    background: '#1e2540',
    margin: '32px 0',
  } as React.CSSProperties,
  statsRow: {
    display: 'flex',
    gap: '24px',
    padding: '16px 20px',
    background: '#0d1020',
    borderRadius: '10px',
    border: '1px solid #1e2540',
    marginBottom: '28px',
    flexWrap: 'wrap' as const,
  } as React.CSSProperties,
  stat: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '2px',
  } as React.CSSProperties,
  statValue: {
    fontSize: '22px',
    fontWeight: 800,
    color: '#818cf8',
    letterSpacing: '-0.5px',
    lineHeight: 1,
  } as React.CSSProperties,
  statLabel: {
    fontSize: '11px',
    color: '#4a5568',
    textTransform: 'uppercase' as const,
    letterSpacing: '0.08em',
  } as React.CSSProperties,
};

export function Packages({ onNavigate }: PackagesProps) {
  const [query, setQuery] = useState('');
  const [activeLayer, setActiveLayer] = useState<string>('all');

  const filtered = useMemo(() => {
    let list = packages;
    if (activeLayer !== 'all') {
      list = list.filter((p) => p.layer === activeLayer);
    }
    if (query.trim()) {
      const q = query.toLowerCase();
      list = list.filter(
        (p) =>
          p.name.includes(q) ||
          p.fullName.includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.tags.some((t) => t.includes(q))
      );
    }
    return list;
  }, [query, activeLayer]);

  const filteredByLayer = layers.reduce<Record<string, typeof packages>>((acc, layer) => {
    acc[layer] = filtered.filter((p) => p.layer === layer);
    return acc;
  }, {});

  const visibleLayers = layers.filter((l) => (filteredByLayer[l]?.length ?? 0) > 0);

  return (
    <DocLayout
      sidebarItems={docsSidebarItems}
      currentPath="packages"
      onNavigate={onNavigate}
    >
      <div style={styles.content}>
        <div style={styles.header}>
          <h1 style={styles.h1}>Packages</h1>
          <p style={styles.lead}>
            {packages.length} packages organized across 4 layers. Each package is independently
            installable and designed to compose with the others.
          </p>
        </div>

        {/* Stats */}
        <div style={styles.statsRow}>
          {[
            { value: packages.length.toString(), label: 'Total Packages' },
            ...layers.map((l) => ({
              value: (packagesByLayer[l]?.length ?? 0).toString(),
              label: layerLabels[l] ?? l,
            })),
          ].map(({ value, label }) => (
            <div key={label} style={styles.stat}>
              <span style={styles.statValue}>{value}</span>
              <span style={styles.statLabel}>{label}</span>
            </div>
          ))}
        </div>

        {/* Toolbar */}
        <div style={styles.toolbar}>
          <div style={styles.searchWrapper}>
            <span style={styles.searchIcon}>🔍</span>
            <input
              style={styles.searchInput}
              placeholder="Filter packages..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div style={styles.filterBtns}>
            <button
              style={styles.filterBtn(activeLayer === 'all', 'core')}
              onClick={() => setActiveLayer('all')}
            >
              All ({packages.length})
            </button>
            {layers.map((layer) => (
              <button
                key={layer}
                style={styles.filterBtn(activeLayer === layer, layer)}
                onClick={() => setActiveLayer(layer)}
              >
                {layerLabels[layer]} ({packagesByLayer[layer]?.length ?? 0})
              </button>
            ))}
          </div>

          <span style={styles.count}>
            {filtered.length} / {packages.length} packages
          </span>
        </div>

        {/* Package Grids by Layer */}
        {visibleLayers.length === 0 ? (
          <div style={styles.emptyState}>
            <div style={styles.emptyIcon}>📦</div>
            <p style={styles.emptyText}>No packages found matching &ldquo;{query}&rdquo;</p>
          </div>
        ) : (
          visibleLayers.map((layer, i) => {
            const layerPkgs = filteredByLayer[layer] ?? [];
            return (
              <React.Fragment key={layer}>
                {i > 0 && <div style={styles.divider} />}
                <div style={styles.layerSection}>
                  <div style={styles.layerHeader}>
                    <div style={styles.layerDot(layer)} />
                    <span style={styles.layerTitle(layer)}>{layerLabels[layer]}</span>
                    <span style={{ fontSize: '11px', color: '#3d4f6a' }}>
                      ({layerPkgs.length} packages)
                    </span>
                  </div>
                  <p style={styles.layerDesc}>{layerDescriptions[layer]}</p>
                  <div style={styles.grid}>
                    {layerPkgs.map((pkg) => (
                      <PackageCard
                        key={pkg.name}
                        pkg={pkg}
                        onClick={() => onNavigate(`packages/${pkg.name}`)}
                      />
                    ))}
                  </div>
                </div>
              </React.Fragment>
            );
          })
        )}
      </div>
    </DocLayout>
  );
}
