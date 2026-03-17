// className merger utility for @stardust/ui

/**
 * Merges class names, filtering out falsy values.
 * Accepts strings, undefined, null, false, and numbers.
 */
export function cn(...classes: (string | undefined | null | false | 0)[]): string {
  return classes.filter(Boolean).join(' ');
}
