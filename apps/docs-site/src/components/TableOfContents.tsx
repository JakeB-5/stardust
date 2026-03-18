// Table of contents sidebar auto-generated from headings

import React, { useState, useEffect } from 'react';
import type { TOCEntry } from '../types';

interface TableOfContentsProps {
  entries: TOCEntry[];
}

const styles = {
  container: {
    position: 'sticky' as const,
    top: '80px',
    width: '220px',
    flexShrink: 0,
    padding: '0 0 40px 0',
    maxHeight: 'calc(100vh - 100px)',
    overflowY: 'auto' as const,
  },
  heading: {
    fontSize: '11px',
    fontWeight: 700,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.1em',
    color: '#4a5568',
    marginBottom: '12px',
    paddingLeft: '12px',
  } as React.CSSProperties,
  list: {
    listStyle: 'none',
    padding: 0,
    margin: 0,
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '2px',
  },
  item: (level: number, active: boolean): React.CSSProperties => ({
    paddingLeft: `${12 + (level - 2) * 14}px`,
    paddingRight: '8px',
    paddingTop: '4px',
    paddingBottom: '4px',
    borderRadius: '6px',
    borderLeft: active ? '2px solid #6366f1' : '2px solid transparent',
    background: active ? 'rgba(99,102,241,0.08)' : 'transparent',
    cursor: 'pointer',
    transition: 'all 0.15s',
  }),
  link: (active: boolean): React.CSSProperties => ({
    fontSize: '12.5px',
    color: active ? '#818cf8' : '#6b7280',
    textDecoration: 'none',
    lineHeight: '1.4',
    display: 'block',
    transition: 'color 0.15s',
    fontWeight: active ? 500 : 400,
  }),
  divider: {
    height: '1px',
    background: '#1e2235',
    margin: '8px 0',
  } as React.CSSProperties,
};

export function TableOfContents({ entries }: TableOfContentsProps) {
  const [activeId, setActiveId] = useState<string>('');

  useEffect(() => {
    if (entries.length === 0) return;

    const observer = new IntersectionObserver(
      (intersections) => {
        for (const entry of intersections) {
          if (entry.isIntersecting) {
            setActiveId(entry.target.id);
          }
        }
      },
      { rootMargin: '-80px 0px -70% 0px', threshold: 0 }
    );

    entries.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [entries]);

  if (entries.length === 0) return null;

  const handleClick = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActiveId(id);
    }
  };

  return (
    <nav style={styles.container}>
      <div style={styles.heading}>On this page</div>
      <ul style={styles.list}>
        {entries.map((entry, i) => {
          const isActive = activeId === entry.id;
          const prevEntry = entries[i - 1];
          const showDivider = i > 0 && entry.level === 2 && prevEntry && prevEntry.level > 2;

          return (
            <React.Fragment key={entry.id}>
              {showDivider && <div style={styles.divider} />}
              <li style={styles.item(entry.level, isActive)}>
                <a
                  href={`#${entry.id}`}
                  style={styles.link(isActive)}
                  onClick={(e) => { e.preventDefault(); handleClick(entry.id); }}
                >
                  {entry.text}
                </a>
              </li>
            </React.Fragment>
          );
        })}
      </ul>
    </nav>
  );
}

// Helper to extract TOC entries from markdown-like content (used by pages)
export function buildTOC(headings: Array<{ id: string; text: string; level: number }>): TOCEntry[] {
  return headings.map((h) => ({ id: h.id, text: h.text, level: h.level }));
}
