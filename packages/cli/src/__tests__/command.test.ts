/**
 * @stardust/cli - command.test.ts
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Command } from '../command.js';

describe('Command', () => {
  let cmd: Command;

  beforeEach(() => {
    cmd = new Command('build', { description: 'Build the project' });
  });

  describe('constructor', () => {
    it('sets name from constructor', () => {
      expect(cmd.name).toBe('build');
    });

    it('sets description from config', () => {
      expect(cmd.description).toBe('Build the project');
    });

    it('defaults to empty description', () => {
      const c = new Command('test');
      expect(c.description).toBe('');
    });

    it('sets aliases from config', () => {
      const c = new Command('install', { aliases: ['i', 'add'] });
      expect(c.aliases).toContain('i');
      expect(c.aliases).toContain('add');
    });

    it('sets action from config', () => {
      const handler = vi.fn();
      const c = new Command('run', { action: handler });
      expect(c.actionHandler).toBe(handler);
    });
  });

  describe('describe()', () => {
    it('sets description fluently', () => {
      cmd.describe('Updated description');
      expect(cmd.description).toBe('Updated description');
    });

    it('returns this for chaining', () => {
      const result = cmd.describe('hello');
      expect(result).toBe(cmd);
    });
  });

  describe('alias()', () => {
    it('adds an alias', () => {
      cmd.alias('b');
      expect(cmd.aliases).toContain('b');
    });

    it('does not add duplicate aliases', () => {
      cmd.alias('b');
      cmd.alias('b');
      expect(cmd.aliases.filter((a) => a === 'b').length).toBe(1);
    });

    it('returns this for chaining', () => {
      expect(cmd.alias('x')).toBe(cmd);
    });

    it('can chain multiple aliases', () => {
      cmd.alias('a').alias('b').alias('c');
      expect(cmd.aliases).toEqual(['a', 'b', 'c']);
    });
  });

  describe('argument()', () => {
    it('adds a required argument', () => {
      cmd.argument('<source>');
      const defs = cmd.argumentDefs;
      expect(defs).toHaveLength(1);
      expect(defs[0]!.displayName).toBe('source');
      expect(defs[0]!.config.required).toBe(true);
    });

    it('adds an optional argument', () => {
      cmd.argument('[dest]');
      const defs = cmd.argumentDefs;
      expect(defs[0]!.config.required).toBe(false);
    });

    it('adds a variadic argument', () => {
      cmd.argument('<files...>');
      const defs = cmd.argumentDefs;
      expect(defs[0]!.config.variadic).toBe(true);
    });

    it('throws when adding argument after variadic', () => {
      cmd.argument('<files...>');
      expect(() => cmd.argument('<extra>')).toThrow();
    });

    it('returns this for chaining', () => {
      expect(cmd.argument('<src>')).toBe(cmd);
    });

    it('applies default value from config', () => {
      cmd.argument('[dest]', { default: '.' });
      expect(cmd.argumentDefs[0]!.config.default).toBe('.');
    });
  });

  describe('option()', () => {
    it('adds a boolean flag', () => {
      cmd.option('--verbose, -v');
      const defs = cmd.optionDefs;
      expect(defs).toHaveLength(1);
      expect(defs[0]!.long).toBe('verbose');
    });

    it('adds a value option', () => {
      cmd.option('--output, -o <dir>');
      const defs = cmd.optionDefs;
      expect(defs[0]!.takesValue).toBe(true);
    });

    it('returns this for chaining', () => {
      expect(cmd.option('--dry-run')).toBe(cmd);
    });

    it('can add multiple options', () => {
      cmd.option('--verbose').option('--output <dir>').option('--count <n>');
      expect(cmd.optionDefs).toHaveLength(3);
    });
  });

  describe('action()', () => {
    it('registers an action handler', () => {
      const handler = vi.fn();
      cmd.action(handler);
      expect(cmd.actionHandler).toBe(handler);
    });

    it('returns this for chaining', () => {
      expect(cmd.action(vi.fn())).toBe(cmd);
    });

    it('replaces previous action handler', () => {
      const h1 = vi.fn();
      const h2 = vi.fn();
      cmd.action(h1).action(h2);
      expect(cmd.actionHandler).toBe(h2);
    });
  });

  describe('example()', () => {
    it('adds an example', () => {
      cmd.example('$ build src/');
      expect(cmd.examples).toContain('$ build src/');
    });

    it('can add multiple examples', () => {
      cmd.example('ex1').example('ex2');
      expect(cmd.examples).toHaveLength(2);
    });

    it('returns this for chaining', () => {
      expect(cmd.example('test')).toBe(cmd);
    });
  });

  describe('subcommand()', () => {
    it('creates and registers a subcommand', () => {
      const sub = cmd.subcommand('compile');
      expect(sub).toBeInstanceOf(Command);
      expect(sub.name).toBe('compile');
    });

    it('findSubcommand returns the subcommand', () => {
      cmd.subcommand('compile');
      expect(cmd.findSubcommand('compile')).toBeDefined();
    });

    it('returns undefined for unknown subcommand', () => {
      expect(cmd.findSubcommand('nonexistent')).toBeUndefined();
    });

    it('registers subcommand aliases', () => {
      cmd.subcommand('compile', { aliases: ['c'] });
      expect(cmd.findSubcommand('c')).toBeDefined();
    });

    it('subcommands getter de-duplicates aliases', () => {
      cmd.subcommand('compile', { aliases: ['c'] });
      const subs = cmd.subcommands;
      expect(subs).toHaveLength(1);
      expect(subs[0]!.name).toBe('compile');
    });
  });

  describe('addSubcommand()', () => {
    it('registers an existing Command as a subcommand', () => {
      const sub = new Command('watch');
      cmd.addSubcommand(sub);
      expect(cmd.findSubcommand('watch')).toBe(sub);
    });

    it('returns this for chaining', () => {
      expect(cmd.addSubcommand(new Command('x'))).toBe(cmd);
    });
  });

  describe('execute()', () => {
    it('calls action handler with parsed args', async () => {
      const handler = vi.fn();
      cmd.argument('<src>').action(handler);
      await cmd.execute(['myfile.ts'], { appName: 'test', appVersion: '1.0', verbose: false, quiet: false, noColor: false });
      expect(handler).toHaveBeenCalledOnce();
      const ctx = handler.mock.calls[0]![0];
      expect(ctx.args['src']).toBe('myfile.ts');
    });

    it('passes options to action handler', async () => {
      const handler = vi.fn();
      cmd.option('--verbose').action(handler);
      await cmd.execute(['--verbose'], { appName: 'test', appVersion: '1.0', verbose: false, quiet: false, noColor: false });
      const ctx = handler.mock.calls[0]![0];
      expect(ctx.options['verbose']).toBe(true);
    });

    it('delegates to subcommand when first arg matches', async () => {
      const handler = vi.fn();
      const sub = cmd.subcommand('compile');
      sub.action(handler);
      await cmd.execute(['compile'], { appName: 'test', appVersion: '1.0', verbose: false, quiet: false, noColor: false });
      expect(handler).toHaveBeenCalledOnce();
    });

    it('throws when required argument is missing', async () => {
      cmd.argument('<src>');
      await expect(
        cmd.execute([], { appName: 'test', appVersion: '1.0', verbose: false, quiet: false, noColor: false }),
      ).rejects.toThrow('Missing required argument');
    });

    it('uses default value for optional missing argument', async () => {
      const handler = vi.fn();
      cmd.argument('[dest]', { default: './dist' }).action(handler);
      await cmd.execute([], { appName: 'test', appVersion: '1.0', verbose: false, quiet: false, noColor: false });
      const ctx = handler.mock.calls[0]![0];
      expect(ctx.args['dest']).toBe('./dist');
    });

    it('collects variadic arguments into array', async () => {
      const handler = vi.fn();
      cmd.argument('<files...>').action(handler);
      await cmd.execute(['a.ts', 'b.ts', 'c.ts'], { appName: 'test', appVersion: '1.0', verbose: false, quiet: false, noColor: false });
      const ctx = handler.mock.calls[0]![0];
      expect(ctx.args['files']).toEqual(['a.ts', 'b.ts', 'c.ts']);
    });

    it('does nothing when no action is registered', async () => {
      await expect(
        cmd.execute([], { appName: 'test', appVersion: '1.0', verbose: false, quiet: false, noColor: false }),
      ).resolves.toBeUndefined();
    });
  });

  describe('toInfo()', () => {
    it('includes name and description', () => {
      const info = cmd.toInfo('mytool');
      expect(info.name).toBe('build');
      expect(info.description).toBe('Build the project');
    });

    it('builds usage string with app name', () => {
      const info = cmd.toInfo('mytool');
      expect(info.usage).toContain('mytool');
      expect(info.usage).toContain('build');
    });

    it('includes arguments in usage', () => {
      cmd.argument('<src>');
      const info = cmd.toInfo('mytool');
      expect(info.usage).toContain('<src>');
    });

    it('includes [options] in usage when options are defined', () => {
      cmd.option('--verbose');
      const info = cmd.toInfo('mytool');
      expect(info.usage).toContain('[options]');
    });

    it('includes subcommand info', () => {
      cmd.subcommand('compile', { description: 'Compile files' });
      const info = cmd.toInfo('mytool');
      expect(info.subcommands).toHaveLength(1);
      expect(info.subcommands[0]!.name).toBe('compile');
    });

    it('includes examples', () => {
      cmd.example('$ mytool build src/');
      const info = cmd.toInfo('mytool');
      expect(info.examples).toContain('$ mytool build src/');
    });

    it('includes aliases', () => {
      cmd.alias('b');
      const info = cmd.toInfo('mytool');
      expect(info.aliases).toContain('b');
    });
  });
});
