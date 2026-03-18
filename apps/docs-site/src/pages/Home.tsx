// Landing page with hero section, feature highlights, quick start snippet, package overview grid

import React, { useState } from 'react';
import { CodeBlock } from '../components/CodeBlock';
import { FeatureGrid, homeFeatures } from '../components/FeatureGrid';
import { PackageCard } from '../components/PackageCard';
import { packages, layerLabels, layerColors, packagesByLayer } from '../content/packages';

interface HomeProps {
  onNavigate: (page: string) => void;
}

const installCode = `# Install Stardust packages with pnpm
pnpm add @stardust/core @stardust/http @stardust/auth @stardust/db

# Or install the full suite
pnpm add @stardust/{core,ui,http,auth,db,cache,events,queue,logging,metrics}`;

const quickStartCode = `import { createDatabase, Repository } from '@stardust/db';
import { createJwt, AuthMiddleware } from '@stardust/auth';
import { createLogger } from '@stardust/logging';
import { ok, err } from '@stardust/core';

const db = createDatabase({ driver: 'postgresql', url: process.env.DATABASE_URL! });
const logger = createLogger({ level: 'info', format: 'json' });
const auth = new AuthMiddleware({ secret: process.env.JWT_SECRET! });

// All packages work together seamlessly
app.get('/api/profile', auth.required(), async (req, res) => {
  const users = new Repository(db, 'users');
  const user = await users.findById(req.user.id);

  if (!user) {
    logger.warn('Profile not found', { userId: req.user.id });
    return res.status(404).json({ error: 'Not found' });
  }

  logger.info('Profile fetched', { userId: user.id });
  res.json(user);
});`;

const styles = {
  page: {
    background: '#0a0d18',
    minHeight: '100vh',
    paddingTop: '60px',
    color: '#e2e8f0',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  } as React.CSSProperties,
  hero: {
    padding: '80px 24px 60px',
    maxWidth: '960px',
    margin: '0 auto',
    textAlign: 'center' as const,
  },
  eyebrow: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: '4px 12px',
    borderRadius: '20px',
    background: 'rgba(99,102,241,0.1)',
    border: '1px solid rgba(99,102,241,0.25)',
    color: '#818cf8',
    fontSize: '12px',
    fontWeight: 600,
    letterSpacing: '0.05em',
    marginBottom: '24px',
  } as React.CSSProperties,
  heroTitle: {
    fontSize: 'clamp(36px, 5vw, 64px)',
    fontWeight: 800,
    lineHeight: 1.1,
    letterSpacing: '-0.03em',
    margin: '0 0 20px',
    background: 'linear-gradient(135deg, #e2e8f0 0%, #818cf8 50%, #6366f1 100%)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    backgroundClip: 'text',
  } as React.CSSProperties,
  heroSubtitle: {
    fontSize: '18px',
    color: '#6b7280',
    lineHeight: 1.6,
    maxWidth: '600px',
    margin: '0 auto 40px',
  } as React.CSSProperties,
  ctaRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '12px',
    flexWrap: 'wrap' as const,
  },
  ctaPrimary: (h: boolean): React.CSSProperties => ({
    padding: '12px 28px',
    borderRadius: '10px',
    background: h ? '#5558e3' : '#6366f1',
    border: 'none',
    color: '#fff',
    fontSize: '15px',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'all 0.2s',
    letterSpacing: '-0.2px',
  }),
  ctaSecondary: (h: boolean): React.CSSProperties => ({
    padding: '12px 28px',
    borderRadius: '10px',
    background: 'transparent',
    border: '1px solid',
    borderColor: h ? '#3d4f7c' : '#252d45',
    color: h ? '#c9d1d9' : '#8892b0',
    fontSize: '15px',
    fontWeight: 500,
    cursor: 'pointer',
    transition: 'all 0.2s',
  }),
  statsRow: {
    display: 'flex',
    justifyContent: 'center',
    gap: '48px',
    padding: '40px 0',
    borderTop: '1px solid #1e2540',
    borderBottom: '1px solid #1e2540',
    margin: '40px 0',
    flexWrap: 'wrap' as const,
  } as React.CSSProperties,
  stat: {
    textAlign: 'center' as const,
  },
  statValue: {
    fontSize: '32px',
    fontWeight: 800,
    color: '#818cf8',
    letterSpacing: '-1px',
    lineHeight: 1,
  } as React.CSSProperties,
  statLabel: {
    fontSize: '12px',
    color: '#4a5568',
    marginTop: '6px',
    letterSpacing: '0.05em',
    textTransform: 'uppercase' as const,
  } as React.CSSProperties,
  section: {
    padding: '60px 24px',
    maxWidth: '1100px',
    margin: '0 auto',
  } as React.CSSProperties,
  sectionHeader: {
    marginBottom: '32px',
  } as React.CSSProperties,
  sectionTitle: {
    fontSize: '26px',
    fontWeight: 700,
    color: '#c9d1d9',
    letterSpacing: '-0.5px',
    margin: '0 0 8px',
  } as React.CSSProperties,
  sectionSubtitle: {
    fontSize: '14px',
    color: '#6b7280',
    margin: 0,
  } as React.CSSProperties,
  divider: {
    height: '1px',
    background: 'linear-gradient(90deg, transparent, #1e2540 20%, #1e2540 80%, transparent)',
    margin: '0 24px',
  } as React.CSSProperties,
  layerSection: {
    marginBottom: '40px',
  } as React.CSSProperties,
  layerHeader: (layer: string): React.CSSProperties => ({
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    marginBottom: '16px',
  }),
  layerDot: (layer: string): React.CSSProperties => ({
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    background: layerColors[layer] ?? '#888',
    flexShrink: 0,
  }),
  layerLabel: (layer: string): React.CSSProperties => ({
    fontSize: '11px',
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.1em',
    color: layerColors[layer] ?? '#888',
  }),
  packageGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
    gap: '12px',
  } as React.CSSProperties,
  codeSection: {
    background: '#0d1020',
    borderTop: '1px solid #1e2540',
    borderBottom: '1px solid #1e2540',
  } as React.CSSProperties,
  codeSectionInner: {
    padding: '60px 24px',
    maxWidth: '1100px',
    margin: '0 auto',
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '48px',
    alignItems: 'start',
  } as React.CSSProperties,
  codeLeft: {} as React.CSSProperties,
  codeRight: {} as React.CSSProperties,
  installNote: {
    fontSize: '12px',
    color: '#4a5568',
    marginTop: '12px',
    lineHeight: '1.5',
  } as React.CSSProperties,
  footer: {
    padding: '40px 24px',
    borderTop: '1px solid #1e2540',
    textAlign: 'center' as const,
    color: '#3d4f6a',
    fontSize: '13px',
  } as React.CSSProperties,
};

export function Home({ onNavigate }: HomeProps) {
  const [primaryHover, setPrimaryHover] = useState(false);
  const [secondaryHover, setSecondaryHover] = useState(false);

  const layers = ['core', 'infrastructure', 'application', 'developer'] as const;

  return (
    <div style={styles.page}>
      {/* Hero */}
      <div style={styles.hero}>
        <div style={styles.eyebrow}>
          <span>✦</span>
          <span>Stardust Framework — v0.1.0 Beta</span>
        </div>
        <h1 style={styles.heroTitle}>
          The TypeScript<br />Backend Framework
        </h1>
        <p style={styles.heroSubtitle}>
          21 focused packages for building production-ready Node.js applications.
          Type-safe, composable, and built for modern TypeScript monorepos.
        </p>
        <div style={styles.ctaRow}>
          <button
            style={styles.ctaPrimary(primaryHover)}
            onMouseEnter={() => setPrimaryHover(true)}
            onMouseLeave={() => setPrimaryHover(false)}
            onClick={() => onNavigate('getting-started')}
          >
            Get Started →
          </button>
          <button
            style={styles.ctaSecondary(secondaryHover)}
            onMouseEnter={() => setSecondaryHover(true)}
            onMouseLeave={() => setSecondaryHover(false)}
            onClick={() => onNavigate('packages')}
          >
            Browse Packages
          </button>
        </div>

        {/* Stats */}
        <div style={styles.statsRow}>
          {[
            { value: '21', label: 'Packages' },
            { value: '100%', label: 'TypeScript' },
            { value: '0', label: 'Runtime Deps*' },
            { value: 'MIT', label: 'License' },
          ].map(({ value, label }) => (
            <div key={label} style={styles.stat}>
              <div style={styles.statValue}>{value}</div>
              <div style={styles.statLabel}>{label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Features */}
      <section style={styles.section}>
        <div style={styles.sectionHeader}>
          <h2 style={styles.sectionTitle}>Why Stardust?</h2>
          <p style={styles.sectionSubtitle}>Designed for the way modern TypeScript applications are built.</p>
        </div>
        <FeatureGrid features={homeFeatures} columns={3} />
      </section>

      <div style={styles.divider} />

      {/* Quick Start Code */}
      <div style={styles.codeSection}>
        <div style={styles.codeSectionInner}>
          <div style={styles.codeLeft}>
            <h2 style={{ ...styles.sectionTitle, marginBottom: '8px' }}>Quick Start</h2>
            <p style={{ ...styles.sectionSubtitle, marginBottom: '20px' }}>
              Install the packages you need and start building. No generators, no boilerplate.
            </p>
            <CodeBlock code={installCode} language="bash" title="Installation" />
            <p style={styles.installNote}>
              * Core packages have zero runtime dependencies.<br />
              Infrastructure packages require their respective backing services (Redis, PostgreSQL, etc.)
            </p>
          </div>
          <div style={styles.codeRight}>
            <h2 style={{ ...styles.sectionTitle, marginBottom: '8px' }}>Your First App</h2>
            <p style={{ ...styles.sectionSubtitle, marginBottom: '20px' }}>
              Packages are designed to compose naturally. No complex wiring required.
            </p>
            <CodeBlock code={quickStartCode} language="typescript" title="app.ts" showLineNumbers />
          </div>
        </div>
      </div>

      <div style={styles.divider} />

      {/* Package Overview by Layer */}
      <section style={styles.section}>
        <div style={styles.sectionHeader}>
          <h2 style={styles.sectionTitle}>All Packages</h2>
          <p style={styles.sectionSubtitle}>
            {packages.length} packages organized into 4 layers. Click any package for full documentation.
          </p>
        </div>

        {layers.map((layer) => {
          const layerPkgs = packagesByLayer[layer] ?? [];
          if (layerPkgs.length === 0) return null;
          return (
            <div key={layer} style={styles.layerSection}>
              <div style={styles.layerHeader(layer)}>
                <div style={styles.layerDot(layer)} />
                <span style={styles.layerLabel(layer)}>{layerLabels[layer]}</span>
                <span style={{ fontSize: '11px', color: '#3d4f6a', marginLeft: '4px' }}>
                  ({layerPkgs.length} packages)
                </span>
              </div>
              <div style={styles.packageGrid}>
                {layerPkgs.map((pkg) => (
                  <PackageCard
                    key={pkg.name}
                    pkg={pkg}
                    compact
                    onClick={() => onNavigate(`packages/${pkg.name}`)}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </section>

      {/* Footer */}
      <footer style={styles.footer}>
        <p>
          Stardust Framework — MIT License — Built with TypeScript
          <br />
          <span style={{ color: '#252d45', fontSize: '11px' }}>
            Documentation site built with @stardust/ui
          </span>
        </p>
      </footer>
    </div>
  );
}
