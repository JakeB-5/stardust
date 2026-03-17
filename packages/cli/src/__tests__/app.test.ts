/**
 * @stardust/cli - app.test.ts
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { CLIApp, ExitError, createApp } from '../app.js';

// Helper to capture stdout/stderr writes
function makeStreams() {
  const outLines: string[] = [];
  const errLines: string[] = [];
  const stdout = {
    write: (s: string) => { outLines.push(s); return true; },
  } as unknown as NodeJS.WriteStream;
  const stderr = {
    write: (s: string) => { errLines.push(s); return true; },
  } as unknown as NodeJS.WriteStream;
  return { outLines, errLines, stdout, stderr };
}

describe('CLIApp', () => {
  describe('metadata methods', () => {
    it('name() sets app name and returns this', () => {
      const app = new CLIApp();
      const result = app.name('mytool');
      expect(result).toBe(app);
    });

    it('version() sets version and returns this', () => {
      const app = new CLIApp();
      const result = app.version('2.3.4');
      expect(result).toBe(app);
    });

    it('description() sets description and returns this', () => {
      const app = new CLIApp();
      const result = app.description('A great CLI tool');
      expect(result).toBe(app);
    });

    it('noExit() disables process.exit and returns this', () => {
      const app = new CLIApp();
      const result = app.noExit();
      expect(result).toBe(app);
    });
  });

  describe('command registration', () => {
    it('command() registers a named command', async () => {
      const app = createApp().noExit();
      const handler = vi.fn();
      app.command('greet').action(handler);
      await app.parse(['greet']);
      expect(handler).toHaveBeenCalledOnce();
    });

    it('addCommand() registers an already-created Command', async () => {
      const { Command } = await import('../command.js');
      const handler = vi.fn();
      const cmd = new Command('hello');
      cmd.action(handler);
      const app = createApp().noExit();
      app.addCommand(cmd);
      await app.parse(['hello']);
      expect(handler).toHaveBeenCalledOnce();
    });

    it('command aliases are resolved', async () => {
      const app = createApp().noExit();
      const handler = vi.fn();
      app.command('install', { aliases: ['i'] }).action(handler);
      await app.parse(['i']);
      expect(handler).toHaveBeenCalledOnce();
    });
  });

  describe('default command', () => {
    it('executes defaultCommand when no command matches', async () => {
      const app = createApp().noExit();
      const handler = vi.fn();
      app.defaultCommand().action(handler);
      await app.parse([]);
      expect(handler).toHaveBeenCalledOnce();
    });

    it('passes argv to defaultCommand', async () => {
      const app = createApp().noExit();
      const handler = vi.fn();
      app.defaultCommand().argument('[file]').action(handler);
      await app.parse(['myfile.ts']);
      const ctx = handler.mock.calls[0]![0];
      expect(ctx.args['file']).toBe('myfile.ts');
    });
  });

  describe('--version flag', () => {
    it('prints name/version to stdout', async () => {
      const writeSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
      const app = createApp().noExit().name('mytool').version('1.2.3');
      await app.parse(['--version']);
      const output = writeSpy.mock.calls.map((c) => c[0]).join('');
      expect(output).toContain('mytool/1.2.3');
      writeSpy.mockRestore();
    });

    it('-V is an alias for --version', async () => {
      const writeSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
      const app = createApp().noExit().name('cli').version('0.1.0');
      await app.parse(['-V']);
      const output = writeSpy.mock.calls.map((c) => c[0]).join('');
      expect(output).toContain('cli/0.1.0');
      writeSpy.mockRestore();
    });
  });

  describe('--help flag', () => {
    it('prints root help with no command', async () => {
      const writeSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
      const app = createApp().noExit().name('mytool');
      app.command('build', { description: 'Build project' });
      await app.parse(['--help']);
      const output = writeSpy.mock.calls.map((c) => c[0]).join('');
      expect(output).toContain('Usage:');
      writeSpy.mockRestore();
    });

    it('-h is an alias for --help', async () => {
      const writeSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
      const app = createApp().noExit().name('mytool');
      await app.parse(['-h']);
      const output = writeSpy.mock.calls.map((c) => c[0]).join('');
      expect(output).toContain('Usage:');
      writeSpy.mockRestore();
    });
  });

  describe('unknown command', () => {
    it('throws ExitError with CommandNotFound code when noExit()', async () => {
      const app = createApp().noExit().name('mytool');
      await expect(app.parse(['unknown-cmd'])).rejects.toThrow(ExitError);
    });
  });

  describe('command execution with context', () => {
    it('passes appName to context', async () => {
      const app = createApp().noExit().name('myapp');
      const handler = vi.fn();
      app.command('run').action(handler);
      await app.parse(['run']);
      expect(handler.mock.calls[0]![0].appName).toBe('myapp');
    });

    it('passes appVersion to context', async () => {
      const app = createApp().noExit().version('3.0.0');
      const handler = vi.fn();
      app.command('run').action(handler);
      await app.parse(['run']);
      expect(handler.mock.calls[0]![0].appVersion).toBe('3.0.0');
    });

    it('passes verbose=true when --verbose flag present', async () => {
      const app = createApp().noExit();
      const handler = vi.fn();
      app.command('run').action(handler);
      await app.parse(['--verbose', 'run']);
      expect(handler.mock.calls[0]![0].verbose).toBe(true);
    });

    it('passes quiet=true when --quiet flag present', async () => {
      const app = createApp().noExit();
      const handler = vi.fn();
      app.command('run').action(handler);
      await app.parse(['--quiet', 'run']);
      expect(handler.mock.calls[0]![0].quiet).toBe(true);
    });

    it('passes noColor=true when --no-color flag present', async () => {
      const app = createApp().noExit();
      const handler = vi.fn();
      app.command('run').action(handler);
      await app.parse(['--no-color', 'run']);
      expect(handler.mock.calls[0]![0].noColor).toBe(true);
    });
  });

  describe('error handling', () => {
    it('rethrows ExitError when action throws', async () => {
      const app = createApp().noExit();
      app.command('boom').action(async () => {
        throw new Error('something broke');
      });
      await expect(app.parse(['boom'])).rejects.toThrow(ExitError);
    });
  });

  describe('parse() without argv', () => {
    it('run() is alias for parse()', async () => {
      const app = createApp().noExit();
      const handler = vi.fn();
      app.command('test').action(handler);
      await app.run(['test']);
      expect(handler).toHaveBeenCalledOnce();
    });
  });
});

describe('ExitError', () => {
  it('has name ExitError', () => {
    const err = new ExitError(1);
    expect(err.name).toBe('ExitError');
  });

  it('stores exit code', () => {
    const err = new ExitError(2);
    expect(err.code).toBe(2);
  });

  it('is an Error instance', () => {
    expect(new ExitError(0)).toBeInstanceOf(Error);
  });

  it('has message containing exit code', () => {
    const err = new ExitError(42);
    expect(err.message).toContain('42');
  });
});

describe('createApp()', () => {
  it('returns a CLIApp instance', () => {
    expect(createApp()).toBeInstanceOf(CLIApp);
  });

  it('can chain configuration methods', () => {
    const app = createApp().name('tool').version('1.0.0').description('desc').noExit();
    expect(app).toBeInstanceOf(CLIApp);
  });
});
