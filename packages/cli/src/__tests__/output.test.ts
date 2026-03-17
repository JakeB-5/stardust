/**
 * @stardust/cli - output.test.ts
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { Output } from '../output.js';

// Build a mock stream that captures written strings
function makeStream() {
  const chunks: string[] = [];
  const stream = {
    write: (s: string) => { chunks.push(s); return true; },
  } as unknown as NodeJS.WriteStream;
  return { chunks, stream };
}

describe('Output', () => {
  let out: Output;
  let stdout: ReturnType<typeof makeStream>;
  let stderr: ReturnType<typeof makeStream>;

  beforeEach(() => {
    stdout = makeStream();
    stderr = makeStream();
    out = new Output({ stdout: stdout.stream, stderr: stderr.stream, noColor: true });
  });

  describe('constructor options', () => {
    it('creates Output with default settings', () => {
      const o = new Output({ stdout: stdout.stream, stderr: stderr.stream });
      expect(o).toBeDefined();
    });

    it('accepts verbose flag', () => {
      const o = new Output({ stdout: stdout.stream, stderr: stderr.stream, verbose: true, noColor: true });
      o.debug('a debug message');
      expect(stdout.chunks.join('')).toContain('a debug message');
    });

    it('accepts quiet flag', () => {
      const o = new Output({ stdout: stdout.stream, stderr: stderr.stream, quiet: true });
      o.log('should not appear');
      expect(stdout.chunks.join('')).toBe('');
    });
  });

  describe('configure()', () => {
    it('updates verbose at runtime', () => {
      out.configure({ verbose: true });
      out.debug('now visible');
      expect(stdout.chunks.join('')).toContain('now visible');
    });

    it('updates quiet at runtime', () => {
      out.configure({ quiet: true });
      out.log('suppressed');
      expect(stdout.chunks.join('')).toBe('');
    });

    it('returns this for chaining', () => {
      expect(out.configure({})).toBe(out);
    });
  });

  describe('log()', () => {
    it('writes message to stdout', () => {
      out.log('hello world');
      expect(stdout.chunks.join('')).toContain('hello world');
    });

    it('is suppressed in quiet mode', () => {
      out.configure({ quiet: true });
      out.log('silent');
      expect(stdout.chunks.join('')).toBe('');
    });

    it('supports printf-style interpolation %s', () => {
      out.log('hello %s', 'world');
      expect(stdout.chunks.join('')).toContain('hello world');
    });

    it('supports %d interpolation', () => {
      out.log('count %d', 42);
      expect(stdout.chunks.join('')).toContain('count 42');
    });

    it('appends newline', () => {
      out.log('test');
      expect(stdout.chunks.join('')).toMatch(/test\n/);
    });
  });

  describe('info()', () => {
    it('writes info message to stdout', () => {
      out.info('server started');
      expect(stdout.chunks.join('')).toContain('server started');
    });

    it('includes info prefix', () => {
      out.info('something');
      expect(stdout.chunks.join('')).toContain('info');
    });

    it('is suppressed in quiet mode', () => {
      out.configure({ quiet: true });
      out.info('silent');
      expect(stdout.chunks.join('')).toBe('');
    });
  });

  describe('success()', () => {
    it('writes success message to stdout', () => {
      out.success('build complete');
      expect(stdout.chunks.join('')).toContain('build complete');
    });

    it('includes checkmark prefix', () => {
      out.success('done');
      expect(stdout.chunks.join('')).toContain('✓');
    });

    it('is suppressed in quiet mode', () => {
      out.configure({ quiet: true });
      out.success('silent');
      expect(stdout.chunks.join('')).toBe('');
    });
  });

  describe('warn()', () => {
    it('writes warning to stderr', () => {
      out.warn('low disk space');
      expect(stderr.chunks.join('')).toContain('low disk space');
    });

    it('includes warn prefix', () => {
      out.warn('something');
      expect(stderr.chunks.join('')).toContain('warn');
    });

    it('is NOT suppressed in quiet mode', () => {
      out.configure({ quiet: true });
      out.warn('important warning');
      expect(stderr.chunks.join('')).toContain('important warning');
    });
  });

  describe('error()', () => {
    it('writes error message to stderr', () => {
      out.error('fatal error');
      expect(stderr.chunks.join('')).toContain('fatal error');
    });

    it('includes error prefix', () => {
      out.error('oops');
      expect(stderr.chunks.join('')).toContain('error');
    });

    it('is NOT suppressed in quiet mode', () => {
      out.configure({ quiet: true });
      out.error('critical');
      expect(stderr.chunks.join('')).toContain('critical');
    });
  });

  describe('debug()', () => {
    it('is hidden when not verbose', () => {
      out.debug('internal trace');
      expect(stdout.chunks.join('')).toBe('');
    });

    it('is shown when verbose=true', () => {
      out.configure({ verbose: true });
      out.debug('internal trace');
      expect(stdout.chunks.join('')).toContain('internal trace');
    });

    it('includes debug prefix', () => {
      out.configure({ verbose: true });
      out.debug('trace');
      expect(stdout.chunks.join('')).toContain('debug');
    });
  });

  describe('blank()', () => {
    it('writes a newline to stdout', () => {
      out.blank();
      expect(stdout.chunks.join('')).toBe('\n');
    });

    it('is suppressed in quiet mode', () => {
      out.configure({ quiet: true });
      out.blank();
      expect(stdout.chunks.join('')).toBe('');
    });
  });

  describe('table()', () => {
    it('renders object array as table', () => {
      out.table([
        { name: 'Alice', age: 30 },
        { name: 'Bob', age: 25 },
      ]);
      const output = stdout.chunks.join('');
      expect(output).toContain('Alice');
      expect(output).toContain('Bob');
    });

    it('renders array-of-arrays', () => {
      out.table([['a', 'b'], ['c', 'd']], { headers: ['Col1', 'Col2'] });
      const output = stdout.chunks.join('');
      expect(output).toContain('Col1');
      expect(output).toContain('a');
    });

    it('does nothing for empty data', () => {
      out.table([]);
      expect(stdout.chunks.join('')).toBe('');
    });

    it('is suppressed in quiet mode', () => {
      out.configure({ quiet: true });
      out.table([{ x: 1 }]);
      expect(stdout.chunks.join('')).toBe('');
    });

    it('includes border characters by default', () => {
      out.table([{ a: '1' }]);
      const output = stdout.chunks.join('');
      expect(output).toContain('|');
    });

    it('aligns columns right when specified', () => {
      out.table([['100', '5']], { align: ['right', 'right'] });
      const output = stdout.chunks.join('');
      expect(output).toContain('100');
    });
  });

  describe('list()', () => {
    it('renders a bulleted list', () => {
      out.list(['apple', 'banana', 'cherry']);
      const output = stdout.chunks.join('');
      expect(output).toContain('apple');
      expect(output).toContain('banana');
      expect(output).toContain('cherry');
    });

    it('uses bullet character', () => {
      out.list(['item']);
      expect(stdout.chunks.join('')).toContain('•');
    });

    it('supports custom bullet', () => {
      out.list(['item'], { bullet: '-' });
      expect(stdout.chunks.join('')).toContain('-');
    });

    it('is suppressed in quiet mode', () => {
      out.configure({ quiet: true });
      out.list(['x']);
      expect(stdout.chunks.join('')).toBe('');
    });
  });

  describe('tree()', () => {
    it('renders tree structure', () => {
      out.tree({
        label: 'root',
        children: [
          { label: 'child1' },
          { label: 'child2', children: [{ label: 'grandchild' }] },
        ],
      });
      const output = stdout.chunks.join('');
      expect(output).toContain('root');
      expect(output).toContain('child1');
      expect(output).toContain('grandchild');
    });

    it('is suppressed in quiet mode', () => {
      out.configure({ quiet: true });
      out.tree({ label: 'root' });
      expect(stdout.chunks.join('')).toBe('');
    });
  });

  describe('json()', () => {
    it('renders pretty JSON by default', () => {
      out.json({ key: 'value', num: 42 });
      const output = stdout.chunks.join('');
      expect(output).toContain('"key"');
      expect(output).toContain('"value"');
    });

    it('renders compact JSON when pretty=false', () => {
      out.json({ a: 1 }, false);
      const output = stdout.chunks.join('');
      expect(output).toContain('{"a":1}');
    });

    it('is suppressed in quiet mode', () => {
      out.configure({ quiet: true });
      out.json({ a: 1 });
      expect(stdout.chunks.join('')).toBe('');
    });
  });

  describe('progress()', () => {
    it('writes progress bar to stdout', () => {
      out.progress(5, 10);
      expect(stdout.chunks.join('')).toContain('5/10');
    });

    it('shows percentage', () => {
      out.progress(50, 100);
      expect(stdout.chunks.join('')).toContain('50%');
    });

    it('writes newline when complete', () => {
      out.progress(10, 10);
      const output = stdout.chunks.join('');
      expect(output).toContain('\n');
    });

    it('shows label when provided', () => {
      out.progress(1, 10, { label: 'Uploading' });
      expect(stdout.chunks.join('')).toContain('Uploading');
    });

    it('clamps progress at 100%', () => {
      out.progress(200, 100);
      expect(stdout.chunks.join('')).toContain('100%');
    });

    it('is suppressed in quiet mode', () => {
      out.configure({ quiet: true });
      out.progress(5, 10);
      expect(stdout.chunks.join('')).toBe('');
    });
  });

  describe('spinner()', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('returns a spinner handle', () => {
      vi.useFakeTimers();
      const handle = out.spinner('Loading...');
      expect(handle).toHaveProperty('succeed');
      expect(handle).toHaveProperty('fail');
      expect(handle).toHaveProperty('stop');
      expect(handle).toHaveProperty('update');
      handle.stop();
    });

    it('succeed() writes success icon', () => {
      vi.useFakeTimers();
      const handle = out.spinner('Working');
      handle.succeed('Done!');
      const output = stdout.chunks.join('');
      expect(output).toContain('✓');
      expect(output).toContain('Done!');
    });

    it('fail() writes failure icon', () => {
      vi.useFakeTimers();
      const handle = out.spinner('Working');
      handle.fail('Failed!');
      const output = stdout.chunks.join('');
      expect(output).toContain('✗');
      expect(output).toContain('Failed!');
    });

    it('update() changes the message', () => {
      vi.useFakeTimers();
      const handle = out.spinner('Initial');
      handle.update('Updated message');
      handle.succeed();
      const output = stdout.chunks.join('');
      expect(output).toContain('Updated message');
    });
  });
});
