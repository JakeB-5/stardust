/**
 * Static file serving tests
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { HttpServer } from '../server.js';
import { serveStatic } from '../static.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getPort(): number {
  return 19700 + Math.floor(Math.random() * 50);
}

let staticRoot: string;

beforeAll(() => {
  staticRoot = join(tmpdir(), `stardust-static-test-${Date.now()}`);
  mkdirSync(staticRoot, { recursive: true });
  mkdirSync(join(staticRoot, 'subdir'), { recursive: true });
  mkdirSync(join(staticRoot, '.hidden'), { recursive: true });

  writeFileSync(join(staticRoot, 'index.html'), '<h1>Index</h1>');
  writeFileSync(join(staticRoot, 'hello.txt'), 'Hello, World!');
  writeFileSync(join(staticRoot, 'data.json'), '{"key":"value"}');
  writeFileSync(join(staticRoot, 'styles.css'), 'body { margin: 0; }');
  writeFileSync(join(staticRoot, 'script.js'), 'console.log("hi");');
  writeFileSync(join(staticRoot, 'image.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  writeFileSync(join(staticRoot, 'subdir', 'page.html'), '<p>Sub page</p>');
  writeFileSync(join(staticRoot, 'subdir', 'index.html'), '<p>Sub Index</p>');
  writeFileSync(join(staticRoot, '.hidden', 'secret.txt'), 'secret');
  writeFileSync(join(staticRoot, '.dotfile'), 'dotfile content');
});

afterAll(() => {
  try { rmSync(staticRoot, { recursive: true, force: true }); } catch { /* ignore */ }
});

async function withStatic(
  options?: Parameters<typeof serveStatic>[1],
): Promise<{ url: string; stop: () => Promise<void> }> {
  const p = getPort();
  const s = new HttpServer({ port: p, host: '127.0.0.1' });
  s.use(serveStatic(staticRoot, options));
  await s.start();
  return { url: `http://127.0.0.1:${p}`, stop: () => s.stop() };
}

// ---------------------------------------------------------------------------
// Basic file serving
// ---------------------------------------------------------------------------

describe('serveStatic() - basic', () => {
  it('should serve a text file', async () => {
    const { url, stop } = await withStatic();
    const res = await fetch(url + '/hello.txt');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('Hello, World!');
    await stop();
  });

  it('should set correct content-type for .txt', async () => {
    const { url, stop } = await withStatic();
    const res = await fetch(url + '/hello.txt');
    expect(res.headers.get('content-type')).toContain('text/plain');
    await stop();
  });

  it('should serve a JSON file', async () => {
    const { url, stop } = await withStatic();
    const res = await fetch(url + '/data.json');
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toEqual({ key: 'value' });
    await stop();
  });

  it('should serve a CSS file', async () => {
    const { url, stop } = await withStatic();
    const res = await fetch(url + '/styles.css');
    expect(res.headers.get('content-type')).toContain('text/css');
    await stop();
  });

  it('should serve a JS file', async () => {
    const { url, stop } = await withStatic();
    const res = await fetch(url + '/script.js');
    expect(res.headers.get('content-type')).toContain('javascript');
    await stop();
  });

  it('should serve index.html for directory root', async () => {
    const { url, stop } = await withStatic();
    const res = await fetch(url + '/');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    await stop();
  });

  it('should return 404 for non-existent file', async () => {
    const { url, stop } = await withStatic();
    const res = await fetch(url + '/not-found.txt');
    expect(res.status).toBe(404);
    await stop();
  });

  it('should serve files in subdirectories', async () => {
    const { url, stop } = await withStatic();
    const res = await fetch(url + '/subdir/page.html');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('<p>Sub page</p>');
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Directory handling
// ---------------------------------------------------------------------------

describe('serveStatic() - directories', () => {
  it('should redirect directory path without trailing slash', async () => {
    const { url, stop } = await withStatic({ redirect: true });
    const res = await fetch(url + '/subdir', { redirect: 'manual' });
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toContain('/subdir/');
    await stop();
  });

  it('should serve index.html for subdirectory', async () => {
    const { url, stop } = await withStatic();
    const res = await fetch(url + '/subdir/');
    expect(res.status).toBe(200);
    await stop();
  });

  it('should show directory listing when enabled', async () => {
    const { url, stop } = await withStatic({ directoryListing: true });
    const res = await fetch(url + '/subdir/');
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('page.html');
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Caching headers
// ---------------------------------------------------------------------------

describe('serveStatic() - caching', () => {
  it('should set ETag header', async () => {
    const { url, stop } = await withStatic({ etag: true });
    const res = await fetch(url + '/hello.txt');
    expect(res.headers.get('etag')).toBeTruthy();
    await stop();
  });

  it('should set Last-Modified header', async () => {
    const { url, stop } = await withStatic({ lastModified: true });
    const res = await fetch(url + '/hello.txt');
    expect(res.headers.get('last-modified')).toBeTruthy();
    await stop();
  });

  it('should return 304 Not Modified when ETag matches', async () => {
    const { url, stop } = await withStatic({ etag: true });
    const first = await fetch(url + '/hello.txt');
    const etag = first.headers.get('etag') ?? '';

    const second = await fetch(url + '/hello.txt', {
      headers: { 'If-None-Match': etag },
    });
    expect(second.status).toBe(304);
    await stop();
  });

  it('should set Cache-Control with max-age when maxAge set', async () => {
    const { url, stop } = await withStatic({ maxAge: 3600 });
    const res = await fetch(url + '/hello.txt');
    const cc = res.headers.get('cache-control') ?? '';
    expect(cc).toContain('3600');
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Dotfile handling
// ---------------------------------------------------------------------------

describe('serveStatic() - dotfiles', () => {
  it('should ignore dotfiles by default', async () => {
    const { url, stop } = await withStatic({ dotfiles: 'ignore' });
    const res = await fetch(url + '/.dotfile');
    expect(res.status).toBe(404);
    await stop();
  });

  it('should deny dotfiles when dotfiles="deny"', async () => {
    const { url, stop } = await withStatic({ dotfiles: 'deny' });
    const res = await fetch(url + '/.dotfile');
    expect(res.status).toBe(403);
    await stop();
  });
});

// ---------------------------------------------------------------------------
// HEAD requests
// ---------------------------------------------------------------------------

describe('serveStatic() - HEAD', () => {
  it('should respond to HEAD requests without body', async () => {
    const { url, stop } = await withStatic();
    const res = await fetch(url + '/hello.txt', { method: 'HEAD' });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('');
    await stop();
  });
});

// ---------------------------------------------------------------------------
// Range requests
// ---------------------------------------------------------------------------

describe('serveStatic() - range requests', () => {
  it('should serve partial content with Range header', async () => {
    const { url, stop } = await withStatic();
    const res = await fetch(url + '/hello.txt', {
      headers: { Range: 'bytes=0-4' },
    });
    expect(res.status).toBe(206);
    expect(await res.text()).toBe('Hello');
    await stop();
  });

  it('should set Content-Range header on partial response', async () => {
    const { url, stop } = await withStatic();
    const res = await fetch(url + '/hello.txt', {
      headers: { Range: 'bytes=0-4' },
    });
    const cr = res.headers.get('content-range') ?? '';
    expect(cr).toContain('bytes 0-4/');
    await stop();
  });
});
