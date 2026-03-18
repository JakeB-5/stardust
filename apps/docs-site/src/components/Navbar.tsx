// Top navigation bar with links and GitHub link

import React, { useState } from 'react';
import { SearchBox } from './SearchBox';

interface NavbarProps {
  currentPage: string;
  onNavigate: (page: string) => void;
}

const navLinks = [
  { label: 'Docs', page: 'getting-started' },
  { label: 'Packages', page: 'packages' },
  { label: 'API', page: 'api-reference' },
  { label: 'Examples', page: 'examples' },
];

const styles = {
  nav: {
    position: 'fixed' as const,
    top: 0,
    left: 0,
    right: 0,
    height: '60px',
    background: 'rgba(10, 13, 24, 0.92)',
    backdropFilter: 'blur(12px)',
    borderBottom: '1px solid #1e2540',
    display: 'flex',
    alignItems: 'center',
    padding: '0 24px',
    zIndex: 900,
    gap: '24px',
  } as React.CSSProperties,
  logo: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    cursor: 'pointer',
    textDecoration: 'none',
    flexShrink: 0,
  } as React.CSSProperties,
  logoIcon: {
    width: '28px',
    height: '28px',
    borderRadius: '7px',
    background: 'linear-gradient(135deg, #6366f1 0%, #818cf8 100%)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '15px',
    color: '#fff',
    fontWeight: 800,
    letterSpacing: '-0.5px',
    flexShrink: 0,
  } as React.CSSProperties,
  logoText: {
    fontSize: '15px',
    fontWeight: 700,
    color: '#e2e8f0',
    letterSpacing: '-0.3px',
  } as React.CSSProperties,
  logoBeta: {
    fontSize: '10px',
    padding: '1px 6px',
    borderRadius: '4px',
    background: 'rgba(99,102,241,0.15)',
    border: '1px solid rgba(99,102,241,0.3)',
    color: '#818cf8',
    fontWeight: 600,
    letterSpacing: '0.05em',
  } as React.CSSProperties,
  divider: {
    width: '1px',
    height: '20px',
    background: '#1e2540',
    flexShrink: 0,
  } as React.CSSProperties,
  links: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
  } as React.CSSProperties,
  link: (active: boolean): React.CSSProperties => ({
    padding: '5px 10px',
    borderRadius: '6px',
    fontSize: '13.5px',
    fontWeight: active ? 600 : 400,
    color: active ? '#818cf8' : '#8892b0',
    cursor: 'pointer',
    transition: 'all 0.15s',
    background: active ? 'rgba(99,102,241,0.1)' : 'transparent',
    border: 'none',
    letterSpacing: '-0.1px',
  }),
  spacer: { flex: 1 } as React.CSSProperties,
  rightSection: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
  } as React.CSSProperties,
  githubBtn: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    padding: '6px 12px',
    borderRadius: '8px',
    background: '#161b2e',
    border: '1px solid #252d45',
    color: '#8892b0',
    cursor: 'pointer',
    fontSize: '13px',
    fontWeight: 500,
    textDecoration: 'none',
    transition: 'all 0.15s',
    flexShrink: 0,
  } as React.CSSProperties,
  versionBadge: {
    fontSize: '11px',
    padding: '2px 7px',
    borderRadius: '20px',
    background: '#1a2040',
    border: '1px solid #252d45',
    color: '#4a5568',
    fontFamily: 'monospace',
    flexShrink: 0,
  } as React.CSSProperties,
  menuBtn: {
    display: 'none',
    background: 'none',
    border: 'none',
    color: '#8892b0',
    fontSize: '18px',
    cursor: 'pointer',
    padding: '4px',
  } as React.CSSProperties,
};

export function Navbar({ currentPage, onNavigate }: NavbarProps) {
  const [githubHover, setGithubHover] = useState(false);

  const handleSearchNavigate = (href: string) => {
    const page = href.replace('#', '').split('/')[0];
    if (page) onNavigate(page);
  };

  return (
    <nav style={styles.nav}>
      <div style={styles.logo} onClick={() => onNavigate('home')}>
        <div style={styles.logoIcon}>✦</div>
        <span style={styles.logoText}>Stardust</span>
        <span style={styles.logoBeta}>beta</span>
      </div>

      <div style={styles.divider} />

      <div style={styles.links}>
        {navLinks.map(({ label, page }) => (
          <button
            key={page}
            style={styles.link(currentPage === page)}
            onClick={() => onNavigate(page)}
          >
            {label}
          </button>
        ))}
      </div>

      <div style={styles.spacer} />

      <div style={styles.rightSection}>
        <SearchBox onNavigate={handleSearchNavigate} />

        <span style={styles.versionBadge}>v0.1.0</span>

        <a
          href="https://github.com/example/stardust"
          target="_blank"
          rel="noopener noreferrer"
          style={{
            ...styles.githubBtn,
            background: githubHover ? '#1e2540' : '#161b2e',
            borderColor: githubHover ? '#3d4f7c' : '#252d45',
            color: githubHover ? '#c9d1d9' : '#8892b0',
          }}
          onMouseEnter={() => setGithubHover(true)}
          onMouseLeave={() => setGithubHover(false)}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z" />
          </svg>
          GitHub
        </a>
      </div>
    </nav>
  );
}
