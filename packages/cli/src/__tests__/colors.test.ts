/**
 * @stardust/cli - colors.test.ts
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  bold,
  dim,
  italic,
  underline,
  red,
  green,
  yellow,
  blue,
  cyan,
  magenta,
  stripColors,
  visibleLength,
  padEnd,
  padStart,
  setColorEnabled,
  isColorEnabled,
  colors,
} from '../colors.js';

describe('colors', () => {
  let originalEnabled: boolean;

  beforeEach(() => {
    originalEnabled = isColorEnabled();
    setColorEnabled(true);
  });

  afterEach(() => {
    setColorEnabled(originalEnabled);
  });

  describe('setColorEnabled / isColorEnabled', () => {
    it('defaults to a boolean', () => {
      expect(typeof isColorEnabled()).toBe('boolean');
    });

    it('can be set to true', () => {
      setColorEnabled(true);
      expect(isColorEnabled()).toBe(true);
    });

    it('can be set to false', () => {
      setColorEnabled(false);
      expect(isColorEnabled()).toBe(false);
    });
  });

  describe('style functions with colors enabled', () => {
    it('bold wraps text with ANSI codes', () => {
      const result = bold('hello');
      expect(result).toContain('\x1b[1m');
      expect(result).toContain('hello');
      expect(result).toContain('\x1b[22m');
    });

    it('dim wraps text with ANSI codes', () => {
      const result = dim('hello');
      expect(result).toContain('\x1b[2m');
      expect(result).toContain('\x1b[22m');
    });

    it('italic wraps text with ANSI codes', () => {
      const result = italic('hello');
      expect(result).toContain('\x1b[3m');
    });

    it('underline wraps text with ANSI codes', () => {
      const result = underline('hello');
      expect(result).toContain('\x1b[4m');
    });

    it('red wraps text with ANSI codes', () => {
      const result = red('error');
      expect(result).toContain('\x1b[31m');
      expect(result).toContain('error');
    });

    it('green wraps text with ANSI codes', () => {
      expect(green('ok')).toContain('\x1b[32m');
    });

    it('yellow wraps text with ANSI codes', () => {
      expect(yellow('warn')).toContain('\x1b[33m');
    });

    it('blue wraps text with ANSI codes', () => {
      expect(blue('info')).toContain('\x1b[34m');
    });

    it('cyan wraps text with ANSI codes', () => {
      expect(cyan('?')).toContain('\x1b[36m');
    });

    it('magenta wraps text with ANSI codes', () => {
      expect(magenta('x')).toContain('\x1b[35m');
    });
  });

  describe('style functions with colors disabled', () => {
    beforeEach(() => setColorEnabled(false));

    it('returns plain text when colors disabled', () => {
      expect(bold('hello')).toBe('hello');
      expect(red('error')).toBe('error');
      expect(green('ok')).toBe('ok');
      expect(cyan('?')).toBe('?');
    });
  });

  describe('stripColors', () => {
    it('removes ANSI escape codes', () => {
      const colored = bold(red('hello'));
      expect(stripColors(colored)).toBe('hello');
    });

    it('returns plain string unchanged', () => {
      expect(stripColors('hello world')).toBe('hello world');
    });

    it('handles empty string', () => {
      expect(stripColors('')).toBe('');
    });

    it('removes multiple ANSI sequences', () => {
      const text = `\x1b[1mBold\x1b[22m and \x1b[31mRed\x1b[39m`;
      expect(stripColors(text)).toBe('Bold and Red');
    });
  });

  describe('visibleLength', () => {
    it('returns length of plain text', () => {
      expect(visibleLength('hello')).toBe(5);
    });

    it('ignores ANSI codes in length calculation', () => {
      expect(visibleLength(bold('hello'))).toBe(5);
      expect(visibleLength(red('error'))).toBe(5);
    });
  });

  describe('padEnd', () => {
    it('pads plain text to desired length', () => {
      expect(padEnd('hi', 5)).toBe('hi   ');
    });

    it('pads ANSI-colored text based on visible length', () => {
      setColorEnabled(true);
      const colored = red('hi');
      const padded = padEnd(colored, 5);
      expect(visibleLength(padded)).toBe(5);
    });

    it('does not truncate text longer than length', () => {
      const result = padEnd('hello world', 5);
      expect(result).toBe('hello world');
    });
  });

  describe('padStart', () => {
    it('pads from the left', () => {
      expect(padStart('42', 5)).toBe('   42');
    });

    it('does not truncate when already wide enough', () => {
      expect(padStart('hello', 3)).toBe('hello');
    });
  });

  describe('colors namespace object', () => {
    it('exposes all color functions', () => {
      expect(typeof colors.bold).toBe('function');
      expect(typeof colors.red).toBe('function');
      expect(typeof colors.green).toBe('function');
      expect(typeof colors.stripColors).toBe('function');
      expect(typeof colors.isEnabled).toBe('function');
      expect(typeof colors.setEnabled).toBe('function');
    });
  });
});
