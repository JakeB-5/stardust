/**
 * Tests for MemoryDriver — in-memory storage driver.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { MemoryDriver } from '../drivers/memory.js';
import { StorageFileNotFoundError } from '../driver.js';

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

let driver: MemoryDriver;

beforeEach(() => {
  driver = new MemoryDriver({ driver: 'memory' });
});

// ---------------------------------------------------------------------------
// put / get
// ---------------------------------------------------------------------------

describe('MemoryDriver.put / get', () => {
  it('stores and retrieves a string', async () => {
    await driver.put('hello.txt', 'Hello, world!');
    const result = await driver.get('hello.txt');
    expect(result.toString('utf8')).toBe('Hello, world!');
  });

  it('stores and retrieves a Buffer', async () => {
    const buf = Buffer.from([0xde, 0xad, 0xbe, 0xef]);
    await driver.put('data.bin', buf);
    const result = await driver.get('data.bin');
    expect(result).toEqual(buf);
  });

  it('stores a Uint8Array', async () => {
    const data = new Uint8Array([1, 2, 3]);
    await driver.put('ua.bin', data);
    expect(Array.from(await driver.get('ua.bin'))).toEqual([1, 2, 3]);
  });

  it('get returns a copy — mutating the result does not affect storage', async () => {
    await driver.put('copy.txt', 'original');
    const result = await driver.get('copy.txt');
    result[0] = 0xff;
    const again = await driver.get('copy.txt');
    expect(again.toString()).toBe('original');
  });

  it('overwrites an existing file', async () => {
    await driver.put('over.txt', 'first');
    await driver.put('over.txt', 'second');
    expect(await driver.getAsString('over.txt')).toBe('second');
  });

  it('throws StorageFileNotFoundError for missing key', async () => {
    await expect(driver.get('missing.txt')).rejects.toBeInstanceOf(StorageFileNotFoundError);
  });

  it('put respects custom contentType option', async () => {
    await driver.put('img.png', Buffer.from([]), { contentType: 'image/png' });
    const meta = await driver.metadata('img.png');
    expect(meta.mimeType).toBe('image/png');
  });
});

// ---------------------------------------------------------------------------
// append
// ---------------------------------------------------------------------------

describe('MemoryDriver.append', () => {
  it('appends to an existing file', async () => {
    await driver.put('log.txt', 'line1\n');
    await driver.append('log.txt', 'line2\n');
    expect(await driver.getAsString('log.txt')).toBe('line1\nline2\n');
  });

  it('creates a new file when appending to non-existent path', async () => {
    await driver.append('new.txt', 'created');
    expect(await driver.getAsString('new.txt')).toBe('created');
  });
});

// ---------------------------------------------------------------------------
// exists / delete / deleteMany
// ---------------------------------------------------------------------------

describe('MemoryDriver.exists / delete / deleteMany', () => {
  it('returns true for existing file', async () => {
    await driver.put('exists.txt', 'yes');
    expect(await driver.exists('exists.txt')).toBe(true);
  });

  it('returns false for missing file', async () => {
    expect(await driver.exists('nope.txt')).toBe(false);
  });

  it('deletes an existing file', async () => {
    await driver.put('del.txt', 'bye');
    await driver.delete('del.txt');
    expect(await driver.exists('del.txt')).toBe(false);
  });

  it('throws StorageFileNotFoundError when deleting non-existent file', async () => {
    await expect(driver.delete('ghost.txt')).rejects.toBeInstanceOf(StorageFileNotFoundError);
  });

  it('deleteMany removes all files under prefix', async () => {
    await driver.put('prefix/a.txt', 'a');
    await driver.put('prefix/b.txt', 'b');
    await driver.put('other.txt', 'c');
    const count = await driver.deleteMany('prefix');
    expect(count).toBe(2);
    expect(await driver.exists('other.txt')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// copy / move
// ---------------------------------------------------------------------------

describe('MemoryDriver.copy / move', () => {
  it('copies a file', async () => {
    await driver.put('src.txt', 'copy me');
    await driver.copy('src.txt', 'dst.txt');
    expect(await driver.getAsString('dst.txt')).toBe('copy me');
    expect(await driver.exists('src.txt')).toBe(true);
  });

  it('copy produces an independent copy — mutating src does not affect dst', async () => {
    await driver.put('a.txt', 'shared');
    await driver.copy('a.txt', 'b.txt');
    await driver.put('a.txt', 'changed');
    expect(await driver.getAsString('b.txt')).toBe('shared');
  });

  it('moves a file', async () => {
    await driver.put('msrc.txt', 'move me');
    await driver.move('msrc.txt', 'mdst.txt');
    expect(await driver.getAsString('mdst.txt')).toBe('move me');
    expect(await driver.exists('msrc.txt')).toBe(false);
  });

  it('copy throws for missing source', async () => {
    await expect(driver.copy('ghost.txt', 'dst.txt')).rejects.toBeInstanceOf(StorageFileNotFoundError);
  });
});

// ---------------------------------------------------------------------------
// URL generation
// ---------------------------------------------------------------------------

describe('MemoryDriver.url / signedUrl', () => {
  it('generates a url with the configured base', async () => {
    const d = new MemoryDriver({ driver: 'memory', baseUrl: 'memory://test' });
    expect(d.url('file.txt')).toBe('memory://test/file.txt');
  });

  it('generates a signed url with expiry token', async () => {
    const signed = await driver.signedUrl('file.txt', { expiresIn: 60 });
    expect(signed).toContain('expires=');
    expect(signed).toContain('token=memory-signed');
  });
});

// ---------------------------------------------------------------------------
// list
// ---------------------------------------------------------------------------

describe('MemoryDriver.list', () => {
  it('lists all files', async () => {
    await driver.put('a.txt', 'a');
    await driver.put('b.txt', 'b');
    const { entries } = await driver.list();
    expect(entries.length).toBe(2);
  });

  it('lists files with correct size', async () => {
    await driver.put('sized.txt', 'hello');
    const { entries } = await driver.list();
    const entry = entries.find((e) => e.path === 'sized.txt');
    expect(entry?.size).toBe(5);
  });
});

// ---------------------------------------------------------------------------
// metadata
// ---------------------------------------------------------------------------

describe('MemoryDriver.metadata', () => {
  it('returns metadata for a stored file', async () => {
    await driver.put('meta.json', '{}', { contentType: 'application/json' });
    const meta = await driver.metadata('meta.json');
    expect(meta.path).toBe('meta.json');
    expect(meta.mimeType).toBe('application/json');
    expect(meta.size).toBe(2);
    expect(meta.lastModified).toBeInstanceOf(Date);
  });

  it('throws for missing file', async () => {
    await expect(driver.metadata('ghost.json')).rejects.toBeInstanceOf(StorageFileNotFoundError);
  });
});

// ---------------------------------------------------------------------------
// streaming
// ---------------------------------------------------------------------------

describe('MemoryDriver streams', () => {
  it('createReadStream emits file content', async () => {
    await driver.put('stream.txt', 'stream data');
    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      const rs = driver.createReadStream('stream.txt');
      rs.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
      rs.on('end', resolve);
      rs.on('error', reject);
    });
    expect(Buffer.concat(chunks).toString()).toBe('stream data');
  });

  it('createWriteStream stores written content', async () => {
    await new Promise<void>((resolve, reject) => {
      const ws = driver.createWriteStream('ws.txt');
      ws.on('finish', resolve);
      ws.on('error', reject);
      ws.write('written via stream');
      ws.end();
    });
    // Give the PassThrough 'end' handler a tick to run
    await new Promise((r) => setTimeout(r, 10));
    expect(await driver.getAsString('ws.txt')).toBe('written via stream');
  });
});

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

describe('MemoryDriver test helpers', () => {
  it('clear() removes all files', async () => {
    await driver.put('a.txt', 'a');
    await driver.put('b.txt', 'b');
    driver.clear();
    expect(driver.size).toBe(0);
  });

  it('size reflects the number of stored files', async () => {
    expect(driver.size).toBe(0);
    await driver.put('x.txt', 'x');
    expect(driver.size).toBe(1);
  });

  it('keys() returns stored paths', async () => {
    await driver.put('foo.txt', 'foo');
    expect(driver.keys()).toContain('foo.txt');
  });
});
