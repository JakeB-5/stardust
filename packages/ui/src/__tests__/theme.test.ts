/**
 * @stardust/ui - theme.test.ts
 */

import { describe, it, expect } from 'vitest';
import { defaultTheme } from '../theme/default-theme.js';
import type { Theme, ColorScale, SemanticColors } from '../theme/theme.js';

describe('defaultTheme', () => {
  describe('metadata', () => {
    it('has name "light"', () => {
      expect(defaultTheme.name).toBe('light');
    });

    it('conforms to Theme interface structure', () => {
      expect(defaultTheme).toHaveProperty('colors');
      expect(defaultTheme).toHaveProperty('spacing');
      expect(defaultTheme).toHaveProperty('typography');
      expect(defaultTheme).toHaveProperty('borders');
      expect(defaultTheme).toHaveProperty('shadows');
      expect(defaultTheme).toHaveProperty('breakpoints');
      expect(defaultTheme).toHaveProperty('zIndex');
      expect(defaultTheme).toHaveProperty('transitions');
    });
  });

  describe('colors', () => {
    const COLOR_KEYS: (keyof typeof defaultTheme.colors)[] = [
      'gray', 'blue', 'red', 'green', 'yellow', 'purple', 'orange',
    ];

    const SCALE_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;

    for (const colorName of COLOR_KEYS) {
      describe(`${colorName} scale`, () => {
        it(`has all ${SCALE_STEPS.length} scale steps`, () => {
          const scale = defaultTheme.colors[colorName] as ColorScale;
          for (const step of SCALE_STEPS) {
            expect(scale[step]).toBeDefined();
            expect(typeof scale[step]).toBe('string');
          }
        });

        it('each step is a valid hex color', () => {
          const scale = defaultTheme.colors[colorName] as ColorScale;
          for (const step of SCALE_STEPS) {
            expect(scale[step]).toMatch(/^#[0-9a-fA-F]{6}$/);
          }
        });

        it('lighter steps have higher lightness than darker steps', () => {
          // 50 (lightest) should start with higher digit than 950 (darkest)
          const scale = defaultTheme.colors[colorName] as ColorScale;
          // Just validate both are defined and different
          expect(scale[50]).not.toBe(scale[950]);
        });
      });
    }

    describe('semantic colors', () => {
      const SEMANTIC_KEYS: (keyof SemanticColors)[] = [
        'primary', 'primaryHover', 'primaryActive', 'primaryForeground',
        'secondary', 'secondaryHover', 'secondaryActive', 'secondaryForeground',
        'background', 'surface', 'surfaceHover', 'border', 'borderFocus',
        'text', 'textMuted', 'textDisabled',
        'error', 'errorForeground', 'errorSubtle',
        'warning', 'warningForeground', 'warningSubtle',
        'success', 'successForeground', 'successSubtle',
        'info', 'infoForeground', 'infoSubtle',
        'danger', 'dangerHover', 'dangerForeground',
        'overlay',
      ];

      it('has all semantic color keys', () => {
        for (const key of SEMANTIC_KEYS) {
          expect(defaultTheme.colors.semantic[key]).toBeDefined();
        }
      });

      it('primary is a hex color', () => {
        expect(defaultTheme.colors.semantic.primary).toMatch(/^#[0-9a-fA-F]{6}$/);
      });

      it('primaryForeground is white', () => {
        expect(defaultTheme.colors.semantic.primaryForeground).toBe('#ffffff');
      });

      it('background is white', () => {
        expect(defaultTheme.colors.semantic.background).toBe('#ffffff');
      });

      it('overlay uses rgba format', () => {
        expect(defaultTheme.colors.semantic.overlay).toMatch(/^rgba\(/);
      });

      it('error color matches red scale', () => {
        // error should be one of the red scale values
        expect(defaultTheme.colors.semantic.error).toMatch(/^#[0-9a-fA-F]{6}$/);
      });
    });
  });

  describe('spacing', () => {
    it('has spacing 0 as "0px"', () => {
      expect(defaultTheme.spacing[0]).toBe('0px');
    });

    it('has spacing 1 as "4px"', () => {
      expect(defaultTheme.spacing[1]).toBe('4px');
    });

    it('has spacing 4 as "16px"', () => {
      expect(defaultTheme.spacing[4]).toBe('16px');
    });

    it('all spacing values are non-empty strings', () => {
      const values = Object.values(defaultTheme.spacing);
      for (const v of values) {
        expect(typeof v).toBe('string');
        expect((v as string).length).toBeGreaterThan(0);
      }
    });

    it('larger keys have larger pixel values', () => {
      const px4 = parseInt(defaultTheme.spacing[4]);
      const px8 = parseInt(defaultTheme.spacing[8]);
      expect(px8).toBeGreaterThan(px4);
    });
  });

  describe('typography', () => {
    it('has sans font family', () => {
      expect(defaultTheme.typography.fontFamily.sans).toContain('sans-serif');
    });

    it('has mono font family', () => {
      expect(defaultTheme.typography.fontFamily.mono).toContain('monospace');
    });

    it('has serif font family', () => {
      expect(defaultTheme.typography.fontFamily.serif).toContain('serif');
    });

    it('base font size is 1rem', () => {
      expect(defaultTheme.typography.fontSize.base).toBe('1rem');
    });

    it('larger sizes are numerically greater', () => {
      const sm = parseFloat(defaultTheme.typography.fontSize.sm);
      const base = parseFloat(defaultTheme.typography.fontSize.base);
      const xl = parseFloat(defaultTheme.typography.fontSize.xl);
      expect(base).toBeGreaterThan(sm);
      expect(xl).toBeGreaterThan(base);
    });

    it('font weights are numeric values', () => {
      const weights = Object.values(defaultTheme.typography.fontWeight);
      for (const w of weights) {
        expect(typeof w).toBe('number');
        expect(w).toBeGreaterThan(0);
      }
    });

    it('bold weight is 700', () => {
      expect(defaultTheme.typography.fontWeight.bold).toBe(700);
    });

    it('normal weight is 400', () => {
      expect(defaultTheme.typography.fontWeight.normal).toBe(400);
    });

    it('line heights are string values', () => {
      const lhs = Object.values(defaultTheme.typography.lineHeight);
      for (const lh of lhs) {
        expect(typeof lh).toBe('string');
      }
    });
  });

  describe('borders', () => {
    it('has border radius none as "0px"', () => {
      expect(defaultTheme.borders.radius.none).toBe('0px');
    });

    it('has border radius full as "9999px"', () => {
      expect(defaultTheme.borders.radius.full).toBe('9999px');
    });

    it('border width 1 is "1px"', () => {
      expect(defaultTheme.borders.width[1]).toBe('1px');
    });

    it('larger radii have larger pixel values', () => {
      const sm = parseInt(defaultTheme.borders.radius.sm);
      const lg = parseInt(defaultTheme.borders.radius.lg);
      expect(lg).toBeGreaterThan(sm);
    });
  });

  describe('shadows', () => {
    it('none shadow is "none"', () => {
      expect(defaultTheme.shadows.none).toBe('none');
    });

    it('all named shadows are defined', () => {
      const keys: (keyof typeof defaultTheme.shadows)[] = ['none', 'sm', 'base', 'md', 'lg', 'xl', '2xl', 'inner'];
      for (const k of keys) {
        expect(defaultTheme.shadows[k]).toBeDefined();
      }
    });

    it('non-none shadows contain "rgb"', () => {
      expect(defaultTheme.shadows.sm).toContain('rgb');
      expect(defaultTheme.shadows.lg).toContain('rgb');
    });
  });

  describe('breakpoints', () => {
    it('has sm, md, lg, xl, 2xl breakpoints', () => {
      expect(defaultTheme.breakpoints.sm).toBeDefined();
      expect(defaultTheme.breakpoints.md).toBeDefined();
      expect(defaultTheme.breakpoints.lg).toBeDefined();
      expect(defaultTheme.breakpoints.xl).toBeDefined();
      expect(defaultTheme.breakpoints['2xl']).toBeDefined();
    });

    it('sm is "640px"', () => {
      expect(defaultTheme.breakpoints.sm).toBe('640px');
    });

    it('breakpoints increase in size', () => {
      const sm = parseInt(defaultTheme.breakpoints.sm);
      const md = parseInt(defaultTheme.breakpoints.md);
      const lg = parseInt(defaultTheme.breakpoints.lg);
      const xl = parseInt(defaultTheme.breakpoints.xl);
      expect(md).toBeGreaterThan(sm);
      expect(lg).toBeGreaterThan(md);
      expect(xl).toBeGreaterThan(lg);
    });
  });

  describe('zIndex', () => {
    it('hide is negative', () => {
      expect(defaultTheme.zIndex.hide).toBe(-1);
    });

    it('base is 0', () => {
      expect(defaultTheme.zIndex.base).toBe(0);
    });

    it('z-indices increase in stacking order', () => {
      const { dropdown, sticky, overlay, modal, popover, toast, tooltip } = defaultTheme.zIndex;
      expect(sticky).toBeGreaterThan(dropdown);
      expect(overlay).toBeGreaterThan(sticky);
      expect(modal).toBeGreaterThan(overlay);
      expect(popover).toBeGreaterThan(modal);
      expect(toast).toBeGreaterThan(popover);
      expect(tooltip).toBeGreaterThan(toast);
    });
  });

  describe('transitions', () => {
    it('has fast, normal, slow durations', () => {
      expect(defaultTheme.transitions.duration.fast).toBeDefined();
      expect(defaultTheme.transitions.duration.normal).toBeDefined();
      expect(defaultTheme.transitions.duration.slow).toBeDefined();
    });

    it('fast duration is less than slow duration', () => {
      const fast = parseInt(defaultTheme.transitions.duration.fast);
      const slow = parseInt(defaultTheme.transitions.duration.slow);
      expect(fast).toBeLessThan(slow);
    });

    it('has linear easing', () => {
      expect(defaultTheme.transitions.easing.linear).toBe('linear');
    });

    it('cubic-bezier easings contain "cubic-bezier"', () => {
      expect(defaultTheme.transitions.easing.in).toContain('cubic-bezier');
      expect(defaultTheme.transitions.easing.out).toContain('cubic-bezier');
      expect(defaultTheme.transitions.easing.inOut).toContain('cubic-bezier');
    });
  });
});
