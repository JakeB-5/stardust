// useClipboard hook – copy text to clipboard
import { useState, useCallback } from 'react';

export interface UseClipboardReturn {
  /** Copy text to clipboard. Returns true on success. */
  copy: (text: string) => Promise<boolean>;
  /** True while the copy success state is shown */
  copied: boolean;
  /** The last text that was copied */
  value: string | null;
  /** Reset copied state */
  reset: () => void;
}

/**
 * Provides a `copy` function that writes text to the clipboard.
 * `copied` is true for `resetDelay` ms after a successful copy.
 */
export function useClipboard(resetDelay = 2000): UseClipboardReturn {
  const [copied, setCopied] = useState(false);
  const [value, setValue] = useState<string | null>(null);

  const reset = useCallback(() => setCopied(false), []);

  const copy = useCallback(
    async (text: string): Promise<boolean> => {
      if (typeof navigator === 'undefined' || !navigator.clipboard) return false;
      try {
        await navigator.clipboard.writeText(text);
        setValue(text);
        setCopied(true);
        setTimeout(() => setCopied(false), resetDelay);
        return true;
      } catch {
        return false;
      }
    },
    [resetDelay]
  );

  return { copy, copied, value, reset };
}
