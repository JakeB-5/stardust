// Global search bar with keyboard shortcut hint and clear button

import React, { useRef, useEffect } from 'react';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  shortcut?: string;
  autoFocus?: boolean;
  width?: string | number;
}

export function SearchBar({ value, onChange, placeholder = 'Search...', shortcut = '⌘K', autoFocus, width = '100%' }: SearchBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  // Global keyboard shortcut (Cmd+K / Ctrl+K)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
      if (e.key === 'Escape' && document.activeElement === inputRef.current) {
        onChange('');
        inputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onChange]);

  const wrapStyle: React.CSSProperties = {
    position: 'relative',
    width,
    display: 'flex',
    alignItems: 'center',
  };

  const iconStyle: React.CSSProperties = {
    position: 'absolute',
    left: 12,
    color: '#9ca3af',
    fontSize: 16,
    pointerEvents: 'none',
    userSelect: 'none',
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '8px 80px 8px 38px',
    border: '1.5px solid #e5e7eb',
    borderRadius: 8,
    fontSize: 14,
    color: '#111827',
    background: '#f9fafb',
    outline: 'none',
    transition: 'border-color 0.15s, background 0.15s, box-shadow 0.15s',
    boxSizing: 'border-box',
  };

  const shortcutStyle: React.CSSProperties = {
    position: 'absolute',
    right: value ? 34 : 10,
    display: 'flex',
    alignItems: 'center',
    gap: 2,
    pointerEvents: 'none',
  };

  const kbdStyle: React.CSSProperties = {
    padding: '2px 6px',
    background: '#f3f4f6',
    border: '1px solid #d1d5db',
    borderRadius: 4,
    fontSize: 11,
    color: '#6b7280',
    fontFamily: 'inherit',
  };

  const clearStyle: React.CSSProperties = {
    position: 'absolute',
    right: 10,
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    color: '#9ca3af',
    fontSize: 16,
    padding: '0 2px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 4,
    transition: 'color 0.15s',
  };

  const [focused, setFocused] = React.useState(false);

  return (
    <div style={wrapStyle}>
      <span style={iconStyle}>🔍</span>
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          ...inputStyle,
          borderColor: focused ? '#6366f1' : '#e5e7eb',
          background: focused ? '#ffffff' : '#f9fafb',
          boxShadow: focused ? '0 0 0 3px rgba(99,102,241,0.1)' : 'none',
        }}
      />
      {!value && shortcut && (
        <span style={shortcutStyle}>
          <kbd style={kbdStyle}>{shortcut}</kbd>
        </span>
      )}
      {value && (
        <button
          onClick={() => { onChange(''); inputRef.current?.focus(); }}
          style={clearStyle}
          title="Clear search"
        >
          ✕
        </button>
      )}
    </div>
  );
}
