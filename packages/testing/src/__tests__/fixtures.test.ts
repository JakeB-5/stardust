/**
 * @stardust/testing - fixtures.test.ts
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { FixtureManager, fake, fixtures } from '../fixtures.js';

describe('FixtureManager', () => {
  let fm: FixtureManager;

  beforeEach(() => {
    fm = new FixtureManager();
  });

  describe('define()', () => {
    it('registers a fixture factory', () => {
      fm.define('item', (seq) => ({ id: seq, name: `Item ${seq}` }));
      expect(fm.has('item')).toBe(true);
    });

    it('returns this for chaining', () => {
      const result = fm.define('x', () => ({}));
      expect(result).toBe(fm);
    });
  });

  describe('has()', () => {
    it('returns false for undefined fixture', () => {
      expect(fm.has('missing')).toBe(false);
    });

    it('returns true after define()', () => {
      fm.define('widget', () => ({}));
      expect(fm.has('widget')).toBe(true);
    });
  });

  describe('create()', () => {
    beforeEach(() => {
      fm.define<{ id: number; name: string }>('user', (seq) => ({
        id: seq,
        name: `User ${seq}`,
      }));
    });

    it('creates a fixture using factory', () => {
      const u = fm.create<{ id: number; name: string }>('user');
      expect(u.name).toContain('User');
      expect(typeof u.id).toBe('number');
    });

    it('applies overrides on top of factory output', () => {
      const u = fm.create<{ id: number; name: string }>('user', { name: 'Custom Name' });
      expect(u.name).toBe('Custom Name');
    });

    it('increments sequence on each create()', () => {
      fm.resetSequence('user');
      const a = fm.create<{ id: number; name: string }>('user');
      const b = fm.create<{ id: number; name: string }>('user');
      expect(b.id).toBeGreaterThan(a.id);
    });

    it('throws when fixture not defined', () => {
      expect(() => fm.create('nonexistent')).toThrow("Fixture 'nonexistent' is not defined");
    });
  });

  describe('createMany()', () => {
    beforeEach(() => {
      fm.define<{ id: number; value: string }>('item', (seq) => ({
        id: seq,
        value: `item-${seq}`,
      }));
    });

    it('creates correct number of fixtures', () => {
      const items = fm.createMany<{ id: number; value: string }>('item', 5);
      expect(items).toHaveLength(5);
    });

    it('each fixture has unique sequence id', () => {
      fm.resetSequence('item');
      const items = fm.createMany<{ id: number; value: string }>('item', 3);
      const ids = items.map((i) => i.id);
      const unique = new Set(ids);
      expect(unique.size).toBe(3);
    });

    it('applies overrides to all items', () => {
      const items = fm.createMany<{ id: number; value: string }>('item', 3, { value: 'override' });
      expect(items.every((i) => i.value === 'override')).toBe(true);
    });

    it('returns empty array for count 0', () => {
      const items = fm.createMany('item', 0);
      expect(items).toHaveLength(0);
    });
  });

  describe('sequence()', () => {
    it('returns 0 before any creates', () => {
      fm.define('fresh', () => ({}));
      fm.resetSequence('fresh');
      expect(fm.sequence('fresh')).toBe(0);
    });

    it('reflects current sequence after creates', () => {
      fm.define('tracked', (seq) => ({ seq }));
      fm.resetSequence('tracked');
      fm.create('tracked');
      fm.create('tracked');
      expect(fm.sequence('tracked')).toBe(2);
    });
  });

  describe('resetSequence()', () => {
    it('resets sequence to 0', () => {
      fm.define('r', (seq) => ({ seq }));
      fm.create('r');
      fm.create('r');
      fm.resetSequence('r');
      expect(fm.sequence('r')).toBe(0);
    });

    it('returns this for chaining', () => {
      fm.define('r', () => ({}));
      expect(fm.resetSequence('r')).toBe(fm);
    });
  });

  describe('resetAll()', () => {
    it('resets all sequences', () => {
      fm.define('a', (seq) => ({ seq }));
      fm.define('b', (seq) => ({ seq }));
      fm.create('a');
      fm.create('b');
      fm.resetAll();
      expect(fm.sequence('a')).toBe(0);
      expect(fm.sequence('b')).toBe(0);
    });

    it('returns this for chaining', () => {
      expect(fm.resetAll()).toBe(fm);
    });
  });

  describe('remove()', () => {
    it('removes a fixture definition', () => {
      fm.define('temp', () => ({}));
      fm.remove('temp');
      expect(fm.has('temp')).toBe(false);
    });

    it('returns this for chaining', () => {
      fm.define('d', () => ({}));
      expect(fm.remove('d')).toBe(fm);
    });
  });
});

describe('fake namespace', () => {
  beforeEach(() => {
    fake.setSeed(12345);
  });

  describe('name()', () => {
    it('returns a non-empty string', () => {
      expect(typeof fake.name()).toBe('string');
      expect(fake.name().length).toBeGreaterThan(0);
    });

    it('contains a space (first + last name)', () => {
      expect(fake.name()).toContain(' ');
    });
  });

  describe('firstName()', () => {
    it('returns a string', () => {
      expect(typeof fake.firstName()).toBe('string');
    });
  });

  describe('lastName()', () => {
    it('returns a string', () => {
      expect(typeof fake.lastName()).toBe('string');
    });
  });

  describe('email()', () => {
    it('contains @ symbol', () => {
      expect(fake.email()).toContain('@');
    });

    it('contains a dot in domain', () => {
      const email = fake.email();
      const domain = email.split('@')[1]!;
      expect(domain).toContain('.');
    });

    it('is lowercase', () => {
      const email = fake.email();
      expect(email).toBe(email.toLowerCase());
    });
  });

  describe('uuid()', () => {
    it('matches UUID v4 format', () => {
      const uuid = fake.uuid();
      expect(uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    });

    it('generates different UUIDs each call', () => {
      const a = fake.uuid();
      const b = fake.uuid();
      expect(a).not.toBe(b);
    });
  });

  describe('url()', () => {
    it('starts with https://', () => {
      expect(fake.url()).toMatch(/^https:\/\//);
    });

    it('appends path when provided', () => {
      const url = fake.url('/users/1');
      expect(url).toContain('/users/1');
    });
  });

  describe('number()', () => {
    it('returns a number within range', () => {
      for (let i = 0; i < 10; i++) {
        const n = fake.number(1, 10);
        expect(n).toBeGreaterThanOrEqual(1);
        expect(n).toBeLessThanOrEqual(10);
      }
    });

    it('defaults to 0-1000 range', () => {
      const n = fake.number();
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(1000);
    });
  });

  describe('float()', () => {
    it('returns float within range', () => {
      const f = fake.float(0, 1);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThanOrEqual(1);
    });

    it('respects decimals parameter', () => {
      const f = fake.float(0, 1, 3);
      const decimalPart = String(f).split('.')[1] ?? '';
      expect(decimalPart.length).toBeLessThanOrEqual(3);
    });
  });

  describe('boolean()', () => {
    it('returns true or false', () => {
      const b = fake.boolean();
      expect(typeof b).toBe('boolean');
    });
  });

  describe('date()', () => {
    it('returns a Date object', () => {
      expect(fake.date()).toBeInstanceOf(Date);
    });

    it('future date is after now', () => {
      const before = Date.now();
      const d = fake.date({ future: true });
      expect(d.getTime()).toBeGreaterThanOrEqual(before);
    });

    it('past date is before now', () => {
      const after = Date.now();
      const d = fake.date({ past: true });
      expect(d.getTime()).toBeLessThanOrEqual(after);
    });
  });

  describe('paragraph()', () => {
    it('returns non-empty string', () => {
      expect(fake.paragraph().length).toBeGreaterThan(0);
    });

    it('contains multiple sentences', () => {
      const p = fake.paragraph(3);
      const dots = (p.match(/\./g) ?? []).length;
      expect(dots).toBeGreaterThanOrEqual(3);
    });
  });

  describe('sentence()', () => {
    it('starts with uppercase letter', () => {
      const s = fake.sentence();
      expect(s[0]).toBe(s[0]!.toUpperCase());
    });

    it('ends with period', () => {
      expect(fake.sentence()).toMatch(/\.$/);
    });
  });

  describe('pick()', () => {
    it('returns an element from the array', () => {
      const arr = [1, 2, 3, 4, 5];
      const val = fake.pick(arr);
      expect(arr).toContain(val);
    });

    it('throws on empty array', () => {
      expect(() => fake.pick([])).toThrow();
    });
  });

  describe('shuffle()', () => {
    it('returns array with same elements', () => {
      const arr = [1, 2, 3, 4, 5];
      const shuffled = fake.shuffle(arr);
      expect(shuffled.sort()).toEqual([...arr].sort());
    });

    it('does not mutate original array', () => {
      const arr = [1, 2, 3];
      fake.shuffle(arr);
      expect(arr).toEqual([1, 2, 3]);
    });
  });

  describe('sample()', () => {
    it('returns n elements', () => {
      const arr = [1, 2, 3, 4, 5];
      expect(fake.sample(arr, 3)).toHaveLength(3);
    });

    it('throws when n > array length', () => {
      expect(() => fake.sample([1, 2], 5)).toThrow();
    });

    it('all sampled elements are from original array', () => {
      const arr = ['a', 'b', 'c', 'd'];
      const sampled = fake.sample(arr, 2);
      for (const item of sampled) {
        expect(arr).toContain(item);
      }
    });
  });

  describe('ip()', () => {
    it('matches IPv4 format', () => {
      expect(fake.ip()).toMatch(/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/);
    });
  });

  describe('hex()', () => {
    it('returns hex string of specified length', () => {
      expect(fake.hex(16).length).toBe(16);
    });

    it('contains only hex characters', () => {
      expect(fake.hex(8)).toMatch(/^[0-9a-f]+$/);
    });
  });

  describe('slug()', () => {
    it('contains hyphens between words', () => {
      expect(fake.slug(3)).toMatch(/^[a-z]+-[a-z]+-[a-z]+$/);
    });
  });

  describe('username()', () => {
    it('returns non-empty lowercase string', () => {
      const u = fake.username();
      expect(u.length).toBeGreaterThan(0);
      expect(u).toBe(u.toLowerCase());
    });
  });

  describe('phone()', () => {
    it('starts with +1', () => {
      expect(fake.phone()).toMatch(/^\+1-/);
    });
  });

  describe('word()', () => {
    it('returns a non-empty string', () => {
      expect(fake.word().length).toBeGreaterThan(0);
    });
  });

  describe('words()', () => {
    it('returns string with spaces', () => {
      const w = fake.words(3);
      expect(w.split(' ').length).toBe(3);
    });
  });

  describe('setSeed()', () => {
    it('produces deterministic output with same seed', () => {
      fake.setSeed(999);
      const a = fake.name();
      fake.setSeed(999);
      const b = fake.name();
      expect(a).toBe(b);
    });
  });
});

describe('built-in fixtures', () => {
  beforeEach(() => {
    fixtures.resetAll();
  });

  describe('user fixture', () => {
    it('creates a user with id, name, email, createdAt', () => {
      const user = fixtures.create<{ id: number; name: string; email: string; createdAt: Date }>('user');
      expect(typeof user.id).toBe('number');
      expect(typeof user.name).toBe('string');
      expect(user.email).toContain('@');
      expect(user.createdAt).toBeInstanceOf(Date);
    });

    it('applies overrides', () => {
      const user = fixtures.create<{ id: number; name: string; email: string; createdAt: Date }>('user', {
        name: 'Test User',
        email: 'test@example.com',
      });
      expect(user.name).toBe('Test User');
      expect(user.email).toBe('test@example.com');
    });
  });

  describe('post fixture', () => {
    it('creates a post with id, title, body, createdAt', () => {
      const post = fixtures.create<{ id: string; title: string; body: string; createdAt: Date }>('post');
      expect(typeof post.id).toBe('string');
      expect(typeof post.title).toBe('string');
      expect(typeof post.body).toBe('string');
      expect(post.createdAt).toBeInstanceOf(Date);
    });
  });
});
