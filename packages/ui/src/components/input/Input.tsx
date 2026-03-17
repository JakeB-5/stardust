// Input component for @stardust/ui
import React, { forwardRef, useState } from 'react';
import { cn } from '../../utils/cn.js';

export type InputSize = 'sm' | 'md' | 'lg';
export type InputType =
  | 'text'
  | 'email'
  | 'password'
  | 'number'
  | 'search'
  | 'url'
  | 'tel';

const sizeStyles: Record<InputSize, React.CSSProperties> = {
  sm: { height: '32px', fontSize: '0.875rem', padding: '0 10px' },
  md: { height: '40px', fontSize: '1rem', padding: '0 12px' },
  lg: { height: '48px', fontSize: '1.125rem', padding: '0 16px' },
};

const baseInputStyle: React.CSSProperties = {
  display: 'block',
  width: '100%',
  fontFamily: 'inherit',
  border: '1px solid #d1d5db',
  borderRadius: '6px',
  backgroundColor: '#ffffff',
  color: '#111827',
  outline: 'none',
  transition: 'border-color 150ms ease, box-shadow 150ms ease',
  boxSizing: 'border-box',
  lineHeight: '1.5',
};

export interface InputAddon {
  content: React.ReactNode;
  /** Width of the addon (default '40px') */
  width?: string;
}

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> {
  /** Input size */
  size?: InputSize;
  /** Error state */
  error?: boolean;
  /** Prefix addon (icon or text) */
  prefix?: React.ReactNode;
  /** Suffix addon (icon or text) */
  suffix?: React.ReactNode;
  /** Additional className on the wrapper */
  wrapperClassName?: string;
  /** Additional className on the input */
  className?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      size = 'md',
      error = false,
      prefix,
      suffix,
      wrapperClassName,
      className,
      disabled,
      readOnly,
      style,
      onFocus,
      onBlur,
      ...rest
    },
    ref
  ) => {
    const [focused, setFocused] = useState(false);

    const hasPre = Boolean(prefix);
    const hasSuf = Boolean(suffix);

    const addonSize = size === 'sm' ? '32px' : size === 'lg' ? '48px' : '40px';
    const addonFontSize = size === 'sm' ? '0.875rem' : size === 'lg' ? '1.125rem' : '1rem';

    const wrapperStyle: React.CSSProperties = {
      position: 'relative',
      display: 'flex',
      alignItems: 'center',
      width: '100%',
    };

    const inputStyle: React.CSSProperties = {
      ...baseInputStyle,
      ...sizeStyles[size],
      ...(hasPre ? { paddingLeft: `calc(${addonSize} + 4px)` } : {}),
      ...(hasSuf ? { paddingRight: `calc(${addonSize} + 4px)` } : {}),
      ...(error
        ? { borderColor: '#ef4444', boxShadow: focused ? '0 0 0 3px rgba(239,68,68,0.2)' : 'none' }
        : focused
        ? { borderColor: '#3b82f6', boxShadow: '0 0 0 3px rgba(59,130,246,0.2)' }
        : {}),
      ...(disabled ? { opacity: 0.5, cursor: 'not-allowed', backgroundColor: '#f9fafb' } : {}),
      ...(readOnly ? { backgroundColor: '#f9fafb', cursor: 'default' } : {}),
      ...style,
    };

    const addonStyle: React.CSSProperties = {
      position: 'absolute',
      top: 0,
      height: '100%',
      width: addonSize,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      color: '#6b7280',
      fontSize: addonFontSize,
      pointerEvents: 'none',
      userSelect: 'none',
    };

    return (
      <div
        className={cn('sd-input-wrapper', wrapperClassName)}
        style={wrapperStyle}
      >
        {hasPre && (
          <span style={{ ...addonStyle, left: 0 }} aria-hidden="true">
            {prefix}
          </span>
        )}
        <input
          ref={ref}
          className={cn('sd-input', `sd-input--${size}`, error && 'sd-input--error', className)}
          disabled={disabled}
          readOnly={readOnly}
          style={inputStyle}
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
        {hasSuf && (
          <span style={{ ...addonStyle, right: 0 }} aria-hidden="true">
            {suffix}
          </span>
        )}
      </div>
    );
  }
);

Input.displayName = 'Input';
