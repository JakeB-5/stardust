// NumberInput component for @stardust/ui
import React, { forwardRef, useState } from 'react';
import { cn } from '../../utils/cn.js';

export type NumberInputSize = 'sm' | 'md' | 'lg';

export interface NumberInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size' | 'type' | 'onChange'> {
  size?: NumberInputSize;
  error?: boolean;
  value?: number | string;
  defaultValue?: number | string;
  min?: number;
  max?: number;
  step?: number;
  precision?: number;
  onChange?: (value: number | null) => void;
  className?: string;
}

const sizeStyles: Record<NumberInputSize, React.CSSProperties> = {
  sm: { height: '32px', fontSize: '0.875rem' },
  md: { height: '40px', fontSize: '1rem' },
  lg: { height: '48px', fontSize: '1.125rem' },
};

export const NumberInput = forwardRef<HTMLInputElement, NumberInputProps>(
  (
    {
      size = 'md',
      error = false,
      value,
      defaultValue,
      min,
      max,
      step = 1,
      precision,
      disabled,
      readOnly,
      onChange,
      className,
      style,
      onFocus,
      onBlur,
      ...rest
    },
    ref
  ) => {
    const [focused, setFocused] = useState(false);
    const isControlled = value !== undefined;
    const [internalValue, setInternalValue] = useState<string>(
      defaultValue !== undefined ? String(defaultValue) : ''
    );

    const displayValue = isControlled ? (value !== null && value !== undefined ? String(value) : '') : internalValue;

    function clamp(n: number): number {
      let v = n;
      if (min !== undefined && v < min) v = min;
      if (max !== undefined && v > max) v = max;
      return v;
    }

    function parse(raw: string): number | null {
      const n = parseFloat(raw);
      if (isNaN(n)) return null;
      return clamp(precision !== undefined ? parseFloat(n.toFixed(precision)) : n);
    }

    function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
      const raw = e.target.value;
      if (!isControlled) setInternalValue(raw);
      onChange?.(parse(raw));
    }

    function increment() {
      if (disabled || readOnly) return;
      const current = parse(displayValue) ?? 0;
      const next = clamp(current + step);
      if (!isControlled) setInternalValue(String(next));
      onChange?.(next);
    }

    function decrement() {
      if (disabled || readOnly) return;
      const current = parse(displayValue) ?? 0;
      const next = clamp(current - step);
      if (!isControlled) setInternalValue(String(next));
      onChange?.(next);
    }

    const btnHeight = size === 'sm' ? '16px' : size === 'lg' ? '24px' : '20px';
    const containerHeight = sizeStyles[size].height as string;

    const wrapperStyle: React.CSSProperties = {
      position: 'relative',
      display: 'flex',
      alignItems: 'stretch',
      width: '100%',
      height: containerHeight,
    };

    const inputStyle: React.CSSProperties = {
      flex: 1,
      fontFamily: 'inherit',
      border: '1px solid #d1d5db',
      borderRight: 'none',
      borderRadius: '6px 0 0 6px',
      backgroundColor: disabled || readOnly ? '#f9fafb' : '#ffffff',
      color: '#111827',
      outline: 'none',
      padding: '0 12px',
      fontSize: sizeStyles[size].fontSize,
      transition: 'border-color 150ms ease, box-shadow 150ms ease',
      boxSizing: 'border-box',
      ...(error
        ? { borderColor: '#ef4444', boxShadow: focused ? '0 0 0 3px rgba(239,68,68,0.2)' : 'none' }
        : focused
        ? { borderColor: '#3b82f6', boxShadow: '0 0 0 3px rgba(59,130,246,0.2)' }
        : {}),
      ...(disabled ? { opacity: 0.5, cursor: 'not-allowed' } : {}),
      ...style,
    };

    const btnGroupStyle: React.CSSProperties = {
      display: 'flex',
      flexDirection: 'column',
      border: '1px solid #d1d5db',
      borderRadius: '0 6px 6px 0',
      overflow: 'hidden',
      ...(error ? { borderColor: '#ef4444' } : focused ? { borderColor: '#3b82f6' } : {}),
    };

    const btnStyle: React.CSSProperties = {
      flex: 1,
      width: '28px',
      height: btnHeight,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      cursor: disabled || readOnly ? 'not-allowed' : 'pointer',
      backgroundColor: '#f9fafb',
      border: 'none',
      color: '#6b7280',
      fontSize: '12px',
      outline: 'none',
      userSelect: 'none',
      transition: 'background-color 100ms ease',
      opacity: disabled ? 0.5 : 1,
    };

    return (
      <div className={cn('sd-number-input', className)} style={wrapperStyle}>
        <input
          ref={ref}
          type="number"
          value={displayValue}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          readOnly={readOnly}
          onChange={handleChange}
          onFocus={(e) => { setFocused(true); onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); onBlur?.(e); }}
          aria-invalid={error || undefined}
          style={inputStyle}
          {...rest}
        />
        <div style={btnGroupStyle}>
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled || readOnly || (max !== undefined && (parse(displayValue) ?? 0) >= max)}
            onClick={increment}
            aria-label="Increment"
            style={{ ...btnStyle, borderBottom: '1px solid #e5e7eb' }}
          >
            ▲
          </button>
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled || readOnly || (min !== undefined && (parse(displayValue) ?? 0) <= min)}
            onClick={decrement}
            aria-label="Decrement"
            style={btnStyle}
          >
            ▼
          </button>
        </div>
      </div>
    );
  }
);

NumberInput.displayName = 'NumberInput';
