// Form component for @stardust/ui
import React from 'react';
import { cn } from '../../utils/cn.js';

export interface FormProps extends React.FormHTMLAttributes<HTMLFormElement> {
  children: React.ReactNode;
  className?: string;
}

export function Form({ children, className, onSubmit, ...rest }: FormProps) {
  return (
    <form
      className={cn('sd-form', className)}
      onSubmit={onSubmit}
      noValidate
      {...rest}
    >
      {children}
    </form>
  );
}

// ---- FormGroup ----
export interface FormGroupProps {
  children: React.ReactNode;
  className?: string;
  /** Direction of fields */
  direction?: 'vertical' | 'horizontal';
  /** Gap between fields */
  gap?: string;
}

export function FormGroup({ children, className, direction = 'vertical', gap = '16px' }: FormGroupProps) {
  return (
    <div
      className={cn('sd-form-group', className)}
      style={{
        display: 'flex',
        flexDirection: direction === 'horizontal' ? 'row' : 'column',
        gap,
        flexWrap: direction === 'horizontal' ? 'wrap' : undefined,
      }}
    >
      {children}
    </div>
  );
}
