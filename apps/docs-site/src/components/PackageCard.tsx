// Package info card component

import React from 'react';
import type { PackageDoc } from '../types';
import { layerColors, layerLabels } from '../content/packages';

interface PackageCardProps {
  pkg: PackageDoc;
  onClick?: () => void;
  compact?: boolean;
}

const styles = {
  card: (hovering: boolean, compact: boolean): React.CSSProperties => ({
    background: hovering ? '#1e2235' : '#161b2e',
    border: `1px solid ${hovering ? '#3d4f7c' : '#252d45'}`,
    borderRadius: '12px',
    padding: compact ? '16px' : '24px',
    cursor: 'pointer',
    transition: 'all 0.2s ease',
    display: 'flex',
    flexDirection: 'column',
    gap: compact ? '8px' : '12px',
    height: '100%',
    boxSizing: 'border-box',
    transform: hovering ? 'translateY(-2px)' : 'translateY(0)',
    boxShadow: hovering ? '0 8px 24px rgba(0,0,0,0.3)' : '0 2px 8px rgba(0,0,0,0.15)',
  }),
  header: {
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: '8px',
  } as React.CSSProperties,
  nameRow: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '4px',
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontSize: '13px',
    fontWeight: 600,
    color: '#a8b2d8',
    fontFamily: 'monospace',
    whiteSpace: 'nowrap' as const,
    overflow: 'hidden' as const,
    textOverflow: 'ellipsis' as const,
  } as React.CSSProperties,
  fullName: {
    fontSize: '11px',
    color: '#4a5568',
    fontFamily: 'monospace',
    whiteSpace: 'nowrap' as const,
    overflow: 'hidden' as const,
    textOverflow: 'ellipsis' as const,
  } as React.CSSProperties,
  layerBadge: (layer: string): React.CSSProperties => ({
    fontSize: '10px',
    fontWeight: 600,
    padding: '2px 8px',
    borderRadius: '20px',
    background: `${layerColors[layer] ?? '#888'}22`,
    color: layerColors[layer] ?? '#888',
    border: `1px solid ${layerColors[layer] ?? '#888'}44`,
    whiteSpace: 'nowrap',
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    flexShrink: 0,
  }),
  description: (compact: boolean): React.CSSProperties => ({
    fontSize: compact ? '12px' : '13px',
    color: '#8892b0',
    lineHeight: '1.6',
    flex: 1,
    display: '-webkit-box',
    WebkitLineClamp: compact ? 2 : 3,
    WebkitBoxOrient: 'vertical' as const,
    overflow: 'hidden',
  }),
  footer: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '8px',
    paddingTop: '8px',
    borderTop: '1px solid #252d45',
    marginTop: 'auto',
  } as React.CSSProperties,
  version: {
    fontSize: '11px',
    color: '#4a5568',
    fontFamily: 'monospace',
  } as React.CSSProperties,
  tags: {
    display: 'flex',
    flexWrap: 'wrap' as const,
    gap: '4px',
    marginTop: '4px',
  },
  tag: {
    fontSize: '10px',
    padding: '1px 7px',
    borderRadius: '4px',
    background: '#1a2040',
    color: '#5a6580',
    border: '1px solid #252d45',
    fontFamily: 'monospace',
  } as React.CSSProperties,
  installCmd: {
    fontSize: '11px',
    fontFamily: 'monospace',
    color: '#4a9eff',
    background: '#0d1117',
    padding: '4px 8px',
    borderRadius: '4px',
    border: '1px solid #1e2a3a',
    whiteSpace: 'nowrap' as const,
    overflow: 'hidden' as const,
    textOverflow: 'ellipsis' as const,
    maxWidth: '180px',
  } as React.CSSProperties,
  arrow: {
    color: '#4a5568',
    fontSize: '14px',
    transition: 'color 0.2s',
  } as React.CSSProperties,
};

export function PackageCard({ pkg, onClick, compact = false }: PackageCardProps) {
  const [hovering, setHovering] = React.useState(false);

  return (
    <div
      style={styles.card(hovering, compact)}
      onClick={onClick}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
    >
      <div style={styles.header}>
        <div style={styles.nameRow}>
          <span style={styles.name}>{pkg.fullName}</span>
          {!compact && <span style={styles.fullName}>packages/{pkg.name}</span>}
        </div>
        <span style={styles.layerBadge(pkg.layer)}>{layerLabels[pkg.layer] ?? pkg.layer}</span>
      </div>

      <p style={styles.description(compact)}>{pkg.description}</p>

      {!compact && (
        <div style={styles.tags}>
          {pkg.tags.slice(0, 4).map((tag) => (
            <span key={tag} style={styles.tag}>{tag}</span>
          ))}
          {pkg.tags.length > 4 && (
            <span style={{ ...styles.tag, color: '#3d4f6a' }}>+{pkg.tags.length - 4}</span>
          )}
        </div>
      )}

      <div style={styles.footer}>
        <span style={styles.installCmd}>{pkg.installCommand}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={styles.version}>v{pkg.version}</span>
          <span style={{ ...styles.arrow, color: hovering ? '#6366f1' : '#4a5568' }}>→</span>
        </div>
      </div>
    </div>
  );
}
