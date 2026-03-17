// Modal component for @stardust/ui
import React, { useEffect, useRef, useCallback, useState } from 'react';
import { cn } from '../../utils/cn.js';
import { useKeyboard } from '../../hooks/use-keyboard.js';

export type ModalSize = 'sm' | 'md' | 'lg' | 'full';

const sizeWidths: Record<ModalSize, string> = {
  sm: '400px',
  md: '560px',
  lg: '720px',
  full: '100vw',
};

// ---- Focus trap ----
function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter((el) => !el.closest('[aria-hidden="true"]'));
}

// ---- Sub-components ----
export interface ModalHeaderProps {
  children: React.ReactNode;
  onClose?: () => void;
  className?: string;
}

export function ModalHeader({ children, onClose, className }: ModalHeaderProps) {
  return (
    <div
      className={cn('sd-modal-header', className)}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '16px 24px',
        borderBottom: '1px solid #e5e7eb',
      }}
    >
      <div style={{ fontSize: '1.125rem', fontWeight: 600, color: '#111827' }}>{children}</div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            color: '#6b7280',
            fontSize: '20px',
            lineHeight: 1,
            padding: '4px',
            borderRadius: '4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          ✕
        </button>
      )}
    </div>
  );
}

export interface ModalBodyProps {
  children: React.ReactNode;
  className?: string;
}

export function ModalBody({ children, className }: ModalBodyProps) {
  return (
    <div
      className={cn('sd-modal-body', className)}
      style={{ padding: '24px', overflowY: 'auto', flex: 1 }}
    >
      {children}
    </div>
  );
}

export interface ModalFooterProps {
  children: React.ReactNode;
  className?: string;
}

export function ModalFooter({ children, className }: ModalFooterProps) {
  return (
    <div
      className={cn('sd-modal-footer', className)}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-end',
        gap: '12px',
        padding: '16px 24px',
        borderTop: '1px solid #e5e7eb',
      }}
    >
      {children}
    </div>
  );
}

// ---- Main Modal ----
export interface ModalProps {
  /** Whether the modal is open */
  open: boolean;
  /** Called when the modal requests to be closed */
  onClose: () => void;
  /** Modal size */
  size?: ModalSize;
  /** Close when clicking the overlay */
  closeOnOverlayClick?: boolean;
  /** Close on Escape key */
  closeOnEscape?: boolean;
  children: React.ReactNode;
  className?: string;
  /** aria-labelledby */
  labelId?: string;
  /** aria-describedby */
  descriptionId?: string;
}

export function Modal({
  open,
  onClose,
  size = 'md',
  closeOnOverlayClick = true,
  closeOnEscape = true,
  children,
  className,
  labelId,
  descriptionId,
}: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // Store previously focused element and restore on close
  useEffect(() => {
    if (open) {
      previousFocusRef.current = document.activeElement as HTMLElement;
      // Focus first focusable element inside dialog
      setTimeout(() => {
        const el = dialogRef.current;
        if (!el) return;
        const focusable = getFocusableElements(el);
        focusable[0]?.focus();
      }, 0);
    } else {
      previousFocusRef.current?.focus();
    }
  }, [open]);

  // Prevent body scroll when open
  useEffect(() => {
    if (open) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  // Escape key
  useKeyboard('Escape', () => { if (closeOnEscape) onClose(); }, { enabled: open });

  // Focus trap
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key !== 'Tab') return;
    const el = dialogRef.current;
    if (!el) return;
    const focusable = getFocusableElements(el);
    if (focusable.length === 0) { e.preventDefault(); return; }
    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    if (e.shiftKey) {
      if (document.activeElement === first) { e.preventDefault(); last.focus(); }
    } else {
      if (document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }, []);

  if (!open) return null;

  const overlayStyle: React.CSSProperties = {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    display: 'flex',
    alignItems: size === 'full' ? 'stretch' : 'center',
    justifyContent: 'center',
    zIndex: 1300,
    padding: size === 'full' ? 0 : '16px',
    animation: 'sd-modal-fade-in 150ms ease',
  };

  const dialogStyle: React.CSSProperties = {
    backgroundColor: '#ffffff',
    borderRadius: size === 'full' ? 0 : '8px',
    boxShadow: '0 20px 25px -5px rgba(0,0,0,0.1)',
    display: 'flex',
    flexDirection: 'column',
    width: sizeWidths[size],
    maxWidth: '100%',
    maxHeight: size === 'full' ? '100vh' : 'calc(100vh - 32px)',
    animation: 'sd-modal-slide-up 150ms ease',
    outline: 'none',
  };

  return (
    <>
      <style>{`
        @keyframes sd-modal-fade-in { from { opacity: 0; } to { opacity: 1; } }
        @keyframes sd-modal-slide-up { from { transform: translateY(16px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
      `}</style>
      <div
        style={overlayStyle}
        onClick={closeOnOverlayClick ? onClose : undefined}
        aria-hidden="true"
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={labelId}
          aria-describedby={descriptionId}
          tabIndex={-1}
          className={cn('sd-modal', `sd-modal--${size}`, className)}
          style={dialogStyle}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={handleKeyDown}
        >
          {children}
        </div>
      </div>
    </>
  );
}

// ---- useModal hook ----
export interface UseModalReturn {
  isOpen: boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
}

export function useModal(defaultOpen = false): UseModalReturn {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);
  const toggle = useCallback(() => setIsOpen((v) => !v), []);
  return { isOpen, open, close, toggle };
}
