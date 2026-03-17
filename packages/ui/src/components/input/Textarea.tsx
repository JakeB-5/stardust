// Textarea component for @stardust/ui
import React, { forwardRef, useEffect, useRef, useState } from 'react';
import { cn } from '../../utils/cn.js';

export type TextareaSize = 'sm' | 'md' | 'lg';

const sizeStyles: Record<TextareaSize, React.CSSProperties> = {
  sm: { fontSize: '0.875rem', padding: '6px 10px' },
  md: { fontSize: '1rem', padding: '8px 12px' },
  lg: { fontSize: '1.125rem', padding: '10px 16px' },
};

export interface TextareaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'size'> {
  size?: TextareaSize;
  error?: boolean;
  /** Automatically grow to fit content */
  autoResize?: boolean;
  minRows?: number;
  maxRows?: number;
  className?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  (
    {
      size = 'md',
      error = false,
      autoResize = false,
      minRows = 3,
      maxRows = 10,
      disabled,
      readOnly,
      className,
      style,
      onChange,
      onFocus,
      onBlur,
      ...rest
    },
    forwardedRef
  ) => {
    const [focused, setFocused] = useState(false);
    const innerRef = useRef<HTMLTextAreaElement>(null);
    const ref = (forwardedRef as React.RefObject<HTMLTextAreaElement>) ?? innerRef;

    function adjustHeight() {
      const el = ref.current;
      if (!el || !autoResize) return;
      el.style.height = 'auto';
      const lineHeight = parseInt(getComputedStyle(el).lineHeight || '20', 10);
      const minH = lineHeight * minRows;
      const maxH = lineHeight * maxRows;
      const scrollH = el.scrollHeight;
      el.style.height = `${Math.min(Math.max(scrollH, minH), maxH)}px`;
    }

    useEffect(() => {
      adjustHeight();
    });

    const computedStyle: React.CSSProperties = {
      display: 'block',
      width: '100%',
      fontFamily: 'inherit',
      border: '1px solid #d1d5db',
      borderRadius: '6px',
      backgroundColor: disabled || readOnly ? '#f9fafb' : '#ffffff',
      color: '#111827',
      outline: 'none',
      resize: autoResize ? 'none' : 'vertical',
      transition: 'border-color 150ms ease, box-shadow 150ms ease',
      boxSizing: 'border-box',
      lineHeight: '1.5',
      ...(autoResize ? { overflow: 'hidden' } : {}),
      ...sizeStyles[size],
      ...(error
        ? { borderColor: '#ef4444', boxShadow: focused ? '0 0 0 3px rgba(239,68,68,0.2)' : 'none' }
        : focused
        ? { borderColor: '#3b82f6', boxShadow: '0 0 0 3px rgba(59,130,246,0.2)' }
        : {}),
      ...(disabled ? { opacity: 0.5, cursor: 'not-allowed' } : {}),
      ...style,
    };

    return (
      <textarea
        ref={ref}
        className={cn('sd-textarea', `sd-textarea--${size}`, error && 'sd-textarea--error', className)}
        disabled={disabled}
        readOnly={readOnly}
        rows={minRows}
        style={computedStyle}
        onChange={(e) => {
          adjustHeight();
          onChange?.(e);
        }}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        aria-invalid={error || undefined}
        {...rest}
      />
    );
  }
);

Textarea.displayName = 'Textarea';
