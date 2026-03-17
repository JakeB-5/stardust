/**
 * @stardust/ui - utils.test.ts
 */

import { describe, it, expect } from 'vitest';
import { cn } from '../utils/cn.js';

describe('cn()', () => {
  describe('basic string joining', () => {
    it('joins two class names with a space', () => {
      expect(cn('foo', 'bar')).toBe('foo bar');
    });

    it('joins multiple class names', () => {
      expect(cn('a', 'b', 'c', 'd')).toBe('a b c d');
    });

    it('returns single class name unchanged', () => {
      expect(cn('my-class')).toBe('my-class');
    });

    it('returns empty string when called with no args', () => {
      expect(cn()).toBe('');
    });
  });

  describe('falsy value filtering', () => {
    it('filters out undefined', () => {
      expect(cn('a', undefined, 'b')).toBe('a b');
    });

    it('filters out null', () => {
      expect(cn('a', null, 'b')).toBe('a b');
    });

    it('filters out false', () => {
      expect(cn('a', false, 'b')).toBe('a b');
    });

    it('filters out 0', () => {
      expect(cn('a', 0, 'b')).toBe('a b');
    });

    it('returns empty string when all args are falsy', () => {
      expect(cn(undefined, null, false, 0)).toBe('');
    });

    it('filters multiple falsy values in sequence', () => {
      expect(cn(undefined, undefined, 'real')).toBe('real');
    });
  });

  describe('conditional class patterns', () => {
    it('conditionally includes a class when condition is true', () => {
      const isActive = true;
      expect(cn('btn', isActive && 'btn-active')).toBe('btn btn-active');
    });

    it('excludes class when condition is false', () => {
      const isDisabled = false;
      expect(cn('btn', isDisabled && 'btn-disabled')).toBe('btn');
    });

    it('handles multiple conditionals', () => {
      const active = true;
      const disabled = false;
      const large = true;
      expect(cn('btn', active && 'active', disabled && 'disabled', large && 'lg')).toBe('btn active lg');
    });

    it('works with ternary expressions', () => {
      const variant = 'primary';
      expect(cn('btn', variant === 'primary' ? 'btn-primary' : 'btn-secondary')).toBe('btn btn-primary');
    });
  });

  describe('whitespace handling', () => {
    it('preserves spaces inside individual class strings', () => {
      // cn does not trim internal spaces - just joins
      expect(cn('foo bar', 'baz')).toBe('foo bar baz');
    });

    it('handles empty string (treated as falsy-ish but actually truthy)', () => {
      // '' is falsy so .filter(Boolean) removes it
      expect(cn('a', '', 'b')).toBe('a b');
    });
  });

  describe('real-world usage patterns', () => {
    it('builds button class string with variants', () => {
      function buttonClass(variant: string, size: string, disabled: boolean) {
        return cn(
          'inline-flex items-center justify-center rounded',
          variant === 'primary' && 'bg-blue-500 text-white',
          variant === 'secondary' && 'bg-gray-100 text-gray-900',
          size === 'sm' && 'px-2 py-1 text-sm',
          size === 'md' && 'px-4 py-2 text-base',
          disabled && 'opacity-50 cursor-not-allowed',
        );
      }

      expect(buttonClass('primary', 'md', false)).toBe(
        'inline-flex items-center justify-center rounded bg-blue-500 text-white px-4 py-2 text-base',
      );

      expect(buttonClass('secondary', 'sm', true)).toBe(
        'inline-flex items-center justify-center rounded bg-gray-100 text-gray-900 px-2 py-1 text-sm opacity-50 cursor-not-allowed',
      );
    });

    it('builds card class string with conditional styling', () => {
      function cardClass(elevated: boolean, highlighted: boolean) {
        return cn(
          'rounded-lg p-4',
          elevated && 'shadow-md',
          highlighted && 'border-2 border-blue-500',
        );
      }

      expect(cardClass(true, false)).toBe('rounded-lg p-4 shadow-md');
      expect(cardClass(false, true)).toBe('rounded-lg p-4 border-2 border-blue-500');
      expect(cardClass(true, true)).toBe('rounded-lg p-4 shadow-md border-2 border-blue-500');
      expect(cardClass(false, false)).toBe('rounded-lg p-4');
    });

    it('handles className prop merging pattern', () => {
      function mergeClassName(base: string, extra?: string) {
        return cn(base, extra);
      }

      expect(mergeClassName('flex gap-2', 'mt-4')).toBe('flex gap-2 mt-4');
      expect(mergeClassName('flex gap-2')).toBe('flex gap-2');
      expect(mergeClassName('flex gap-2', undefined)).toBe('flex gap-2');
    });

    it('handles array-spread pattern', () => {
      const classes: (string | false | undefined)[] = ['a', false, 'b', undefined, 'c'];
      expect(cn(...classes)).toBe('a b c');
    });
  });

  describe('type safety edge cases', () => {
    it('handles all-undefined input', () => {
      expect(cn(undefined, undefined, undefined)).toBe('');
    });

    it('handles all-null input', () => {
      expect(cn(null, null)).toBe('');
    });

    it('handles all-false input', () => {
      expect(cn(false, false, false)).toBe('');
    });

    it('handles mixed falsy types', () => {
      expect(cn(false, null, undefined, 0, 'valid')).toBe('valid');
    });

    it('single undefined returns empty string', () => {
      expect(cn(undefined)).toBe('');
    });

    it('single false returns empty string', () => {
      expect(cn(false)).toBe('');
    });
  });
});
