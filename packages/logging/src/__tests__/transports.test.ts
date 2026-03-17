/**
 * Tests for transport implementations
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Writable, PassThrough } from 'stream';
import * as os from 'os';
import * as fs from 'fs';
import * as path from 'path';
import { MemoryTransport } from '../transports/memory.js';
import { ConsoleTransport } from '../transports/console.js';
import { StreamTransport } from '../transports/stream.js';
import { FileTransport } from '../transports/file.js';
import { RotatingFileTransport } from '../transports/rotating.js';
import { LogLevel, type LogEntry } from '../types.js';

function makeEntry(overrides: Partial<LogEntry> = {}): LogEntry {
  return {
    timestamp: new Date().toISOString(),
    level: LogLevel.Info,
    levelName: 'info',
    message: 'test message',
    name: 'test',
    pid: process.pid,
    hostname: 'localhost',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// MemoryTransport
// ---------------------------------------------------------------------------

describe('MemoryTransport', () => {
  let transport: MemoryTransport;

  beforeEach(() => {
    transport = new MemoryTransport();
  });

  it('stores log entries', () => {
    transport.log(makeEntry({ message: 'hello' }));
    expect(transport.length).toBe(1);
    expect(transport.getEntries()[0]!.message).toBe('hello');
  });

  it('getEntries returns a copy', () => {
    transport.log(makeEntry());
    const entries = transport.getEntries();
    entries.splice(0);
    expect(transport.length).toBe(1);
  });

  it('clear removes all entries', () => {
    transport.log(makeEntry());
    transport.log(makeEntry());
    transport.clear();
    expect(transport.length).toBe(0);
  });

  it('findByLevel filters by level', () => {
    transport.log(makeEntry({ level: LogLevel.Info, levelName: 'info' }));
    transport.log(makeEntry({ level: LogLevel.Error, levelName: 'error' }));
    transport.log(makeEntry({ level: LogLevel.Info, levelName: 'info' }));

    expect(transport.findByLevel('info')).toHaveLength(2);
    expect(transport.findByLevel('error')).toHaveLength(1);
    expect(transport.findByLevel('warn')).toHaveLength(0);
  });

  it('findByMessage filters by substring', () => {
    transport.log(makeEntry({ message: 'user logged in' }));
    transport.log(makeEntry({ message: 'user logged out' }));
    transport.log(makeEntry({ message: 'system start' }));

    const results = transport.findByMessage('user logged');
    expect(results).toHaveLength(2);
  });

  it('tail returns last N entries', () => {
    for (let i = 0; i < 5; i++) transport.log(makeEntry({ message: `msg ${i}` }));
    const last2 = transport.tail(2);
    expect(last2).toHaveLength(2);
    expect(last2[0]!.message).toBe('msg 3');
    expect(last2[1]!.message).toBe('msg 4');
  });

  it('countByLevel returns accurate count', () => {
    transport.log(makeEntry({ level: LogLevel.Warn, levelName: 'warn' }));
    transport.log(makeEntry({ level: LogLevel.Warn, levelName: 'warn' }));
    expect(transport.countByLevel('warn')).toBe(2);
  });

  it('respects maxEntries limit', () => {
    const t = new MemoryTransport({ maxEntries: 3 });
    for (let i = 0; i < 5; i++) t.log(makeEntry({ message: `msg ${i}` }));
    expect(t.length).toBe(3);
    // Most recent entries are kept
    expect(t.getEntries()[0]!.message).toBe('msg 2');
  });

  it('filters by level option', () => {
    const t = new MemoryTransport({ level: 'warn' });
    t.log(makeEntry({ level: LogLevel.Debug, levelName: 'debug' }));
    t.log(makeEntry({ level: LogLevel.Info, levelName: 'info' }));
    t.log(makeEntry({ level: LogLevel.Warn, levelName: 'warn' }));
    t.log(makeEntry({ level: LogLevel.Error, levelName: 'error' }));
    expect(t.length).toBe(2); // warn + error
  });
});

// ---------------------------------------------------------------------------
// ConsoleTransport
// ---------------------------------------------------------------------------

describe('ConsoleTransport', () => {
  it('creates in json mode', () => {
    const t = new ConsoleTransport({ mode: 'json' });
    expect(t).toBeDefined();
  });

  it('creates in pretty mode', () => {
    const t = new ConsoleTransport({ mode: 'pretty', colorize: false });
    expect(t).toBeDefined();
  });

  it('writes to stdout for info level', () => {
    const writes: string[] = [];
    const original = process.stdout.write.bind(process.stdout);
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
      writes.push(chunk as string);
      return true;
    });

    const t = new ConsoleTransport({ mode: 'json', colorize: false });
    t.log(makeEntry({ message: 'stdout test' }));

    expect(writes.some((w) => w.includes('stdout test'))).toBe(true);
    vi.restoreAllMocks();
  });

  it('writes to stderr for error level', () => {
    const writes: string[] = [];
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
      writes.push(chunk as string);
      return true;
    });

    const t = new ConsoleTransport({ mode: 'json', colorize: false });
    t.log(makeEntry({ level: LogLevel.Error, levelName: 'error', message: 'stderr test' }));

    expect(writes.some((w) => w.includes('stderr test'))).toBe(true);
    vi.restoreAllMocks();
  });

  it('writes to stderr for fatal level', () => {
    const writes: string[] = [];
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
      writes.push(chunk as string);
      return true;
    });

    const t = new ConsoleTransport({ mode: 'json', colorize: false });
    t.log(makeEntry({ level: LogLevel.Fatal, levelName: 'fatal', message: 'fatal test' }));

    expect(writes.some((w) => w.includes('fatal test'))).toBe(true);
    vi.restoreAllMocks();
  });

  it('respects level filter', () => {
    const writes: string[] = [];
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
      writes.push(chunk as string);
      return true;
    });

    const t = new ConsoleTransport({ mode: 'json', level: 'error' });
    t.log(makeEntry({ level: LogLevel.Info, levelName: 'info', message: 'filtered' }));

    expect(writes.length).toBe(0);
    vi.restoreAllMocks();
  });
});

// ---------------------------------------------------------------------------
// StreamTransport
// ---------------------------------------------------------------------------

describe('StreamTransport', () => {
  it('writes to provided stream', async () => {
    const chunks: string[] = [];
    const stream = new Writable({
      write(chunk, _enc, cb) {
        chunks.push(chunk.toString());
        cb();
      },
    });

    const t = new StreamTransport({ stream, handleBackpressure: false });
    t.log(makeEntry({ message: 'stream msg' }));

    expect(chunks.some((c) => c.includes('stream msg'))).toBe(true);
  });

  it('respects level filter', () => {
    const chunks: string[] = [];
    const stream = new Writable({
      write(chunk, _enc, cb) {
        chunks.push(chunk.toString());
        cb();
      },
    });

    const t = new StreamTransport({ stream, level: 'error', handleBackpressure: false });
    t.log(makeEntry({ level: LogLevel.Debug, levelName: 'debug', message: 'filtered' }));
    expect(chunks.length).toBe(0);
  });

  it('flush resolves when queue is empty', async () => {
    const stream = new PassThrough();
    stream.resume();
    const t = new StreamTransport({ stream });
    t.log(makeEntry({ message: 'flush test' }));
    await expect(t.flush()).resolves.toBeUndefined();
  });

  it('close ends the stream', async () => {
    const stream = new PassThrough();
    const t = new StreamTransport({ stream });
    t.log(makeEntry({ message: 'close test' }));
    await t.close();
    expect(stream.writableEnded).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// FileTransport
// ---------------------------------------------------------------------------

describe('FileTransport', () => {
  let tmpDir: string;
  let transport: FileTransport;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'logging-test-'));
  });

  afterEach(async () => {
    if (transport) {
      await transport.close();
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch { /* ignore */ }
  });

  it('creates the log file', async () => {
    const filePath = path.join(tmpDir, 'test.log');
    transport = new FileTransport({ filePath });
    transport.log(makeEntry({ message: 'file msg' }));
    await transport.flush();
    expect(fs.existsSync(filePath)).toBe(true);
  });

  it('writes log entries to file', async () => {
    const filePath = path.join(tmpDir, 'test.log');
    transport = new FileTransport({ filePath });
    transport.log(makeEntry({ message: 'written to file' }));
    await transport.flush();
    const content = fs.readFileSync(filePath, 'utf8');
    expect(content).toContain('written to file');
  });

  it('creates nested directories', async () => {
    const filePath = path.join(tmpDir, 'nested', 'deep', 'test.log');
    transport = new FileTransport({ filePath });
    transport.log(makeEntry());
    await transport.flush();
    expect(fs.existsSync(filePath)).toBe(true);
  });

  it('respects level filter', async () => {
    const filePath = path.join(tmpDir, 'test.log');
    transport = new FileTransport({ filePath, level: 'error' });
    transport.log(makeEntry({ level: LogLevel.Debug, levelName: 'debug', message: 'filtered debug' }));
    transport.log(makeEntry({ level: LogLevel.Error, levelName: 'error', message: 'logged error' }));
    await transport.flush();
    const content = fs.readFileSync(filePath, 'utf8');
    expect(content).not.toContain('filtered debug');
    expect(content).toContain('logged error');
  });

  it('close flushes and closes the stream', async () => {
    const filePath = path.join(tmpDir, 'test.log');
    transport = new FileTransport({ filePath });
    transport.log(makeEntry({ message: 'before close' }));
    await transport.close();
    const content = fs.readFileSync(filePath, 'utf8');
    expect(content).toContain('before close');
  });
});

// ---------------------------------------------------------------------------
// RotatingFileTransport
// ---------------------------------------------------------------------------

describe('RotatingFileTransport', () => {
  let tmpDir: string;
  let transport: RotatingFileTransport;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rotating-test-'));
  });

  afterEach(async () => {
    if (transport) {
      try { await transport.close(); } catch { /* ignore */ }
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch { /* ignore */ }
  });

  it('defaults to daily rotation', () => {
    const filePath = path.join(tmpDir, 'rotating.log');
    transport = new RotatingFileTransport({ filePath });
    expect(transport.strategy).toBe('daily');
  });

  it('accepts size rotation strategy', () => {
    const filePath = path.join(tmpDir, 'rotating.log');
    transport = new RotatingFileTransport({ filePath, rotation: 'size', maxSize: 1024 });
    expect(transport.strategy).toBe('size');
  });

  it('manual rotate() creates rotated file', async () => {
    const filePath = path.join(tmpDir, 'rotating.log');
    transport = new RotatingFileTransport({ filePath });
    transport.log(makeEntry({ message: 'before rotate' }));
    await transport.flush();
    await transport.rotate();
    transport.log(makeEntry({ message: 'after rotate' }));
    await transport.close();

    const files = fs.readdirSync(tmpDir);
    expect(files.length).toBeGreaterThanOrEqual(2);
  });

  it('size rotation triggers on maxSize exceeded', async () => {
    const filePath = path.join(tmpDir, 'size.log');
    // Very small maxSize to trigger rotation
    transport = new RotatingFileTransport({ filePath, rotation: 'size', maxSize: 10 });
    for (let i = 0; i < 5; i++) {
      transport.log(makeEntry({ message: `msg ${i} with some extra padding content here` }));
    }
    await transport.close();

    const files = fs.readdirSync(tmpDir);
    expect(files.length).toBeGreaterThan(1);
  });
});
