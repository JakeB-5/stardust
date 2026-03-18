// Individual package documentation page

import React, { useState } from 'react';
import { CodeBlock } from '../components/CodeBlock';
import { DocLayout, docsSidebarItems } from '../components/DocLayout';
import { buildTOC } from '../components/TableOfContents';
import { packagesByName, layerColors, layerLabels } from '../content/packages';
import type { ApiEntry } from '../types';

interface PackageDetailProps {
  packageName: string;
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

const styles = {
  content: {
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    color: '#e2e8f0',
  } as React.CSSProperties,
  breadcrumb: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    fontSize: '12px',
    color: '#4a5568',
    marginBottom: '16px',
  } as React.CSSProperties,
  breadcrumbLink: {
    cursor: 'pointer',
    color: '#6366f1',
    textDecoration: 'none',
  } as React.CSSProperties,
  header: {
    marginBottom: '32px',
    paddingBottom: '24px',
    borderBottom: '1px solid #1e2540',
  } as React.CSSProperties,
  titleRow: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '12px',
    marginBottom: '12px',
    flexWrap: 'wrap' as const,
  } as React.CSSProperties,
  h1: {
    fontSize: '28px',
    fontWeight: 800,
    color: '#e2e8f0',
    margin: 0,
    letterSpacing: '-0.5px',
    fontFamily: 'monospace',
  } as React.CSSProperties,
  layerBadge: (layer: string): React.CSSProperties => ({
    fontSize: '11px',
    fontWeight: 600,
    padding: '3px 10px',
    borderRadius: '20px',
    background: `${layerColors[layer] ?? '#888'}18`,
    color: layerColors[layer] ?? '#888',
    border: `1px solid ${layerColors[layer] ?? '#888'}35`,
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
    alignSelf: 'center',
  }),
  description: {
    fontSize: '15px',
    color: '#8892b0',
    margin: '0 0 16px',
    lineHeight: '1.7',
  } as React.CSSProperties,
  metaRow: {
    display: 'flex',
    flexWrap: 'wrap' as const,
    gap: '12px',
    alignItems: 'center',
  } as React.CSSProperties,
  metaItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    fontSize: '12px',
    color: '#6b7280',
  } as React.CSSProperties,
  metaLabel: {
    color: '#4a5568',
    fontWeight: 500,
  } as React.CSSProperties,
  metaValue: {
    color: '#a8b2d8',
    fontFamily: 'monospace',
    fontSize: '11px',
  } as React.CSSProperties,
  tags: {
    display: 'flex',
    flexWrap: 'wrap' as const,
    gap: '6px',
  } as React.CSSProperties,
  tag: {
    fontSize: '11px',
    padding: '2px 8px',
    borderRadius: '4px',
    background: '#1a2040',
    color: '#5a6580',
    border: '1px solid #252d45',
    fontFamily: 'monospace',
  } as React.CSSProperties,
  h2: {
    fontSize: '20px',
    fontWeight: 700,
    color: '#c9d1d9',
    margin: '36px 0 16px',
    letterSpacing: '-0.3px',
    paddingTop: '16px',
    borderTop: '1px solid #1e2540',
  } as React.CSSProperties,
  h3: {
    fontSize: '15px',
    fontWeight: 600,
    color: '#a8b2d8',
    margin: '24px 0 10px',
  } as React.CSSProperties,
  p: {
    fontSize: '14px',
    color: '#8892b0',
    margin: '0 0 16px',
    lineHeight: '1.7',
  } as React.CSSProperties,
  apiEntry: (expanded: boolean): React.CSSProperties => ({
    border: '1px solid',
    borderColor: expanded ? '#3d4f7c' : '#1e2540',
    borderRadius: '10px',
    marginBottom: '10px',
    overflow: 'hidden',
    background: expanded ? '#111827' : '#0d1020',
    transition: 'all 0.2s',
  }),
  apiHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '12px 16px',
    cursor: 'pointer',
    userSelect: 'none' as const,
  } as React.CSSProperties,
  kindBadge: (kind: string): React.CSSProperties => ({
    width: '22px',
    height: '22px',
    borderRadius: '5px',
    background: `${kindColors[kind] ?? '#888'}18`,
    border: `1px solid ${kindColors[kind] ?? '#888'}30`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '11px',
    fontWeight: 700,
    color: kindColors[kind] ?? '#888',
    fontFamily: 'monospace',
    flexShrink: 0,
  }),
  apiName: {
    fontSize: '14px',
    fontWeight: 600,
    color: '#c9d1d9',
    fontFamily: 'monospace',
    flex: 1,
  } as React.CSSProperties,
  apiDesc: {
    fontSize: '12px',
    color: '#6b7280',
    flex: 2,
    whiteSpace: 'nowrap' as const,
    overflow: 'hidden' as const,
    textOverflow: 'ellipsis' as const,
  } as React.CSSProperties,
  chevron: (expanded: boolean): React.CSSProperties => ({
    fontSize: '10px',
    color: '#4a5568',
    transform: expanded ? 'rotate(90deg)' : 'rotate(0deg)',
    transition: 'transform 0.2s',
    flexShrink: 0,
  }),
  apiBody: {
    padding: '0 16px 16px',
    borderTop: '1px solid #1e2540',
  } as React.CSSProperties,
  apiSignatureWrapper: {
    margin: '12px 0',
  } as React.CSSProperties,
  apiSignature: {
    fontFamily: 'monospace',
    fontSize: '12px',
    padding: '10px 14px',
    borderRadius: '6px',
    background: '#0a0d18',
    border: '1px solid #1e2540',
    color: '#818cf8',
    overflowX: 'auto' as const,
    whiteSpace: 'pre' as const,
  } as React.CSSProperties,
  apiDescription: {
    fontSize: '13px',
    color: '#8892b0',
    lineHeight: '1.6',
    margin: '8px 0',
  } as React.CSSProperties,
  paramsTable: {
    width: '100%',
    borderCollapse: 'collapse' as const,
    marginTop: '8px',
    fontSize: '12px',
  } as React.CSSProperties,
  paramHeader: {
    textAlign: 'left' as const,
    padding: '6px 10px',
    background: '#0a0d18',
    color: '#4a5568',
    fontSize: '11px',
    fontWeight: 600,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.08em',
    borderBottom: '1px solid #1e2540',
  } as React.CSSProperties,
  paramCell: (i: number): React.CSSProperties => ({
    padding: '7px 10px',
    borderBottom: '1px solid #1a2040',
    background: i % 2 === 0 ? 'transparent' : '#0a0d18',
    verticalAlign: 'top',
  }),
  paramName: {
    fontFamily: 'monospace',
    color: '#818cf8',
    fontWeight: 500,
  } as React.CSSProperties,
  paramType: {
    fontFamily: 'monospace',
    color: '#10b981',
  } as React.CSSProperties,
  paramDesc: {
    color: '#6b7280',
  } as React.CSSProperties,
  returnsRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    marginTop: '8px',
    fontSize: '12px',
    color: '#6b7280',
  } as React.CSSProperties,
  returnsLabel: {
    fontWeight: 600,
    color: '#4a5568',
    textTransform: 'uppercase' as const,
    fontSize: '10px',
    letterSpacing: '0.08em',
  } as React.CSSProperties,
  returnsType: {
    fontFamily: 'monospace',
    color: '#10b981',
  } as React.CSSProperties,
  installBox: {
    padding: '16px 20px',
    background: '#0d1020',
    borderRadius: '10px',
    border: '1px solid #1e2540',
    marginBottom: '20px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    flexWrap: 'wrap' as const,
  } as React.CSSProperties,
  installCmd: {
    fontFamily: 'monospace',
    fontSize: '13px',
    color: '#a8b2d8',
    flex: 1,
  } as React.CSSProperties,
  copyBtn: (copied: boolean): React.CSSProperties => ({
    padding: '4px 12px',
    borderRadius: '6px',
    border: '1px solid',
    borderColor: copied ? '#10b981' : '#252d45',
    background: copied ? 'rgba(16,185,129,0.1)' : 'transparent',
    color: copied ? '#10b981' : '#8892b0',
    cursor: 'pointer',
    fontSize: '11px',
    fontWeight: 500,
    flexShrink: 0,
    transition: 'all 0.2s',
  }),
  notFound: {
    textAlign: 'center' as const,
    padding: '80px 0',
    color: '#4a5568',
  } as React.CSSProperties,
  notFoundTitle: {
    fontSize: '24px',
    color: '#6b7280',
    marginBottom: '12px',
  } as React.CSSProperties,
  backLink: {
    color: '#6366f1',
    cursor: 'pointer',
    fontSize: '14px',
  } as React.CSSProperties,
};

function ApiEntryRow({ entry }: { entry: ApiEntry }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div style={styles.apiEntry(expanded)}>
      <div style={styles.apiHeader} onClick={() => setExpanded((e) => !e)}>
        <div style={styles.kindBadge(entry.kind)}>{kindIcons[entry.kind] ?? '?'}</div>
        <span style={styles.apiName}>{entry.name}</span>
        <span style={styles.apiDesc}>{entry.description}</span>
        <span style={styles.chevron(expanded)}>▶</span>
      </div>

      {expanded && (
        <div style={styles.apiBody}>
          <div style={styles.apiSignatureWrapper}>
            <pre style={styles.apiSignature}>{entry.signature}</pre>
          </div>
          <p style={styles.apiDescription}>{entry.description}</p>

          {entry.params && entry.params.length > 0 && (
            <>
              <p style={{ fontSize: '11px', fontWeight: 700, color: '#4a5568', textTransform: 'uppercase', letterSpacing: '0.08em', margin: '12px 0 6px' }}>Parameters</p>
              <table style={styles.paramsTable}>
                <thead>
                  <tr>
                    <th style={styles.paramHeader}>Name</th>
                    <th style={styles.paramHeader}>Type</th>
                    <th style={styles.paramHeader}>Description</th>
                  </tr>
                </thead>
                <tbody>
                  {entry.params.map((param, i) => (
                    <tr key={param.name}>
                      <td style={styles.paramCell(i)}>
                        <span style={styles.paramName}>
                          {param.name}
                          {param.optional && <span style={{ color: '#4a5568' }}>?</span>}
                        </span>
                      </td>
                      <td style={styles.paramCell(i)}>
                        <span style={styles.paramType}>{param.type}</span>
                      </td>
                      <td style={styles.paramCell(i)}>
                        <span style={styles.paramDesc}>{param.description}</span>
                        {param.default && (
                          <span style={{ color: '#4a5568', marginLeft: '6px' }}>
                            (default: <code style={{ fontFamily: 'monospace', color: '#818cf8' }}>{param.default}</code>)
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {entry.returns && (
            <div style={styles.returnsRow}>
              <span style={styles.returnsLabel}>Returns</span>
              <span style={styles.returnsType}>{entry.returns}</span>
            </div>
          )}

          {entry.example && (
            <div style={{ marginTop: '12px' }}>
              <p style={{ fontSize: '11px', fontWeight: 700, color: '#4a5568', textTransform: 'uppercase', letterSpacing: '0.08em', margin: '0 0 6px' }}>Example</p>
              <CodeBlock code={entry.example} language="typescript" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function InstallBox({ cmd }: { cmd: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div style={styles.installBox}>
      <code style={styles.installCmd}>$ {cmd}</code>
      <button
        style={styles.copyBtn(copied)}
        onClick={async () => {
          await navigator.clipboard.writeText(cmd).catch(() => {});
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? '✓ Copied' : 'Copy'}
      </button>
    </div>
  );
}

export function PackageDetail({ packageName, onNavigate }: PackageDetailProps) {
  const pkg = packagesByName[packageName];

  if (!pkg) {
    return (
      <DocLayout sidebarItems={docsSidebarItems} currentPath={`packages/${packageName}`} onNavigate={onNavigate}>
        <div style={styles.notFound}>
          <div style={{ fontSize: '48px', marginBottom: '16px' }}>📦</div>
          <h2 style={styles.notFoundTitle}>Package not found: {packageName}</h2>
          <p style={{ color: '#4a5568', fontSize: '14px', marginBottom: '16px' }}>
            The package &ldquo;{packageName}&rdquo; does not exist in the Stardust ecosystem.
          </p>
          <span style={styles.backLink} onClick={() => onNavigate('packages')}>
            ← Back to packages
          </span>
        </div>
      </DocLayout>
    );
  }

  const tocEntries = buildTOC([
    { id: 'installation', text: 'Installation', level: 2 },
    { id: 'quick-example', text: 'Quick Example', level: 2 },
    { id: 'api', text: 'API Reference', level: 2 },
    ...(pkg.detailedExamples
      ? [{ id: 'examples', text: 'Examples', level: 2 }]
      : []),
  ]);

  return (
    <DocLayout
      tocEntries={tocEntries}
      sidebarItems={docsSidebarItems}
      currentPath={`packages/${packageName}`}
      onNavigate={onNavigate}
    >
      <div style={styles.content}>
        {/* Breadcrumb */}
        <div style={styles.breadcrumb}>
          <span style={styles.breadcrumbLink} onClick={() => onNavigate('packages')}>Packages</span>
          <span>/</span>
          <span style={{ color: '#8892b0' }}>{pkg.name}</span>
        </div>

        {/* Header */}
        <div style={styles.header}>
          <div style={styles.titleRow}>
            <h1 style={styles.h1}>{pkg.fullName}</h1>
            <span style={styles.layerBadge(pkg.layer)}>{layerLabels[pkg.layer] ?? pkg.layer}</span>
          </div>
          <p style={styles.description}>{pkg.description}</p>
          <div style={styles.metaRow}>
            <div style={styles.metaItem}>
              <span style={styles.metaLabel}>Version</span>
              <span style={styles.metaValue}>v{pkg.version}</span>
            </div>
            <div style={styles.metaItem}>
              <span style={styles.metaLabel}>Source</span>
              <span style={styles.metaValue}>{pkg.repoPath}</span>
            </div>
            <div style={styles.tags}>
              {pkg.tags.map((tag) => (
                <span key={tag} style={styles.tag}>{tag}</span>
              ))}
            </div>
          </div>
        </div>

        {/* Installation */}
        <h2 id="installation" style={styles.h2}>Installation</h2>
        <InstallBox cmd={pkg.installCommand} />

        {/* Quick Example */}
        <h2 id="quick-example" style={styles.h2}>Quick Example</h2>
        <p style={styles.p}>{pkg.quickExample.description}</p>
        <CodeBlock
          code={pkg.quickExample.code}
          language={pkg.quickExample.language}
          title={pkg.quickExample.title}
          showLineNumbers
        />

        {/* API Reference */}
        <h2 id="api" style={styles.h2}>API Reference</h2>
        <p style={styles.p}>
          Click on any entry below to expand the full signature, parameters, and usage example.
        </p>
        {pkg.apiSummary.map((entry) => (
          <ApiEntryRow key={entry.name} entry={entry} />
        ))}

        {/* Additional Examples */}
        {pkg.detailedExamples && pkg.detailedExamples.length > 0 && (
          <>
            <h2 id="examples" style={styles.h2}>Examples</h2>
            {pkg.detailedExamples.map((example, i) => (
              <div key={i}>
                <h3 style={styles.h3}>{example.title}</h3>
                <p style={styles.p}>{example.description}</p>
                <CodeBlock
                  code={example.code}
                  language={example.language}
                  title={example.title}
                  showLineNumbers
                />
              </div>
            ))}
          </>
        )}
      </div>
    </DocLayout>
  );
}
