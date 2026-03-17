/**
 * Tests for CronExpression parser
 */

import { describe, it, expect } from 'vitest';
import { CronExpression, parseCron } from '../cron.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeDate(y: number, mo: number, d: number, h: number, m: number, s = 0): Date {
  return new Date(y, mo - 1, d, h, m, s, 0);
}

// ---------------------------------------------------------------------------
// Construction
// ---------------------------------------------------------------------------

describe('CronExpression – construction', () => {
  it('parses a standard 5-field expression', () => {
    expect(() => new CronExpression('0 0 * * *')).not.toThrow();
  });

  it('parses a 6-field expression (with seconds)', () => {
    expect(() => new CronExpression('0 0 0 * * *')).not.toThrow();
  });

  it('throws on wrong number of fields', () => {
    expect(() => new CronExpression('* * * *')).toThrow();
    expect(() => new CronExpression('* * * * * * *')).toThrow();
  });

  it('throws on out-of-range values', () => {
    expect(() => new CronExpression('60 * * * *')).toThrow(); // minute 60
    expect(() => new CronExpression('* 25 * * *')).toThrow(); // hour 25
  });
});

// ---------------------------------------------------------------------------
// Special strings
// ---------------------------------------------------------------------------

describe('CronExpression – special strings', () => {
  it('@daily fires at midnight', () => {
    const c = new CronExpression('@daily');
    const from = makeDate(2024, 1, 1, 12, 0, 0);
    const next = c.next(from);
    expect(next.getHours()).toBe(0);
    expect(next.getMinutes()).toBe(0);
    expect(next.getDate()).toBe(2);
  });

  it('@hourly fires at start of next hour', () => {
    const c = new CronExpression('@hourly');
    const from = makeDate(2024, 1, 1, 12, 30, 0);
    const next = c.next(from);
    expect(next.getHours()).toBe(13);
    expect(next.getMinutes()).toBe(0);
  });

  it('@yearly fires on Jan 1 at midnight', () => {
    const c = new CronExpression('@yearly');
    const from = makeDate(2024, 6, 1, 0, 0, 0);
    const next = c.next(from);
    expect(next.getFullYear()).toBe(2025);
    expect(next.getMonth()).toBe(0); // Jan
    expect(next.getDate()).toBe(1);
  });

  it('@monthly fires on the 1st', () => {
    const c = new CronExpression('@monthly');
    const from = makeDate(2024, 1, 15, 0, 0, 0);
    const next = c.next(from);
    expect(next.getDate()).toBe(1);
    expect(next.getMonth()).toBe(1); // Feb
  });

  it('@weekly fires on Sunday', () => {
    const c = new CronExpression('@weekly');
    const from = makeDate(2024, 1, 3, 0, 0, 0); // Wednesday
    const next = c.next(from);
    expect(next.getDay()).toBe(0); // Sunday
  });
});

// ---------------------------------------------------------------------------
// matches()
// ---------------------------------------------------------------------------

describe('CronExpression – matches()', () => {
  it('matches every minute (* * * * *)', () => {
    const c = new CronExpression('* * * * *');
    expect(c.matches(makeDate(2024, 3, 15, 10, 30, 0))).toBe(true);
    expect(c.matches(makeDate(2024, 3, 15, 23, 59, 0))).toBe(true);
  });

  it('matches specific minute and hour', () => {
    const c = new CronExpression('30 9 * * *');
    expect(c.matches(makeDate(2024, 3, 15, 9, 30, 0))).toBe(true);
    expect(c.matches(makeDate(2024, 3, 15, 9, 31, 0))).toBe(false);
    expect(c.matches(makeDate(2024, 3, 15, 10, 30, 0))).toBe(false);
  });

  it('matches day of month', () => {
    const c = new CronExpression('0 0 15 * *');
    expect(c.matches(makeDate(2024, 3, 15, 0, 0, 0))).toBe(true);
    expect(c.matches(makeDate(2024, 3, 16, 0, 0, 0))).toBe(false);
  });

  it('matches month by number', () => {
    const c = new CronExpression('0 0 1 6 *');
    expect(c.matches(makeDate(2024, 6, 1, 0, 0, 0))).toBe(true);
    expect(c.matches(makeDate(2024, 7, 1, 0, 0, 0))).toBe(false);
  });

  it('matches day of week', () => {
    const c = new CronExpression('0 0 * * 1'); // Monday
    const monday = makeDate(2024, 1, 1, 0, 0, 0); // Jan 1 2024 is Monday
    expect(c.matches(monday)).toBe(true);
    const tuesday = makeDate(2024, 1, 2, 0, 0, 0);
    expect(c.matches(tuesday)).toBe(false);
  });

  it('matches ranges', () => {
    const c = new CronExpression('0 9-17 * * *');
    expect(c.matches(makeDate(2024, 1, 1, 9, 0, 0))).toBe(true);
    expect(c.matches(makeDate(2024, 1, 1, 17, 0, 0))).toBe(true);
    expect(c.matches(makeDate(2024, 1, 1, 18, 0, 0))).toBe(false);
  });

  it('matches step values', () => {
    const c = new CronExpression('*/15 * * * *');
    expect(c.matches(makeDate(2024, 1, 1, 0, 0, 0))).toBe(true);
    expect(c.matches(makeDate(2024, 1, 1, 0, 15, 0))).toBe(true);
    expect(c.matches(makeDate(2024, 1, 1, 0, 30, 0))).toBe(true);
    expect(c.matches(makeDate(2024, 1, 1, 0, 45, 0))).toBe(true);
    expect(c.matches(makeDate(2024, 1, 1, 0, 7, 0))).toBe(false);
  });

  it('matches comma-separated values', () => {
    const c = new CronExpression('0 8,12,18 * * *');
    expect(c.matches(makeDate(2024, 1, 1, 8, 0, 0))).toBe(true);
    expect(c.matches(makeDate(2024, 1, 1, 12, 0, 0))).toBe(true);
    expect(c.matches(makeDate(2024, 1, 1, 18, 0, 0))).toBe(true);
    expect(c.matches(makeDate(2024, 1, 1, 10, 0, 0))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// next()
// ---------------------------------------------------------------------------

describe('CronExpression – next()', () => {
  it('returns next occurrence after from', () => {
    const c = new CronExpression('0 * * * *'); // every hour at :00
    const from = makeDate(2024, 1, 1, 10, 30, 0);
    const next = c.next(from);
    expect(next.getHours()).toBe(11);
    expect(next.getMinutes()).toBe(0);
  });

  it('advances to next day when needed', () => {
    const c = new CronExpression('0 0 * * *'); // midnight
    const from = makeDate(2024, 1, 1, 0, 1, 0);
    const next = c.next(from);
    expect(next.getDate()).toBe(2);
    expect(next.getHours()).toBe(0);
  });

  it('returns a date after from (exclusive)', () => {
    const c = new CronExpression('0 12 * * *');
    const from = makeDate(2024, 1, 1, 12, 0, 0);
    const next = c.next(from);
    // Should be next day, not the same moment
    expect(next.getTime()).toBeGreaterThan(from.getTime());
  });

  it('handles 6-field expressions', () => {
    const c = new CronExpression('30 0 * * * *'); // every minute at :30s
    const from = makeDate(2024, 1, 1, 10, 5, 0);
    const next = c.next(from);
    expect(next.getSeconds()).toBe(30);
  });
});

// ---------------------------------------------------------------------------
// prev()
// ---------------------------------------------------------------------------

describe('CronExpression – prev()', () => {
  it('returns previous occurrence before from', () => {
    const c = new CronExpression('0 * * * *');
    const from = makeDate(2024, 1, 1, 10, 30, 0);
    const prev = c.prev(from);
    expect(prev.getHours()).toBe(10);
    expect(prev.getMinutes()).toBe(0);
  });

  it('returns a date before from (exclusive)', () => {
    const c = new CronExpression('0 12 * * *');
    const from = makeDate(2024, 1, 5, 12, 0, 0);
    const prev = c.prev(from);
    expect(prev.getTime()).toBeLessThan(from.getTime());
  });
});

// ---------------------------------------------------------------------------
// describe() and toString()
// ---------------------------------------------------------------------------

describe('CronExpression – describe() and toString()', () => {
  it('describe() returns a readable string', () => {
    const c = new CronExpression('0 9 * * 1-5');
    const d = c.describe();
    expect(typeof d).toBe('string');
    expect(d.length).toBeGreaterThan(0);
  });

  it('toString() returns the original expression', () => {
    const expr = '0 9 * * 1-5';
    const c = new CronExpression(expr);
    expect(c.toString()).toBe(expr);
  });
});

// ---------------------------------------------------------------------------
// parseCron helper
// ---------------------------------------------------------------------------

describe('parseCron', () => {
  it('returns a CronExpression instance', () => {
    const c = parseCron('* * * * *');
    expect(c).toBeInstanceOf(CronExpression);
  });

  it('throws for invalid expression', () => {
    expect(() => parseCron('invalid')).toThrow();
  });
});
