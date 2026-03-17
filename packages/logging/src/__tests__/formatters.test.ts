/**
 * Tests for all formatter implementations
 */

import { describe, it, expect } from 'vitest';
import { JsonFormatter } from '../formatters/json.js';
import { TextFormatter } from '../formatters/text.js';
import { CompactFormatter } from '../formatters/compact.js';
import { LogLevel, type LogEntry } from '../types.js';

function makeEntry(overrides: Partial<LogEntry> = {}): LogEntry {
  return {
    timestamp: '2024-01-15T10:30:00.000Z',
    level: LogLevel.Info,
    levelName: 'info',
    message: 'test message',
    name: 'app',
    pid: 1234,
    hostname: 'myhost',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// JsonFormatter
// ---------------------------------------------------------------------------

describe('JsonFormatter', () => {
  it('produces valid JSON', () => {
    const f = new JsonFormatter();
    const entry = makeEntry();
    const output = f.format(entry);
    expect(() => JSON.parse(output)).not.toThrow();
  });

  it('includes required fields', () => {
    const f = new JsonFormatter();
    const parsed = JSON.parse(f.format(makeEntry()));
    expect(parsed.timestamp).toBe('2024-01-15T10:30:00.000Z');
    expect(parsed.level).toBe('info');
    expect(parsed.name).toBe('app');
    expect(parsed.message).toBe('test message');
    expect(parsed.pid).toBe(1234);
    expect(parsed.hostname).toBe('myhost');
  });

  it('pretty-prints when option is set', () => {
    const f = new JsonFormatter({ pretty: true, indent: 2 });
    const output = f.format(makeEntry());
    expect(output).toContain('\n');
    expect(output).toContain('  ');
  });

  it('does not pretty-print by default', () => {
    const f = new JsonFormatter();
    const output = f.format(makeEntry());
    expect(output).not.toContain('\n');
  });

  it('serializes Error objects in data', () => {
    const f = new JsonFormatter();
    const err = new Error('something failed');
    const entry = makeEntry({ data: { err } });
    const parsed = JSON.parse(f.format(entry));
    expect(parsed.err).toBeDefined();
    expect(parsed.err.message).toBe('something failed');
    expect(parsed.err.type).toBe('Error');
  });

  it('includes bindings in output', () => {
    const f = new JsonFormatter();
    const entry = makeEntry({ bindings: { module: 'auth', version: 2 } });
    const parsed = JSON.parse(f.format(entry));
    expect(parsed.module).toBe('auth');
    expect(parsed.version).toBe(2);
  });

  it('serializes data fields at top level', () => {
    const f = new JsonFormatter();
    const entry = makeEntry({ data: { userId: 99, action: 'login' } });
    const parsed = JSON.parse(f.format(entry));
    expect(parsed.userId).toBe(99);
    expect(parsed.action).toBe('login');
  });

  it('handles bigint values via replacer', () => {
    const f = new JsonFormatter();
    const entry = makeEntry({ data: { big: BigInt(9007199254740993) } });
    expect(() => f.format(entry)).not.toThrow();
    const parsed = JSON.parse(f.format(entry));
    expect(parsed.big).toBe('9007199254740993');
  });

  it('handles Map and Set values', () => {
    const f = new JsonFormatter();
    const m = new Map([['key', 'val']]);
    const s = new Set([1, 2, 3]);
    const entry = makeEntry({ data: { m, s } });
    expect(() => f.format(entry)).not.toThrow();
    const parsed = JSON.parse(f.format(entry));
    expect(parsed.m).toMatchObject({ key: 'val' });
    expect(parsed.s).toEqual([1, 2, 3]);
  });
});

// ---------------------------------------------------------------------------
// TextFormatter
// ---------------------------------------------------------------------------

describe('TextFormatter', () => {
  it('produces non-empty string', () => {
    const f = new TextFormatter({ colorize: false });
    const output = f.format(makeEntry());
    expect(typeof output).toBe('string');
    expect(output.length).toBeGreaterThan(0);
  });

  it('contains message', () => {
    const f = new TextFormatter({ colorize: false });
    expect(f.format(makeEntry())).toContain('test message');
  });

  it('contains logger name', () => {
    const f = new TextFormatter({ colorize: false });
    expect(f.format(makeEntry())).toContain('app');
  });

  it('contains level label', () => {
    const f = new TextFormatter({ colorize: false });
    expect(f.format(makeEntry())).toContain('INFO');
  });

  it('contains timestamp in time format', () => {
    const f = new TextFormatter({ colorize: false, timestampFormat: 'time' });
    const out = f.format(makeEntry());
    // Should contain HH:MM:SS.mmm pattern
    expect(out).toMatch(/\d{2}:\d{2}:\d{2}\.\d{3}/);
  });

  it('uses ISO timestamp format', () => {
    const f = new TextFormatter({ colorize: false, timestampFormat: 'iso' });
    expect(f.format(makeEntry())).toContain('2024-01-15T10:30:00.000Z');
  });

  it('omits timestamp when format is none', () => {
    const f = new TextFormatter({ colorize: false, timestampFormat: 'none' });
    const out = f.format(makeEntry());
    expect(out).not.toMatch(/\d{2}:\d{2}:\d{2}/);
    expect(out).not.toContain('2024-01-15');
  });

  it('includes ANSI codes when colorize is true', () => {
    const f = new TextFormatter({ colorize: true });
    const out = f.format(makeEntry());
    expect(out).toContain('\x1b[');
  });

  it('excludes ANSI codes when colorize is false', () => {
    const f = new TextFormatter({ colorize: false });
    const out = f.format(makeEntry());
    expect(out).not.toContain('\x1b[');
  });

  it('truncates long values', () => {
    const f = new TextFormatter({ colorize: false, maxValueLength: 10 });
    const longStr = 'a'.repeat(200);
    const entry = makeEntry({ data: { key: longStr } });
    const out = f.format(entry);
    expect(out).toContain('…');
  });

  it('includes bindings', () => {
    const f = new TextFormatter({ colorize: false });
    const entry = makeEntry({ bindings: { module: 'auth' } });
    expect(f.format(entry)).toContain('module=auth');
  });

  it('appends error stack on new lines', () => {
    const f = new TextFormatter({ colorize: false });
    const err = new Error('crash');
    const entry = makeEntry({ error: err });
    const out = f.format(entry);
    expect(out).toContain('\n');
    expect(out).toContain('crash');
  });

  it('shows base info when includeBase is true', () => {
    const f = new TextFormatter({ colorize: false, includeBase: true });
    const out = f.format(makeEntry());
    expect(out).toContain('pid=');
    expect(out).toContain('host=');
  });
});

// ---------------------------------------------------------------------------
// CompactFormatter
// ---------------------------------------------------------------------------

describe('CompactFormatter', () => {
  it('produces single-line output', () => {
    const f = new CompactFormatter();
    const out = f.format(makeEntry());
    expect(out).not.toContain('\n');
  });

  it('contains message', () => {
    const f = new CompactFormatter();
    expect(f.format(makeEntry())).toContain('test message');
  });

  it('contains level', () => {
    const f = new CompactFormatter();
    expect(f.format(makeEntry())).toContain('INFO');
  });

  it('uses custom separator', () => {
    const f = new CompactFormatter({ separator: ' :: ' });
    expect(f.format(makeEntry())).toContain(' :: ');
  });

  it('omits timestamp when includeTimestamp is false', () => {
    const f = new CompactFormatter({ includeTimestamp: false });
    const out = f.format(makeEntry());
    expect(out).not.toMatch(/\d{2}:\d{2}:\d{2}/);
  });

  it('omits name when includeName is false', () => {
    const f = new CompactFormatter({ includeName: false });
    const out = f.format(makeEntry({ name: 'uniquename' }));
    expect(out).not.toContain('uniquename');
  });

  it('includes data as key=value pairs', () => {
    const f = new CompactFormatter({ includeTimestamp: false });
    const entry = makeEntry({ data: { userId: 42 } });
    expect(f.format(entry)).toContain('userId=42');
  });

  it('merges bindings and data', () => {
    const f = new CompactFormatter({ includeTimestamp: false });
    const entry = makeEntry({ bindings: { module: 'auth' }, data: { action: 'login' } });
    const out = f.format(entry);
    expect(out).toContain('module=auth');
    expect(out).toContain('action=login');
  });
});
