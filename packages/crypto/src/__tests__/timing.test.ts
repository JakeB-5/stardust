import { describe, it, expect } from 'vitest';
import { timingSafeEqual, timingSafeCompare } from '../timing.js';

describe('timingSafeEqual()', () => {
  it('returns true for identical strings', () => {
    expect(timingSafeEqual('hello', 'hello')).toBe(true);
  });

  it('returns false for different strings', () => {
    expect(timingSafeEqual('hello', 'world')).toBe(false);
  });

  it('returns true for identical Buffers', () => {
    const a = Buffer.from('secret');
    const b = Buffer.from('secret');
    expect(timingSafeEqual(a, b)).toBe(true);
  });

  it('returns false for different Buffers', () => {
    expect(timingSafeEqual(Buffer.from('abc'), Buffer.from('xyz'))).toBe(false);
  });

  it('returns false when lengths differ', () => {
    expect(timingSafeEqual('abc', 'abcd')).toBe(false);
  });

  it('returns true for empty strings', () => {
    expect(timingSafeEqual('', '')).toBe(true);
  });

  it('handles mixed Buffer and string inputs', () => {
    expect(timingSafeEqual(Buffer.from('test'), 'test')).toBe(true);
    expect(timingSafeEqual('test', Buffer.from('test'))).toBe(true);
  });

  it('is case-sensitive', () => {
    expect(timingSafeEqual('Hello', 'hello')).toBe(false);
  });
});

describe('timingSafeCompare()', () => {
  it('returns 0 for equal strings', () => {
    expect(timingSafeCompare('hello', 'hello')).toBe(0);
  });

  it('returns -1 when a < b', () => {
    expect(timingSafeCompare('apple', 'banana')).toBe(-1);
  });

  it('returns 1 when a > b', () => {
    expect(timingSafeCompare('banana', 'apple')).toBe(1);
  });

  it('returns -1 when a is a prefix of b', () => {
    expect(timingSafeCompare('abc', 'abcd')).toBe(-1);
  });

  it('returns 1 when b is a prefix of a', () => {
    expect(timingSafeCompare('abcd', 'abc')).toBe(1);
  });

  it('returns 0 for empty strings', () => {
    expect(timingSafeCompare('', '')).toBe(0);
  });

  it('works with Buffers', () => {
    expect(timingSafeCompare(Buffer.from('a'), Buffer.from('b'))).toBe(-1);
    expect(timingSafeCompare(Buffer.from('b'), Buffer.from('a'))).toBe(1);
    expect(timingSafeCompare(Buffer.from('x'), Buffer.from('x'))).toBe(0);
  });

  it('handles mixed Buffer and string', () => {
    expect(timingSafeCompare(Buffer.from('abc'), 'abc')).toBe(0);
  });

  it('returns values only in {-1, 0, 1}', () => {
    const pairs = [
      ['a', 'b'], ['b', 'a'], ['c', 'c'],
      ['hello', 'hell'], ['', 'x'],
    ] as const;
    for (const [a, b] of pairs) {
      const r = timingSafeCompare(a, b);
      expect([-1, 0, 1]).toContain(r);
    }
  });
});
