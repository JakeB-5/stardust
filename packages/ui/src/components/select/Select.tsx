// Select component for @stardust/ui
import React, { useState, useRef, useEffect, useCallback, KeyboardEvent } from 'react';
import { cn } from '../../utils/cn.js';
import { useClickOutside } from '../../hooks/use-click-outside.js';

export type SelectSize = 'sm' | 'md' | 'lg';

export interface SelectOption<V = string> {
  value: V;
  label: string;
  disabled?: boolean;
  /** Custom render content */
  render?: (option: SelectOption<V>) => React.ReactNode;
}

export interface SelectGroup<V = string> {
  label: string;
  options: SelectOption<V>[];
}

export interface SelectProps<V = string> {
  /** Available options */
  options?: SelectOption<V>[];
  /** Option groups */
  groups?: SelectGroup<V>[];
  /** Controlled value (single) */
  value?: V | null;
  /** Controlled value (multi) */
  values?: V[];
  /** Default value (uncontrolled) */
  defaultValue?: V | null;
  /** Multi-select mode */
  multiple?: boolean;
  /** Enable search/filter */
  searchable?: boolean;
  /** Allow clearing selection */
  clearable?: boolean;
  /** Placeholder text */
  placeholder?: string;
  /** Disabled state */
  disabled?: boolean;
  /** Error state */
  error?: boolean;
  /** Size */
  size?: SelectSize;
  /** Called on single-select change */
  onChange?: (value: V | null) => void;
  /** Called on multi-select change */
  onChangeMultiple?: (values: V[]) => void;
  className?: string;
  id?: string;
  'aria-label'?: string;
}

const sizeMap: Record<SelectSize, { height: string; fontSize: string; padding: string }> = {
  sm: { height: '32px', fontSize: '0.875rem', padding: '0 10px' },
  md: { height: '40px', fontSize: '1rem', padding: '0 12px' },
  lg: { height: '48px', fontSize: '1.125rem', padding: '0 16px' },
};

function flattenOptions<V>(
  options: SelectOption<V>[] = [],
  groups: SelectGroup<V>[] = []
): SelectOption<V>[] {
  return [...options, ...groups.flatMap((g) => g.options)];
}

export function Select<V = string>({
  options = [],
  groups = [],
  value,
  values,
  defaultValue,
  multiple = false,
  searchable = false,
  clearable = false,
  placeholder = 'Select...',
  disabled = false,
  error = false,
  size = 'md',
  onChange,
  onChangeMultiple,
  className,
  id,
  'aria-label': ariaLabel,
}: SelectProps<V>) {
  const allOptions = flattenOptions(options, groups);

  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [focused, setFocused] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);

  // Single uncontrolled
  const [internalValue, setInternalValue] = useState<V | null>(defaultValue ?? null);
  const isControlledSingle = value !== undefined;
  const currentSingle: V | null = isControlledSingle ? (value ?? null) : internalValue;

  // Multi controlled
  const currentMulti: V[] = values ?? [];

  const wrapperRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useClickOutside(wrapperRef, () => {
    setOpen(false);
    setSearch('');
  });

  useEffect(() => {
    if (open && searchable) {
      setTimeout(() => searchRef.current?.focus(), 0);
    }
    if (open) setHighlightIndex(0);
  }, [open, searchable]);

  const filtered = allOptions.filter((o) =>
    search ? o.label.toLowerCase().includes(search.toLowerCase()) : true
  );

  function selectOption(opt: SelectOption<V>) {
    if (opt.disabled) return;
    if (multiple) {
      const already = currentMulti.includes(opt.value);
      const next = already
        ? currentMulti.filter((v) => v !== opt.value)
        : [...currentMulti, opt.value];
      onChangeMultiple?.(next);
    } else {
      if (!isControlledSingle) setInternalValue(opt.value);
      onChange?.(opt.value);
      setOpen(false);
      setSearch('');
    }
  }

  function clearSelection(e: React.MouseEvent) {
    e.stopPropagation();
    if (multiple) {
      onChangeMultiple?.([]);
    } else {
      if (!isControlledSingle) setInternalValue(null);
      onChange?.(null);
    }
  }

  function getLabel(v: V): string {
    return allOptions.find((o) => o.value === v)?.label ?? String(v);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    switch (e.key) {
      case 'Enter':
      case ' ':
        if (!open) { setOpen(true); e.preventDefault(); }
        else if (filtered[highlightIndex]) { selectOption(filtered[highlightIndex]!); e.preventDefault(); }
        break;
      case 'Escape':
        setOpen(false);
        setSearch('');
        break;
      case 'ArrowDown':
        e.preventDefault();
        if (!open) setOpen(true);
        setHighlightIndex((i) => Math.min(i + 1, filtered.length - 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setHighlightIndex((i) => Math.max(i - 1, 0));
        break;
    }
  }

  const sz = sizeMap[size];

  const triggerStyle: React.CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    height: sz.height,
    padding: sz.padding,
    fontSize: sz.fontSize,
    fontFamily: 'inherit',
    border: `1px solid ${error ? '#ef4444' : focused || open ? '#3b82f6' : '#d1d5db'}`,
    borderRadius: '6px',
    backgroundColor: disabled ? '#f9fafb' : '#ffffff',
    color: '#111827',
    cursor: disabled ? 'not-allowed' : 'pointer',
    outline: 'none',
    boxShadow: (focused || open) ? `0 0 0 3px ${error ? 'rgba(239,68,68,0.2)' : 'rgba(59,130,246,0.2)'}` : 'none',
    transition: 'border-color 150ms ease, box-shadow 150ms ease',
    userSelect: 'none',
    opacity: disabled ? 0.5 : 1,
    boxSizing: 'border-box',
    gap: '8px',
  };

  const dropdownStyle: React.CSSProperties = {
    position: 'absolute',
    top: 'calc(100% + 4px)',
    left: 0,
    right: 0,
    zIndex: 1000,
    backgroundColor: '#ffffff',
    border: '1px solid #e5e7eb',
    borderRadius: '6px',
    boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)',
    maxHeight: '240px',
    overflowY: 'auto',
    padding: '4px 0',
  };

  const optionStyle = (opt: SelectOption<V>, idx: number): React.CSSProperties => {
    const isSelected = multiple
      ? currentMulti.includes(opt.value)
      : currentSingle === opt.value;
    return {
      padding: '8px 12px',
      fontSize: sz.fontSize,
      cursor: opt.disabled ? 'not-allowed' : 'pointer',
      backgroundColor: idx === highlightIndex ? '#eff6ff' : isSelected ? '#dbeafe' : 'transparent',
      color: opt.disabled ? '#9ca3af' : '#111827',
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
    };
  };

  const renderValue = () => {
    if (multiple) {
      if (currentMulti.length === 0) return <span style={{ color: '#9ca3af' }}>{placeholder}</span>;
      return (
        <span style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', flex: 1, overflow: 'hidden' }}>
          {currentMulti.map((v) => (
            <span
              key={String(v)}
              style={{
                backgroundColor: '#dbeafe',
                color: '#1d4ed8',
                borderRadius: '4px',
                padding: '0 6px',
                fontSize: '0.75rem',
                lineHeight: '20px',
                whiteSpace: 'nowrap',
              }}
            >
              {getLabel(v)}
            </span>
          ))}
        </span>
      );
    }
    if (currentSingle === null) return <span style={{ color: '#9ca3af' }}>{placeholder}</span>;
    return <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{getLabel(currentSingle)}</span>;
  };

  const hasValue = multiple ? currentMulti.length > 0 : currentSingle !== null;

  return (
    <div
      ref={wrapperRef}
      className={cn('sd-select', className)}
      style={{ position: 'relative', width: '100%' }}
      onKeyDown={handleKeyDown}
    >
      <div
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-disabled={disabled}
        aria-label={ariaLabel}
        aria-invalid={error}
        tabIndex={disabled ? -1 : 0}
        id={id}
        style={triggerStyle}
        onClick={() => !disabled && setOpen((v) => !v)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      >
        {renderValue()}
        <span style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
          {clearable && hasValue && (
            <span
              role="button"
              aria-label="Clear selection"
              onClick={clearSelection}
              style={{ cursor: 'pointer', color: '#9ca3af', lineHeight: 1, fontSize: '14px' }}
            >
              ✕
            </span>
          )}
          <span style={{ color: '#6b7280', fontSize: '12px', transition: 'transform 150ms', transform: open ? 'rotate(180deg)' : 'none' }}>
            ▼
          </span>
        </span>
      </div>

      {open && (
        <div style={dropdownStyle} role="listbox" aria-multiselectable={multiple}>
          {searchable && (
            <div style={{ padding: '4px 8px', borderBottom: '1px solid #e5e7eb' }}>
              <input
                ref={searchRef}
                type="text"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setHighlightIndex(0); }}
                placeholder="Search..."
                style={{
                  width: '100%',
                  border: '1px solid #d1d5db',
                  borderRadius: '4px',
                  padding: '4px 8px',
                  fontSize: sz.fontSize,
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </div>
          )}

          {groups.length > 0 ? (
            groups.map((group) => {
              const groupFiltered = group.options.filter((o) =>
                search ? o.label.toLowerCase().includes(search.toLowerCase()) : true
              );
              if (groupFiltered.length === 0) return null;
              return (
                <div key={group.label}>
                  <div style={{ padding: '4px 12px', fontSize: '0.75rem', fontWeight: 600, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    {group.label}
                  </div>
                  {groupFiltered.map((opt) => {
                    const idx = filtered.indexOf(opt);
                    return (
                      <div
                        key={String(opt.value)}
                        role="option"
                        aria-selected={multiple ? currentMulti.includes(opt.value) : currentSingle === opt.value}
                        aria-disabled={opt.disabled}
                        style={optionStyle(opt, idx)}
                        onClick={() => selectOption(opt)}
                        onMouseEnter={() => setHighlightIndex(idx)}
                      >
                        {multiple && (
                          <span style={{ fontSize: '14px' }}>
                            {currentMulti.includes(opt.value) ? '☑' : '☐'}
                          </span>
                        )}
                        {opt.render ? opt.render(opt) : opt.label}
                      </div>
                    );
                  })}
                </div>
              );
            })
          ) : filtered.length === 0 ? (
            <div style={{ padding: '12px', textAlign: 'center', color: '#9ca3af', fontSize: sz.fontSize }}>
              No options found
            </div>
          ) : (
            filtered.map((opt, idx) => (
              <div
                key={String(opt.value)}
                role="option"
                aria-selected={multiple ? currentMulti.includes(opt.value) : currentSingle === opt.value}
                aria-disabled={opt.disabled}
                style={optionStyle(opt, idx)}
                onClick={() => selectOption(opt)}
                onMouseEnter={() => setHighlightIndex(idx)}
              >
                {multiple && (
                  <span style={{ fontSize: '14px' }}>
                    {currentMulti.includes(opt.value) ? '☑' : '☐'}
                  </span>
                )}
                {opt.render ? opt.render(opt) : opt.label}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
