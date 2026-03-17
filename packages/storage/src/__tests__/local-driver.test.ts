/**
 * Tests for LocalDriver — local filesystem storage driver.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { LocalDriver } from '../drivers/local.js';
import { StorageFileNotFoundError, StorageError } from '../driver.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let tmpDir: string;

async function makeDriver(opts?: Partial<{ baseUrl: string }>): Promise<LocalDriver> {
  return new LocalDriver({
    driver: 'local',
    root: tmpDir,
    baseUrl: opts?.baseUrl,
  });
}

beforeEach(async () => {
  tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'stardust-storage-test-'));
});

afterEach(async () => {
  await fsp.rm(tmpDir, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// put / get
// ---------------------------------------------------------------------------

describe('LocalDriver.put / get', () => {
  it('stores and retrieves a string file', async () => {
    const driver = await makeDriver();
    await driver.put('hello.txt', 'Hello, world!');
    const content = await driver.get('hello.txt');
    expect(content.toString('utf8')).toBe('Hello, world!');
  });

  it('stores and retrieves a Buffer', async () => {
    const driver = await makeDriver();
    const buf = Buffer.from([0x01, 0x02, 0x03]);
    await driver.put('bin.bin', buf);
    const result = await driver.get('bin.bin');
    expect(result).toEqual(buf);
  });

  it('stores a Uint8Array', async () => {
    const driver = await makeDriver();
    const data = new Uint8Array([10, 20, 30]);
    await driver.put('ua.bin', data);
    const result = await driver.get('ua.bin');
    expect(Array.from(result)).toEqual([10, 20, 30]);
  });

  it('creates intermediate directories automatically', async () => {
    const driver = await makeDriver();
    await driver.put('a/b/c/file.txt', 'nested');
    const content = await driver.get('a/b/c/file.txt');
    expect(content.toString()).toBe('nested');
  });

  it('returns the stored path', async () => {
    const driver = await makeDriver();
    const result = await driver.put('myfile.txt', 'data');
    expect(result).toBe('myfile.txt');
  });

  it('overwrites an existing file atomically', async () => {
    const driver = await makeDriver();
    await driver.put('overwrite.txt', 'first');
    await driver.put('overwrite.txt', 'second');
    const content = await driver.getAsString('overwrite.txt');
    expect(content).toBe('second');
  });

  it('throws StorageFileNotFoundError for missing file', async () => {
    const driver = await makeDriver();
    await expect(driver.get('nonexistent.txt')).rejects.toBeInstanceOf(StorageFileNotFoundError);
  });
});

// ---------------------------------------------------------------------------
// append
// ---------------------------------------------------------------------------

describe('LocalDriver.append', () => {
  it('appends to an existing file', async () => {
    const driver = await makeDriver();
    await driver.put('log.txt', 'line1\n');
    await driver.append('log.txt', 'line2\n');
    const content = await driver.getAsString('log.txt');
    expect(content).toBe('line1\nline2\n');
  });

  it('creates the file if it does not exist', async () => {
    const driver = await makeDriver();
    await driver.append('new.txt', 'created via append');
    expect(await driver.getAsString('new.txt')).toBe('created via append');
  });
});

// ---------------------------------------------------------------------------
// exists / delete
// ---------------------------------------------------------------------------

describe('LocalDriver.exists / delete', () => {
  it('returns true for an existing file', async () => {
    const driver = await makeDriver();
    await driver.put('exists.txt', 'yes');
    expect(await driver.exists('exists.txt')).toBe(true);
  });

  it('returns false for a missing file', async () => {
    const driver = await makeDriver();
    expect(await driver.exists('ghost.txt')).toBe(false);
  });

  it('deletes a file', async () => {
    const driver = await makeDriver();
    await driver.put('del.txt', 'bye');
    await driver.delete('del.txt');
    expect(await driver.exists('del.txt')).toBe(false);
  });

  it('throws StorageFileNotFoundError when deleting non-existent file', async () => {
    const driver = await makeDriver();
    await expect(driver.delete('ghost.txt')).rejects.toBeInstanceOf(StorageFileNotFoundError);
  });
});

// ---------------------------------------------------------------------------
// copy / move
// ---------------------------------------------------------------------------

describe('LocalDriver.copy / move', () => {
  it('copies a file to a new path', async () => {
    const driver = await makeDriver();
    await driver.put('src.txt', 'copy me');
    await driver.copy('src.txt', 'dst.txt');
    expect(await driver.getAsString('dst.txt')).toBe('copy me');
    expect(await driver.exists('src.txt')).toBe(true);
  });

  it('moves a file to a new path', async () => {
    const driver = await makeDriver();
    await driver.put('movesrc.txt', 'move me');
    await driver.move('movesrc.txt', 'movedst.txt');
    expect(await driver.getAsString('movedst.txt')).toBe('move me');
    expect(await driver.exists('movesrc.txt')).toBe(false);
  });

  it('copy throws when source does not exist', async () => {
    const driver = await makeDriver();
    await expect(driver.copy('ghost.txt', 'dst.txt')).rejects.toBeInstanceOf(StorageFileNotFoundError);
  });

  it('move throws when source does not exist', async () => {
    const driver = await makeDriver();
    await expect(driver.move('ghost.txt', 'dst.txt')).rejects.toBeInstanceOf(StorageFileNotFoundError);
  });
});

// ---------------------------------------------------------------------------
// URL generation
// ---------------------------------------------------------------------------

describe('LocalDriver.url / signedUrl', () => {
  it('generates a public URL with baseUrl', async () => {
    const driver = await makeDriver({ baseUrl: 'http://localhost:3000/files' });
    expect(driver.url('photo.png')).toBe('http://localhost:3000/files/photo.png');
  });

  it('throws when baseUrl is not set', async () => {
    const driver = await makeDriver();
    expect(() => driver.url('photo.png')).toThrow(StorageError);
  });

  it('generates a signed URL with expiry and sig params', async () => {
    const driver = await makeDriver({ baseUrl: 'http://localhost:3000/files' });
    const signed = await driver.signedUrl('photo.png', { expiresIn: 3600 });
    expect(signed).toContain('expires=');
    expect(signed).toContain('sig=');
  });
});

// ---------------------------------------------------------------------------
// list
// ---------------------------------------------------------------------------

describe('LocalDriver.list', () => {
  it('lists files in the root', async () => {
    const driver = await makeDriver();
    await driver.put('a.txt', 'a');
    await driver.put('b.txt', 'b');
    const { entries } = await driver.list();
    const names = entries.map((e) => e.name).sort();
    expect(names).toContain('a.txt');
    expect(names).toContain('b.txt');
  });

  it('lists files under a prefix', async () => {
    const driver = await makeDriver();
    await driver.put('sub/x.txt', 'x');
    await driver.put('other.txt', 'o');
    const { entries } = await driver.list('sub');
    expect(entries.some((e) => e.name === 'x.txt')).toBe(true);
    expect(entries.some((e) => e.name === 'other.txt')).toBe(false);
  });

  it('respects the limit option', async () => {
    const driver = await makeDriver();
    for (let i = 0; i < 5; i++) await driver.put(`f${i}.txt`, 'x');
    const { entries } = await driver.list('', { limit: 3 });
    expect(entries.length).toBeLessThanOrEqual(3);
  });
});

// ---------------------------------------------------------------------------
// metadata
// ---------------------------------------------------------------------------

describe('LocalDriver.metadata', () => {
  it('returns size and mimeType for a file', async () => {
    const driver = await makeDriver();
    await driver.put('meta.png', Buffer.from('fake png data'));
    const meta = await driver.metadata('meta.png');
    expect(meta.size).toBeGreaterThan(0);
    expect(meta.mimeType).toBe('image/png');
    expect(meta.lastModified).toBeInstanceOf(Date);
  });

  it('throws StorageFileNotFoundError for missing file', async () => {
    const driver = await makeDriver();
    await expect(driver.metadata('ghost.txt')).rejects.toBeInstanceOf(StorageFileNotFoundError);
  });
});

// ---------------------------------------------------------------------------
// streaming
// ---------------------------------------------------------------------------

describe('LocalDriver streams', () => {
  it('createReadStream streams file content', async () => {
    const driver = await makeDriver();
    await driver.put('stream.txt', 'streamed content');

    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      const rs = driver.createReadStream('stream.txt');
      rs.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
      rs.on('end', resolve);
      rs.on('error', reject);
    });

    expect(Buffer.concat(chunks).toString()).toBe('streamed content');
  });

  it('createWriteStream writes file content', async () => {
    const driver = await makeDriver();

    await new Promise<void>((resolve, reject) => {
      const ws = driver.createWriteStream('ws-output.txt');
      ws.on('finish', resolve);
      ws.on('error', reject);
      ws.write('hello from stream');
      ws.end();
    });

    expect(await driver.getAsString('ws-output.txt')).toBe('hello from stream');
  });
});
