// Feature showcase grid with icons and descriptions

import React, { useState } from 'react';
import type { FeatureItem } from '../types';

interface FeatureGridProps {
  features: FeatureItem[];
  columns?: 2 | 3 | 4;
}

const styles = {
  grid: (columns: number): React.CSSProperties => ({
    display: 'grid',
    gridTemplateColumns: `repeat(${columns}, 1fr)`,
    gap: '16px',
  }),
  card: (hovering: boolean): React.CSSProperties => ({
    background: hovering ? '#1a1f35' : '#131929',
    border: `1px solid ${hovering ? '#2d3a5c' : '#1e2540'}`,
    borderRadius: '12px',
    padding: '20px',
    transition: 'all 0.2s ease',
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
    transform: hovering ? 'translateY(-2px)' : 'none',
  }),
  iconWrapper: (hovering: boolean): React.CSSProperties => ({
    width: '44px',
    height: '44px',
    borderRadius: '10px',
    background: hovering ? 'rgba(99,102,241,0.15)' : 'rgba(99,102,241,0.08)',
    border: '1px solid rgba(99,102,241,0.2)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '22px',
    transition: 'all 0.2s',
  }),
  title: {
    fontSize: '14px',
    fontWeight: 600,
    color: '#c9d1d9',
    margin: 0,
  } as React.CSSProperties,
  description: {
    fontSize: '13px',
    color: '#6b7280',
    lineHeight: '1.6',
    margin: 0,
  } as React.CSSProperties,
};

function FeatureCardItem({ feature }: { feature: FeatureItem }) {
  const [hovering, setHovering] = useState(false);
  return (
    <div
      style={styles.card(hovering)}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
    >
      <div style={styles.iconWrapper(hovering)}>{feature.icon}</div>
      <div>
        <p style={styles.title}>{feature.title}</p>
        <p style={{ ...styles.description, marginTop: '6px' }}>{feature.description}</p>
      </div>
    </div>
  );
}

export function FeatureGrid({ features, columns = 3 }: FeatureGridProps) {
  return (
    <div style={styles.grid(columns)}>
      {features.map((feature, i) => (
        <FeatureCardItem key={i} feature={feature} />
      ))}
    </div>
  );
}

export const homeFeatures: FeatureItem[] = [
  {
    icon: '🔒',
    title: 'Type-Safe by Default',
    description: 'Every API is designed with TypeScript generics. Catch errors at compile time, not runtime.',
  },
  {
    icon: '⚡',
    title: 'Zero-Config Defaults',
    description: 'Sane defaults for every package. Configure what you need, ignore the rest.',
  },
  {
    icon: '🧩',
    title: 'Composable Architecture',
    description: 'Packages are designed to work together but are independently usable.',
  },
  {
    icon: '🚀',
    title: 'Production Ready',
    description: 'Built-in observability, metrics, structured logging, and health checks.',
  },
  {
    icon: '🧪',
    title: 'Testability First',
    description: 'Every package ships with testing utilities. Mocks, factories, and test helpers included.',
  },
  {
    icon: '📦',
    title: '21 Focused Packages',
    description: 'From core utilities to AI integrations—everything you need in one ecosystem.',
  },
  {
    icon: '🔄',
    title: 'Result Types',
    description: 'Explicit error handling with Result<T, E> types. No more unhandled promise rejections.',
  },
  {
    icon: '🌐',
    title: 'Edge Compatible',
    description: 'Most packages work in Node.js, Deno, Bun, and Cloudflare Workers.',
  },
  {
    icon: '📐',
    title: 'Monorepo Native',
    description: 'Built for monorepo workflows with Turborepo, pnpm workspaces, and shared configs.',
  },
];
