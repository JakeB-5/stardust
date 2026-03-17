// Button component for @stardust/ui
import React, { forwardRef } from 'react';
import { cn } from '../../utils/cn.js';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'link';
export type ButtonSize = 'sm' | 'md' | 'lg';

const baseStyles: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: '8px',
  fontFamily: 'inherit',
  fontWeight: 500,
  borderRadius: '6px',
  border: '1px solid transparent',
  cursor: 'pointer',
  textDecoration: 'none',
  transition: 'background-color 150ms ease, border-color 150ms ease, color 150ms ease, opacity 150ms ease',
  whiteSpace: 'nowrap',
  userSelect: 'none',
  verticalAlign: 'middle',
  outline: 'none',
  position: 'relative',
  boxSizing: 'border-box',
};

const sizeStyles: Record<ButtonSize, React.CSSProperties> = {
  sm: { height: '32px', padding: '0 12px', fontSize: '0.875rem', lineHeight: '1' },
  md: { height: '40px', padding: '0 16px', fontSize: '1rem', lineHeight: '1' },
  lg: { height: '48px', padding: '0 24px', fontSize: '1.125rem', lineHeight: '1' },
};

const variantStyles: Record<ButtonVariant, React.CSSProperties> = {
  primary: {
    backgroundColor: '#3b82f6',
    color: '#ffffff',
    borderColor: '#3b82f6',
  },
  secondary: {
    backgroundColor: '#6b7280',
    color: '#ffffff',
    borderColor: '#6b7280',
  },
  outline: {
    backgroundColor: 'transparent',
    color: '#3b82f6',
    borderColor: '#3b82f6',
  },
  ghost: {
    backgroundColor: 'transparent',
    color: '#374151',
    borderColor: 'transparent',
  },
  danger: {
    backgroundColor: '#ef4444',
    color: '#ffffff',
    borderColor: '#ef4444',
  },
  link: {
    backgroundColor: 'transparent',
    color: '#3b82f6',
    borderColor: 'transparent',
    textDecoration: 'underline',
    height: 'auto',
    padding: '0',
  },
};

const disabledStyles: React.CSSProperties = {
  opacity: 0.5,
  cursor: 'not-allowed',
  pointerEvents: 'none',
};

// Spinner SVG component
function Spinner({ size }: { size: ButtonSize }) {
  const dim = size === 'sm' ? 14 : size === 'lg' ? 20 : 16;
  return (
    <svg
      width={dim}
      height={dim}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      style={{
        animation: 'sd-spin 0.7s linear infinite',
        flexShrink: 0,
      }}
      aria-hidden="true"
    >
      <style>{`@keyframes sd-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
      <path d="M12 2a10 10 0 0 1 10 10" />
    </svg>
  );
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Visual variant */
  variant?: ButtonVariant;
  /** Size */
  size?: ButtonSize;
  /** Show loading spinner and disable interactions */
  loading?: boolean;
  /** Icon before label */
  leftIcon?: React.ReactNode;
  /** Icon after label */
  rightIcon?: React.ReactNode;
  /** Stretch to full container width */
  fullWidth?: boolean;
  /** Render as a different element (e.g. 'a') */
  as?: React.ElementType;
  /** Additional class names */
  className?: string;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      loading = false,
      leftIcon,
      rightIcon,
      fullWidth = false,
      as: Component = 'button',
      className,
      disabled,
      children,
      style,
      ...rest
    },
    ref
  ) => {
    const isDisabled = disabled || loading;

    const computedStyle: React.CSSProperties = {
      ...baseStyles,
      ...sizeStyles[size],
      ...variantStyles[variant],
      ...(isDisabled ? disabledStyles : {}),
      ...(fullWidth ? { width: '100%' } : {}),
      ...style,
    };

    return (
      <Component
        ref={ref}
        className={cn('sd-button', `sd-button--${variant}`, `sd-button--${size}`, className)}
        disabled={Component === 'button' ? isDisabled : undefined}
        aria-disabled={isDisabled || undefined}
        aria-busy={loading || undefined}
        style={computedStyle}
        {...rest}
      >
        {loading ? (
          <Spinner size={size} />
        ) : leftIcon ? (
          <span aria-hidden="true" style={{ display: 'inline-flex', flexShrink: 0 }}>
            {leftIcon}
          </span>
        ) : null}
        {children && (
          <span style={loading ? { opacity: 0.7 } : undefined}>{children}</span>
        )}
        {!loading && rightIcon && (
          <span aria-hidden="true" style={{ display: 'inline-flex', flexShrink: 0 }}>
            {rightIcon}
          </span>
        )}
      </Component>
    );
  }
);

Button.displayName = 'Button';
