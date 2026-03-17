// FormField component for @stardust/ui
import React from 'react';
import { cn } from '../../utils/cn.js';

export interface FormFieldProps {
  /** Field label */
  label?: React.ReactNode;
  /** Whether the field is required */
  required?: boolean;
  /** Error message */
  error?: string;
  /** Helper text below the input */
  hint?: string;
  /** The input element */
  children: React.ReactNode;
  /** htmlFor of the label */
  htmlFor?: string;
  className?: string;
  /** Horizontal layout: label beside input */
  inline?: boolean;
}

export function FormField({
  label,
  required,
  error,
  hint,
  children,
  htmlFor,
  className,
  inline = false,
}: FormFieldProps) {
  const id = htmlFor;
  const errorId = id ? `${id}-error` : undefined;
  const hintId = id ? `${id}-hint` : undefined;

  const containerStyle: React.CSSProperties = inline
    ? { display: 'flex', alignItems: 'flex-start', gap: '16px' }
    : { display: 'flex', flexDirection: 'column', gap: '4px' };

  const labelStyle: React.CSSProperties = inline
    ? { flexShrink: 0, width: '160px', paddingTop: '8px', fontWeight: 500, fontSize: '0.875rem', color: '#374151' }
    : { fontWeight: 500, fontSize: '0.875rem', color: '#374151' };

  return (
    <div className={cn('sd-form-field', error && 'sd-form-field--error', className)} style={containerStyle}>
      {label && (
        <label htmlFor={htmlFor} style={labelStyle}>
          {label}
          {required && (
            <span aria-hidden="true" style={{ color: '#ef4444', marginLeft: '2px' }}>*</span>
          )}
        </label>
      )}
      <div style={{ flex: 1 }}>
        {/* Clone child to inject aria-describedby */}
        {React.isValidElement(children)
          ? React.cloneElement(children as React.ReactElement<Record<string, unknown>>, {
              'aria-describedby': [errorId, hintId].filter(Boolean).join(' ') || undefined,
              'aria-invalid': error ? true : undefined,
              id: id || (children as React.ReactElement<Record<string, unknown>>).props['id'],
            })
          : children}
        {hint && !error && (
          <p id={hintId} style={{ margin: '4px 0 0', fontSize: '0.8125rem', color: '#6b7280' }}>
            {hint}
          </p>
        )}
        {error && (
          <p id={errorId} role="alert" style={{ margin: '4px 0 0', fontSize: '0.8125rem', color: '#ef4444' }}>
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
