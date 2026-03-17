/**
 * Tests for TemplateEngine
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { TemplateEngine, TemplateError } from '../template.js';

describe('TemplateEngine', () => {
  let engine: TemplateEngine;

  beforeEach(() => {
    engine = new TemplateEngine();
  });

  // ---------------------------------------------------------------------------
  // Basic variable interpolation
  // ---------------------------------------------------------------------------

  describe('variable interpolation', () => {
    it('replaces {{variable}} with string value', () => {
      expect(engine.renderString('Hello, {{name}}!', { name: 'Alice' }))
        .toBe('Hello, Alice!');
    });

    it('HTML-escapes output by default', () => {
      expect(engine.renderString('{{content}}', { content: '<script>alert(1)</script>' }))
        .toBe('&lt;script&gt;alert(1)&lt;&#x2F;script&gt;');
    });

    it('renders {{{raw}}} without escaping', () => {
      expect(engine.renderString('{{{content}}}', { content: '<b>bold</b>' }))
        .toBe('<b>bold</b>');
    });

    it('resolves dot-path variables', () => {
      expect(engine.renderString('{{user.name}}', { user: { name: 'Bob' } }))
        .toBe('Bob');
    });

    it('renders empty string for undefined variable', () => {
      expect(engine.renderString('{{missing}}', {})).toBe('');
    });

    it('renders empty string for null variable', () => {
      expect(engine.renderString('{{val}}', { val: null })).toBe('');
    });

    it('renders number values', () => {
      expect(engine.renderString('Count: {{count}}', { count: 42 })).toBe('Count: 42');
    });

    it('renders boolean true', () => {
      expect(engine.renderString('{{flag}}', { flag: true })).toBe('true');
    });
  });

  // ---------------------------------------------------------------------------
  // Comments
  // ---------------------------------------------------------------------------

  describe('comments', () => {
    it('strips {{! comment }} from output', () => {
      expect(engine.renderString('Hello{{! this is a comment }} World')).toBe('Hello World');
    });
  });

  // ---------------------------------------------------------------------------
  // Conditionals
  // ---------------------------------------------------------------------------

  describe('{{#if}} blocks', () => {
    it('renders body when condition is truthy', () => {
      const tpl = '{{#if show}}visible{{/if}}';
      expect(engine.renderString(tpl, { show: true })).toBe('visible');
    });

    it('does not render body when condition is falsy', () => {
      const tpl = '{{#if show}}visible{{/if}}';
      expect(engine.renderString(tpl, { show: false })).toBe('');
    });

    it('renders else branch on falsy condition', () => {
      const tpl = '{{#if show}}yes{{else}}no{{/if}}';
      expect(engine.renderString(tpl, { show: false })).toBe('no');
    });

    it('treats empty array as falsy', () => {
      const tpl = '{{#if items}}has items{{else}}empty{{/if}}';
      expect(engine.renderString(tpl, { items: [] })).toBe('empty');
    });

    it('treats non-empty array as truthy', () => {
      const tpl = '{{#if items}}has items{{/if}}';
      expect(engine.renderString(tpl, { items: [1] })).toBe('has items');
    });

    it('treats empty string as falsy', () => {
      const tpl = '{{#if str}}yes{{else}}no{{/if}}';
      expect(engine.renderString(tpl, { str: '' })).toBe('no');
    });

    it('supports dot-path condition', () => {
      const tpl = '{{#if user.active}}active{{/if}}';
      expect(engine.renderString(tpl, { user: { active: true } })).toBe('active');
    });
  });

  describe('{{#unless}} blocks', () => {
    it('renders body when condition is falsy', () => {
      const tpl = '{{#unless hidden}}shown{{/unless}}';
      expect(engine.renderString(tpl, { hidden: false })).toBe('shown');
    });

    it('does not render body when condition is truthy', () => {
      const tpl = '{{#unless hidden}}shown{{/unless}}';
      expect(engine.renderString(tpl, { hidden: true })).toBe('');
    });
  });

  // ---------------------------------------------------------------------------
  // Loops
  // ---------------------------------------------------------------------------

  describe('{{#each}} blocks', () => {
    it('iterates over an array', () => {
      const tpl = '{{#each items}}{{this}} {{/each}}';
      expect(engine.renderString(tpl, { items: ['a', 'b', 'c'] })).toBe('a b c ');
    });

    it('provides @index for current index', () => {
      const tpl = '{{#each items}}{{@index}}:{{this}} {{/each}}';
      expect(engine.renderString(tpl, { items: ['x', 'y'] })).toBe('0:x 1:y ');
    });

    it('provides @first flag', () => {
      const tpl = '{{#each items}}{{#if @first}}[first]{{/if}}{{this}} {{/each}}';
      expect(engine.renderString(tpl, { items: ['a', 'b'] })).toBe('[first]a b ');
    });

    it('provides @last flag', () => {
      const tpl = '{{#each items}}{{this}}{{#if @last}}!{{/if}} {{/each}}';
      expect(engine.renderString(tpl, { items: ['a', 'b'] })).toBe('a b! ');
    });

    it('accesses object properties within each', () => {
      const tpl = '{{#each users}}{{name}} {{/each}}';
      expect(
        engine.renderString(tpl, { users: [{ name: 'Alice' }, { name: 'Bob' }] })
      ).toBe('Alice Bob ');
    });

    it('renders nothing for empty array', () => {
      const tpl = '{{#each items}}x{{/each}}';
      expect(engine.renderString(tpl, { items: [] })).toBe('');
    });

    it('renders nothing when value is not an array', () => {
      const tpl = '{{#each items}}x{{/each}}';
      expect(engine.renderString(tpl, { items: null })).toBe('');
    });
  });

  // ---------------------------------------------------------------------------
  // Partials
  // ---------------------------------------------------------------------------

  describe('partials', () => {
    it('renders a registered partial', () => {
      engine.registerPartial('greeting', 'Hello, {{name}}!');
      expect(engine.renderString('{{> greeting}}', { name: 'Alice' })).toBe('Hello, Alice!');
    });

    it('renders nothing for unregistered partial', () => {
      expect(engine.renderString('{{> missing}}')).toBe('');
    });

    it('hasPartial() reflects registration status', () => {
      engine.registerPartial('footer', 'footer text');
      expect(engine.hasPartial('footer')).toBe(true);
      expect(engine.hasPartial('nope')).toBe(false);
    });

    it('removePartial() removes a partial', () => {
      engine.registerPartial('p', 'text');
      engine.removePartial('p');
      expect(engine.hasPartial('p')).toBe(false);
    });

    it('registerPartials() registers multiple at once', () => {
      engine.registerPartials({ a: 'AAA', b: 'BBB' });
      expect(engine.renderString('{{> a}}{{> b}}')).toBe('AAABBB');
    });
  });

  // ---------------------------------------------------------------------------
  // Layout
  // ---------------------------------------------------------------------------

  describe('layout', () => {
    it('wraps rendered output in layout', () => {
      engine.setLayout('<html>{{content}}</html>');
      expect(engine.renderString('<p>body</p>')).toBe('<html><p>body</p></html>');
    });

    it('allows custom content variable name', () => {
      engine.setLayout('<wrap>{{body}}</wrap>', 'body');
      expect(engine.renderString('inner')).toBe('<wrap>inner</wrap>');
    });

    it('clearLayout() removes the layout', () => {
      engine.setLayout('<html>{{content}}</html>');
      engine.clearLayout();
      expect(engine.renderString('inner')).toBe('inner');
    });
  });

  // ---------------------------------------------------------------------------
  // Caching
  // ---------------------------------------------------------------------------

  describe('template caching', () => {
    it('caches compiled templates', () => {
      const tpl1 = engine.compile('{{name}}');
      const tpl2 = engine.compile('{{name}}');
      expect(tpl1).toBe(tpl2); // same object reference
    });

    it('clearCache() empties the cache', () => {
      engine.compile('{{a}}');
      engine.compile('{{b}}');
      engine.clearCache();
      expect(engine.cacheSize).toBe(0);
    });

    it('cacheSize reflects number of cached templates', () => {
      engine.compile('{{a}}');
      engine.compile('{{b}}');
      expect(engine.cacheSize).toBe(2);
    });
  });

  // ---------------------------------------------------------------------------
  // compile() + render() separately
  // ---------------------------------------------------------------------------

  describe('compile() and render()', () => {
    it('compiles once and renders multiple times', () => {
      const compiled = engine.compile('Hi {{name}}');
      expect(engine.render(compiled, { name: 'Alice' })).toBe('Hi Alice');
      expect(engine.render(compiled, { name: 'Bob' })).toBe('Hi Bob');
    });
  });

  // ---------------------------------------------------------------------------
  // Edge cases
  // ---------------------------------------------------------------------------

  describe('edge cases', () => {
    it('renders a template with no tags as-is', () => {
      expect(engine.renderString('Hello World')).toBe('Hello World');
    });

    it('handles nested conditionals', () => {
      const tpl = '{{#if a}}{{#if b}}both{{/if}}{{/if}}';
      expect(engine.renderString(tpl, { a: true, b: true })).toBe('both');
      expect(engine.renderString(tpl, { a: true, b: false })).toBe('');
    });

    it('handles nested each with outer context access', () => {
      const tpl = '{{#each items}}{{prefix}}:{{this}} {{/each}}';
      expect(engine.renderString(tpl, { prefix: 'x', items: ['a', 'b'] }))
        .toBe('x:a x:b ');
    });

    it('renders zero as a value (not falsy suppression)', () => {
      expect(engine.renderString('{{count}}', { count: 0 })).toBe('0');
    });
  });
});
