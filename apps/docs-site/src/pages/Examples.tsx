// Code examples page with multiple real-world examples

import React, { useState } from 'react';
import { DocLayout, docsSidebarItems } from '../components/DocLayout';
import { CodeBlock } from '../components/CodeBlock';
import { examples } from '../content/examples';
import { layerColors } from '../content/packages';
import type { ExampleDoc } from '../types';

interface ExamplesProps {
  onNavigate: (page: string) => void;
}

const difficultyColors: Record<string, string> = {
  beginner: '#10b981',
  intermediate: '#f59e0b',
  advanced: '#ef4444',
};

const difficultyLabels: Record<string, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
};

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
    gap: '8px',
    marginBottom: '28px',
    flexWrap: 'wrap' as const,
    alignItems: 'center',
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
  exampleCard: (expanded: boolean): React.CSSProperties => ({
    border: '1px solid',
    borderColor: expanded ? '#3d4f7c' : '#1e2540',
    borderRadius: '12px',
    marginBottom: '16px',
    overflow: 'hidden',
    background: '#0d1020',
    transition: 'border-color 0.2s',
  }),
  cardHeader: (hovering: boolean): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'flex-start',
    gap: '16px',
    padding: '20px 24px',
    cursor: 'pointer',
    background: hovering ? '#111827' : 'transparent',
    transition: 'background 0.1s',
  }),
  cardLeft: {
    flex: 1,
    minWidth: 0,
  } as React.CSSProperties,
  titleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    marginBottom: '6px',
    flexWrap: 'wrap' as const,
  } as React.CSSProperties,
  cardTitle: {
    fontSize: '16px',
    fontWeight: 700,
    color: '#c9d1d9',
    margin: 0,
  } as React.CSSProperties,
  diffBadge: (difficulty: string): React.CSSProperties => ({
    fontSize: '10px',
    fontWeight: 600,
    padding: '2px 8px',
    borderRadius: '20px',
    background: `${difficultyColors[difficulty] ?? '#888'}15`,
    color: difficultyColors[difficulty] ?? '#888',
    border: `1px solid ${difficultyColors[difficulty] ?? '#888'}30`,
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
    whiteSpace: 'nowrap' as const,
  }),
  cardDesc: {
    fontSize: '13px',
    color: '#6b7280',
    margin: '0 0 12px',
    lineHeight: '1.6',
  } as React.CSSProperties,
  packageTags: {
    display: 'flex',
    flexWrap: 'wrap' as const,
    gap: '6px',
  } as React.CSSProperties,
  packageTag: {
    fontSize: '11px',
    padding: '2px 8px',
    borderRadius: '4px',
    background: '#1a2040',
    color: '#5a7aa0',
    border: '1px solid #252d45',
    fontFamily: 'monospace',
    cursor: 'pointer',
    transition: 'all 0.1s',
  } as React.CSSProperties,
  chevronWrapper: {
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    gap: '4px',
    flexShrink: 0,
    paddingTop: '4px',
  } as React.CSSProperties,
  chevron: (expanded: boolean): React.CSSProperties => ({
    fontSize: '12px',
    color: '#4a5568',
    transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
    transition: 'transform 0.2s',
  }),
  expandLabel: {
    fontSize: '10px',
    color: '#4a5568',
    whiteSpace: 'nowrap' as const,
  } as React.CSSProperties,
  cardBody: {
    borderTop: '1px solid #1e2540',
    padding: '24px',
  } as React.CSSProperties,
  emptyState: {
    textAlign: 'center' as const,
    padding: '60px 0',
    color: '#4a5568',
    fontSize: '14px',
  } as React.CSSProperties,
  intro: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: '12px',
    marginBottom: '28px',
  } as React.CSSProperties,
  introCard: (diff: string): React.CSSProperties => ({
    padding: '14px 18px',
    borderRadius: '10px',
    border: '1px solid',
    borderColor: `${difficultyColors[diff] ?? '#888'}25`,
    background: `${difficultyColors[diff] ?? '#888'}08`,
  }),
  introCardTitle: (diff: string): React.CSSProperties => ({
    fontSize: '12px',
    fontWeight: 700,
    color: difficultyColors[diff] ?? '#888',
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
    marginBottom: '4px',
  }),
  introCardDesc: {
    fontSize: '12px',
    color: '#6b7280',
    margin: 0,
    lineHeight: '1.5',
  } as React.CSSProperties,
};

function ExampleCard({ example, onNavigate }: { example: ExampleDoc; onNavigate: (p: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const [hovering, setHovering] = useState(false);

  return (
    <div style={styles.exampleCard(expanded)}>
      <div
        style={styles.cardHeader(hovering && !expanded)}
        onMouseEnter={() => setHovering(true)}
        onMouseLeave={() => setHovering(false)}
        onClick={() => setExpanded((e) => !e)}
      >
        <div style={styles.cardLeft}>
          <div style={styles.titleRow}>
            <h3 style={styles.cardTitle}>{example.title}</h3>
            <span style={styles.diffBadge(example.difficulty)}>
              {difficultyLabels[example.difficulty] ?? example.difficulty}
            </span>
          </div>
          <p style={styles.cardDesc}>{example.description}</p>
          <div style={styles.packageTags}>
            <span style={{ fontSize: '11px', color: '#4a5568', alignSelf: 'center' }}>Uses: </span>
            {example.packages.map((pkg) => (
              <span
                key={pkg}
                style={styles.packageTag}
                onClick={(e) => {
                  e.stopPropagation();
                  onNavigate(`packages/${pkg}`);
                }}
              >
                @stardust/{pkg}
              </span>
            ))}
          </div>
        </div>
        <div style={styles.chevronWrapper}>
          <span style={styles.chevron(expanded)}>▼</span>
          <span style={styles.expandLabel}>{expanded ? 'collapse' : 'expand'}</span>
        </div>
      </div>

      {expanded && (
        <div style={styles.cardBody}>
          <CodeBlock
            code={example.code}
            language={example.language}
            title={example.title}
            showLineNumbers
          />
          <div style={{ marginTop: '12px', display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            {example.packages.map((pkg) => (
              <span
                key={pkg}
                style={{ ...styles.packageTag, fontSize: '12px', padding: '4px 10px' }}
                onClick={() => onNavigate(`packages/${pkg}`)}
              >
                View @stardust/{pkg} docs →
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function Examples({ onNavigate }: ExamplesProps) {
  const [activeDifficulty, setActiveDifficulty] = useState<string>('all');

  const filtered =
    activeDifficulty === 'all'
      ? examples
      : examples.filter((e) => e.difficulty === activeDifficulty);

  const counts = {
    beginner: examples.filter((e) => e.difficulty === 'beginner').length,
    intermediate: examples.filter((e) => e.difficulty === 'intermediate').length,
    advanced: examples.filter((e) => e.difficulty === 'advanced').length,
  };

  return (
    <DocLayout
      sidebarItems={docsSidebarItems}
      currentPath="examples"
      onNavigate={onNavigate}
    >
      <div style={styles.content}>
        <h1 style={styles.h1}>Examples</h1>
        <p style={styles.lead}>
          {examples.length} real-world examples showing how to combine Stardust packages to
          build production-ready features. Click any example to expand the full source code.
        </p>

        {/* Difficulty guide */}
        <div style={styles.intro}>
          {(['beginner', 'intermediate', 'advanced'] as const).map((diff) => (
            <div key={diff} style={styles.introCard(diff)}>
              <div style={styles.introCardTitle(diff)}>{difficultyLabels[diff]}</div>
              <p style={styles.introCardDesc}>
                {diff === 'beginner' && 'Single-package examples suitable for getting started.'}
                {diff === 'intermediate' && 'Multi-package patterns for common application features.'}
                {diff === 'advanced' && 'Complex architectures for production applications.'}
              </p>
            </div>
          ))}
        </div>

        {/* Filter */}
        <div style={styles.toolbar}>
          <button
            style={styles.filterBtn(activeDifficulty === 'all')}
            onClick={() => setActiveDifficulty('all')}
          >
            All ({examples.length})
          </button>
          {(['beginner', 'intermediate', 'advanced'] as const).map((diff) => (
            <button
              key={diff}
              style={styles.filterBtn(activeDifficulty === diff, difficultyColors[diff])}
              onClick={() => setActiveDifficulty(diff)}
            >
              {difficultyLabels[diff]} ({counts[diff]})
            </button>
          ))}
        </div>

        {/* Example list */}
        {filtered.length === 0 ? (
          <div style={styles.emptyState}>No examples found for this difficulty level.</div>
        ) : (
          filtered.map((example) => (
            <ExampleCard key={example.id} example={example} onNavigate={onNavigate} />
          ))
        )}
      </div>
    </DocLayout>
  );
}
