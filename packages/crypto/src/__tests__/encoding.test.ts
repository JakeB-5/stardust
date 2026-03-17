import { describe, it, expect } from 'vitest';
import {
  base64Encode,
  base64Decode,
  base64UrlEncode,
  base64UrlDecode,
  hexEncode,
  hexDecode,
  utf8Encode,
  utf8Decode,
} from '../encoding.js';

describe('base64Encode() / base64Decode()', () => {
  it('encodes a string to base64', () => {
    expect(base64Encode('hello')).toBe('aGVsbG8=');
  });

  it('encodes a Buffer to base64', () => {
    expect(base64Encode(Buffer.from('hello'))).toBe('aGVsbG8=');
  });

  it('round-trips a string', () => {
    const original = 'The quick brown fox 🦊';
    expect(base64Decode(base64Encode(original)).toString('utf8')).toBe(original);
  });

  it('round-trips binary data', () => {
    const buf = Buffer.from([0x00, 0xff, 0xfe, 0x80, 0x7f]);
    expect(base64Decode(base64Encode(buf)).equals(buf)).toBe(true);
  });

  it('decode returns a Buffer', () => {
    expect(Buffer.isBuffer(base64Decode('aGVsbG8='))).toBe(true);
  });

  it('handles empty string', () => {
    expect(base64Encode('')).toBe('');
    expect(base64Decode('').length).toBe(0);
  });
});

describe('base64UrlEncode() / base64UrlDecode()', () => {
  it('produces no + / = characters', () => {
    const encoded = base64UrlEncode('Hello, World!!');
    expect(encoded).not.toContain('+');
    expect(encoded).not.toContain('/');
    expect(encoded).not.toContain('=');
  });

  it('round-trips a string', () => {
    const original = 'URL-safe test string 🔒';
    expect(base64UrlDecode(base64UrlEncode(original)).toString('utf8')).toBe(original);
  });

  it('round-trips binary data', () => {
    const buf = Buffer.from([0xfb, 0xff, 0xfe]);
    expect(base64UrlDecode(base64UrlEncode(buf)).equals(buf)).toBe(true);
  });

  it('decodes standard base64 with replaced chars', () => {
    // base64 of [0xfb, 0xef] is "+/8=" → url-safe: "-_8"
    const b64 = base64Encode(Buffer.from([0xfb, 0xef]));
    const urlSafe = b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
    const decoded = base64UrlDecode(urlSafe);
    expect(decoded[0]).toBe(0xfb);
    expect(decoded[1]).toBe(0xef);
  });

  it('handles empty string', () => {
    expect(base64UrlEncode('')).toBe('');
    expect(base64UrlDecode('').length).toBe(0);
  });
});

describe('hexEncode() / hexDecode()', () => {
  it('encodes string to lowercase hex', () => {
    expect(hexEncode('abc')).toBe('616263');
  });

  it('encodes Buffer to hex', () => {
    expect(hexEncode(Buffer.from([0xde, 0xad, 0xbe, 0xef]))).toBe('deadbeef');
  });

  it('round-trips a string', () => {
    const original = 'hello world';
    expect(hexDecode(hexEncode(original)).toString('utf8')).toBe(original);
  });

  it('round-trips binary data', () => {
    const buf = Buffer.from([0x00, 0x01, 0xfe, 0xff]);
    expect(hexDecode(hexEncode(buf)).equals(buf)).toBe(true);
  });

  it('decode accepts uppercase hex', () => {
    expect(hexDecode('DEADBEEF')[0]).toBe(0xde);
  });

  it('throws on odd-length hex string', () => {
    expect(() => hexDecode('abc')).toThrow();
  });

  it('throws on invalid hex characters', () => {
    expect(() => hexDecode('zz')).toThrow();
  });
});

describe('utf8Encode() / utf8Decode()', () => {
  it('encodes a string to a UTF-8 Buffer', () => {
    const buf = utf8Encode('hello');
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect([...buf]).toEqual([104, 101, 108, 108, 111]);
  });

  it('encodes multibyte characters correctly', () => {
    const buf = utf8Encode('€'); // U+20AC → 0xe2 0x82 0xac
    expect([...buf]).toEqual([0xe2, 0x82, 0xac]);
  });

  it('decodes a Buffer to a string', () => {
    expect(utf8Decode(Buffer.from([104, 101, 108, 108, 111]))).toBe('hello');
  });

  it('round-trips unicode content', () => {
    const original = '日本語テスト 🚀';
    expect(utf8Decode(utf8Encode(original))).toBe(original);
  });

  it('accepts a Uint8Array', () => {
    const ua = new Uint8Array([104, 101, 108, 108, 111]);
    expect(utf8Decode(ua)).toBe('hello');
  });
});
