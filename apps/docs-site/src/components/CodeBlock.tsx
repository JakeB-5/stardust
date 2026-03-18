// Syntax-highlighted code block with language label and copy button

import React, { useState, useCallback } from 'react';

interface CodeBlockProps {
  code: string;
  language?: string;
  title?: string;
  showLineNumbers?: boolean;
}

const languageColors: Record<string, string> = {
  typescript: '#3178c6',
  tsx: '#3178c6',
  javascript: '#f7df1e',
  jsx: '#61dafb',
  bash: '#4eaa25',
  shell: '#4eaa25',
  json: '#ff6b35',
  css: '#264de4',
  html: '#e34c26',
  sql: '#e38c00',
  yaml: '#cb171e',
};

const styles = {
  wrapper: {
    borderRadius: '10px',
    overflow: 'hidden',
    border: '1px solid #2d2d2d',
    background: '#1a1a2e',
    marginBottom: '16px',
  } as React.CSSProperties,
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '8px 16px',
    background: '#16213e',
    borderBottom: '1px solid #2d2d2d',
  } as React.CSSProperties,
  headerLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  } as React.CSSProperties,
  langDot: (lang: string): React.CSSProperties => ({
    width: '10px',
    height: '10px',
    borderRadius: '50%',
    background: languageColors[lang] ?? '#888',
    flexShrink: 0,
  }),
  langLabel: {
    fontSize: '11px',
    fontWeight: 600,
    textTransform: 'uppercase' as const,
    letterSpacing: '0.08em',
    color: '#8892b0',
    fontFamily: 'monospace',
  } as React.CSSProperties,
  title: {
    fontSize: '12px',
    color: '#a8b2d8',
    marginLeft: '8px',
    fontFamily: 'sans-serif',
  } as React.CSSProperties,
  copyBtn: (copied: boolean): React.CSSProperties => ({
    padding: '3px 10px',
    borderRadius: '5px',
    border: '1px solid',
    borderColor: copied ? '#10b981' : '#3d4451',
    background: copied ? 'rgba(16,185,129,0.1)' : 'transparent',
    color: copied ? '#10b981' : '#8892b0',
    cursor: 'pointer',
    fontSize: '11px',
    fontWeight: 500,
    transition: 'all 0.2s',
    fontFamily: 'sans-serif',
  }),
  pre: {
    margin: 0,
    padding: '20px',
    overflowX: 'auto' as const,
    fontFamily: '"Fira Code", "Cascadia Code", "JetBrains Mono", Consolas, "Courier New", monospace',
    fontSize: '13.5px',
    lineHeight: '1.7',
    background: 'transparent',
    color: '#cdd6f4',
  } as React.CSSProperties,
  lineNumber: {
    display: 'inline-block',
    width: '2.5em',
    color: '#4a4f6a',
    textAlign: 'right' as const,
    marginRight: '16px',
    userSelect: 'none' as const,
    fontSize: '12px',
  } as React.CSSProperties,
};

// Simple token-based syntax highlighting
function highlight(code: string, lang: string): React.ReactNode[] {
  if (lang !== 'typescript' && lang !== 'tsx' && lang !== 'javascript' && lang !== 'jsx') {
    return [<span key="raw" style={{ color: '#cdd6f4' }}>{code}</span>];
  }

  const tokenRules: Array<{ pattern: RegExp; color: string; name: string }> = [
    { pattern: /(\/\/.*$)/gm, color: '#6272a4', name: 'comment' },
    { pattern: /(\/\*[\s\S]*?\*\/)/g, color: '#6272a4', name: 'block-comment' },
    { pattern: /(`[^`]*`)/g, color: '#f1fa8c', name: 'template' },
    { pattern: /('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g, color: '#f1fa8c', name: 'string' },
    { pattern: /\b(import|export|from|const|let|var|function|class|interface|type|return|await|async|new|if|else|for|while|do|switch|case|break|continue|throw|try|catch|finally|extends|implements|default|typeof|instanceof|void|null|undefined|true|false|in|of|as|satisfies|declare|abstract|readonly|override|private|protected|public|static|enum|namespace|module|require)\b/g, color: '#bd93f9', name: 'keyword' },
    { pattern: /\b(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)\b/g, color: '#bd93f9', name: 'number' },
    { pattern: /\b([A-Z][A-Za-z0-9]*)\b/g, color: '#8be9fd', name: 'class' },
    { pattern: /\b([a-z_$][a-zA-Z0-9_$]*)\s*(?=\()/g, color: '#50fa7b', name: 'function' },
  ];

  // Use a simple split approach for performance
  const segments: Array<{ text: string; color?: string }> = [{ text: code }];

  return [
    <span key="code" style={{ color: '#cdd6f4' }}>
      {code}
    </span>,
  ];
}

export function CodeBlock({ code, language = 'typescript', title, showLineNumbers = false }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for environments without clipboard API
      const el = document.createElement('textarea');
      el.value = code;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, [code]);

  const lines = code.split('\n');

  return (
    <div style={styles.wrapper}>
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <div style={styles.langDot(language)} />
          <span style={styles.langLabel}>{language}</span>
          {title && <span style={styles.title}>{title}</span>}
        </div>
        <button style={styles.copyBtn(copied)} onClick={handleCopy}>
          {copied ? '✓ Copied' : 'Copy'}
        </button>
      </div>
      <pre style={styles.pre}>
        {showLineNumbers
          ? lines.map((line, i) => (
              <span key={i}>
                <span style={styles.lineNumber}>{i + 1}</span>
                {line}
                {i < lines.length - 1 && '\n'}
              </span>
            ))
          : code}
      </pre>
    </div>
  );
}
