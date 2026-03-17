// useKeyboard hook – keyboard shortcut handler
import { useEffect, useCallback } from 'react';

export interface KeyboardOptions {
  /** Fire on keydown (default) or keyup */
  event?: 'keydown' | 'keyup';
  /** Only fire when this modifier is held */
  ctrl?: boolean;
  meta?: boolean;
  shift?: boolean;
  alt?: boolean;
  /** Prevent default browser action */
  preventDefault?: boolean;
  /** Attach to a specific element instead of document */
  target?: React.RefObject<HTMLElement | null> | null;
  /** Disable the listener */
  enabled?: boolean;
}

/**
 * Registers a keyboard shortcut handler.
 *
 * @param key - The key to listen for (e.g. 'Enter', 'Escape', 'k')
 * @param handler - Callback invoked when the key combination fires
 * @param options - Modifier keys and other options
 */
export function useKeyboard(
  key: string,
  handler: (event: KeyboardEvent) => void,
  options: KeyboardOptions = {}
): void {
  const {
    event = 'keydown',
    ctrl = false,
    meta = false,
    shift = false,
    alt = false,
    preventDefault = false,
    target = null,
    enabled = true,
  } = options;

  const stableHandler = useCallback(
    (e: KeyboardEvent) => {
      if (e.key !== key) return;
      if (ctrl && !e.ctrlKey) return;
      if (meta && !e.metaKey) return;
      if (shift && !e.shiftKey) return;
      if (alt && !e.altKey) return;
      if (preventDefault) e.preventDefault();
      handler(e);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, ctrl, meta, shift, alt, preventDefault, handler]
  );

  useEffect(() => {
    if (!enabled) return;
    const el: EventTarget =
      target?.current ?? (typeof document !== 'undefined' ? document : ({} as EventTarget));
    el.addEventListener(event, stableHandler as EventListener);
    return () => el.removeEventListener(event, stableHandler as EventListener);
  }, [event, stableHandler, target, enabled]);
}
