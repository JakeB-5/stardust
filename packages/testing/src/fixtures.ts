/**
 * @stardust/testing - Test Fixtures
 *
 * FixtureManager for defining and creating typed test fixtures,
 * plus a `fake` namespace of data generators.
 */

import type { FixtureFactory } from './types.js';

// ---------------------------------------------------------------------------
// Sequences
// ---------------------------------------------------------------------------

const sequences = new Map<string, number>();

function nextSequence(name: string): number {
  const current = sequences.get(name) ?? 0;
  const next = current + 1;
  sequences.set(name, next);
  return next;
}

function resetSequence(name: string): void {
  sequences.delete(name);
}

function resetAllSequences(): void {
  sequences.clear();
}

// ---------------------------------------------------------------------------
// FixtureManager
// ---------------------------------------------------------------------------

export class FixtureManager {
  private definitions = new Map<string, FixtureFactory<unknown>>();

  /**
   * Define a fixture factory by name.
   *
   * @example
   * fixtures.define('user', (seq, overrides) => ({
   *   id: seq,
   *   name: `User ${seq}`,
   *   email: `user${seq}@example.com`,
   *   ...overrides,
   * }));
   */
  define<T>(name: string, factory: FixtureFactory<T>): this {
    this.definitions.set(name, factory as FixtureFactory<unknown>);
    return this;
  }

  /**
   * Create a single fixture, optionally with overrides.
   */
  create<T>(name: string, overrides: Partial<T> = {}): T {
    const factory = this.definitions.get(name);
    if (!factory) {
      throw new Error(`Fixture '${name}' is not defined. Call define('${name}', ...) first.`);
    }
    const seq = nextSequence(name);
    const result = (factory as FixtureFactory<T>)(seq, overrides);
    return { ...result, ...overrides };
  }

  /**
   * Create multiple fixtures.
   */
  createMany<T>(name: string, count: number, overrides: Partial<T> = {}): T[] {
    return Array.from({ length: count }, () => this.create<T>(name, overrides));
  }

  /**
   * Get the current sequence value for a fixture (without incrementing).
   */
  sequence(name: string): number {
    return sequences.get(name) ?? 0;
  }

  /**
   * Reset sequence for a specific fixture.
   */
  resetSequence(name: string): this {
    resetSequence(name);
    return this;
  }

  /**
   * Reset all sequences.
   */
  resetAll(): this {
    resetAllSequences();
    return this;
  }

  /**
   * Check whether a fixture is defined.
   */
  has(name: string): boolean {
    return this.definitions.has(name);
  }

  /**
   * Remove a fixture definition.
   */
  remove(name: string): this {
    this.definitions.delete(name);
    return this;
  }
}

// ---------------------------------------------------------------------------
// PRNG (seeded for determinism)
// ---------------------------------------------------------------------------

let seed = 42;

function rand(): number {
  // xorshift32
  seed ^= seed << 13;
  seed ^= seed >> 17;
  seed ^= seed << 5;
  return (seed >>> 0) / 0xffffffff;
}

function randInt(min: number, max: number): number {
  return Math.floor(rand() * (max - min + 1)) + min;
}

// ---------------------------------------------------------------------------
// Name / word lists
// ---------------------------------------------------------------------------

const FIRST_NAMES = [
  'Alice', 'Bob', 'Carol', 'Dave', 'Eve', 'Frank', 'Grace', 'Heidi',
  'Ivan', 'Judy', 'Mallory', 'Oscar', 'Peggy', 'Rupert', 'Sybil', 'Trent',
  'Victor', 'Wendy', 'Xavier', 'Yvonne', 'Zara', 'Aaron', 'Beth', 'Chris',
  'Diana', 'Eric', 'Fiona', 'George', 'Hannah', 'Ian', 'Julia',
];

const LAST_NAMES = [
  'Smith', 'Jones', 'Williams', 'Brown', 'Davis', 'Miller', 'Wilson',
  'Moore', 'Taylor', 'Anderson', 'Thomas', 'Jackson', 'White', 'Harris',
  'Martin', 'Thompson', 'Garcia', 'Martinez', 'Robinson', 'Clark',
  'Rodriguez', 'Lewis', 'Lee', 'Walker', 'Hall', 'Allen', 'Young',
];

const DOMAINS = [
  'example.com', 'test.org', 'sample.net', 'demo.io', 'placeholder.dev',
  'mock.test', 'fake.email', 'acme.com', 'widgets.co', 'company.org',
];

const TLDS = ['com', 'org', 'net', 'io', 'dev', 'co', 'app', 'xyz'];

const LOREM_WORDS = [
  'lorem', 'ipsum', 'dolor', 'sit', 'amet', 'consectetur', 'adipiscing',
  'elit', 'sed', 'do', 'eiusmod', 'tempor', 'incididunt', 'ut', 'labore',
  'et', 'dolore', 'magna', 'aliqua', 'enim', 'ad', 'minim', 'veniam',
  'quis', 'nostrud', 'exercitation', 'ullamco', 'laboris', 'nisi', 'aliquip',
  'commodo', 'consequat', 'duis', 'aute', 'irure', 'in', 'reprehenderit',
  'voluptate', 'velit', 'esse', 'cillum', 'fugiat', 'nulla', 'pariatur',
  'excepteur', 'sint', 'occaecat', 'cupidatat', 'non', 'proident', 'sunt',
  'culpa', 'qui', 'officia', 'deserunt', 'mollit', 'anim', 'id', 'est',
];

const HEX_CHARS = '0123456789abcdef';

const SLUG_WORDS = [
  'awesome', 'bright', 'calm', 'dynamic', 'electric', 'fast', 'golden',
  'happy', 'iron', 'jade', 'keen', 'lively', 'modern', 'nimble', 'oak',
  'prime', 'quick', 'rapid', 'silver', 'turbo', 'ultra', 'vibrant', 'witty',
  'xenial', 'yellow', 'zesty', 'alpha', 'beta', 'cosmic', 'digital', 'echo',
];

// ---------------------------------------------------------------------------
// fake namespace
// ---------------------------------------------------------------------------

export const fake = {
  /**
   * Generate a random full name.
   */
  name(): string {
    const first = FIRST_NAMES[randInt(0, FIRST_NAMES.length - 1)] ?? 'Alice';
    const last = LAST_NAMES[randInt(0, LAST_NAMES.length - 1)] ?? 'Smith';
    return `${first} ${last}`;
  },

  /**
   * Generate a random first name.
   */
  firstName(): string {
    return FIRST_NAMES[randInt(0, FIRST_NAMES.length - 1)] ?? 'Alice';
  },

  /**
   * Generate a random last name.
   */
  lastName(): string {
    return LAST_NAMES[randInt(0, LAST_NAMES.length - 1)] ?? 'Smith';
  },

  /**
   * Generate a random email address.
   */
  email(): string {
    const first = FIRST_NAMES[randInt(0, FIRST_NAMES.length - 1)]?.toLowerCase() ?? 'alice';
    const last = LAST_NAMES[randInt(0, LAST_NAMES.length - 1)]?.toLowerCase() ?? 'smith';
    const domain = DOMAINS[randInt(0, DOMAINS.length - 1)] ?? 'example.com';
    const n = randInt(1, 99);
    return `${first}.${last}${n}@${domain}`;
  },

  /**
   * Generate a UUID v4 (random).
   */
  uuid(): string {
    const hex = () => randInt(0, 15).toString(16);
    const seg = (n: number) => Array.from({ length: n }, hex).join('');
    return `${seg(8)}-${seg(4)}-4${seg(3)}-${['8', '9', 'a', 'b'][randInt(0, 3)]}${seg(3)}-${seg(12)}`;
  },

  /**
   * Generate a random URL.
   */
  url(path?: string): string {
    const subdomain = SLUG_WORDS[randInt(0, SLUG_WORDS.length - 1)] ?? 'app';
    const tld = TLDS[randInt(0, TLDS.length - 1)] ?? 'com';
    const base = `https://${subdomain}.${tld}`;
    return path ? `${base}/${path.replace(/^\//, '')}` : base;
  },

  /**
   * Generate a random integer within a range (inclusive).
   */
  number(min = 0, max = 1000): number {
    return randInt(min, max);
  },

  /**
   * Generate a random float within a range.
   */
  float(min = 0, max = 1, decimals = 2): number {
    const val = min + rand() * (max - min);
    return parseFloat(val.toFixed(decimals));
  },

  /**
   * Generate a random boolean.
   */
  boolean(): boolean {
    return rand() > 0.5;
  },

  /**
   * Generate a random date.
   */
  date(options?: { min?: Date; max?: Date; future?: boolean; past?: boolean }): Date {
    const now = Date.now();
    let min: number;
    let max: number;

    if (options?.future) {
      min = now;
      max = now + 365 * 24 * 60 * 60 * 1000;
    } else if (options?.past) {
      min = now - 365 * 24 * 60 * 60 * 1000;
      max = now;
    } else {
      min = options?.min?.getTime() ?? now - 365 * 24 * 60 * 60 * 1000;
      max = options?.max?.getTime() ?? now + 365 * 24 * 60 * 60 * 1000;
    }

    return new Date(min + rand() * (max - min));
  },

  /**
   * Generate a paragraph of lorem ipsum text.
   */
  paragraph(sentenceCount = 4): string {
    return Array.from({ length: sentenceCount }, () => fake.sentence()).join(' ');
  },

  /**
   * Generate a single sentence of lorem ipsum text.
   */
  sentence(wordCount?: number): string {
    const count = wordCount ?? randInt(6, 14);
    const words = Array.from({ length: count }, () => {
      return LOREM_WORDS[randInt(0, LOREM_WORDS.length - 1)] ?? 'lorem';
    });
    const text = words.join(' ');
    return text.charAt(0).toUpperCase() + text.slice(1) + '.';
  },

  /**
   * Pick a random element from an array.
   */
  pick<T>(array: T[]): T {
    if (array.length === 0) throw new Error('Cannot pick from empty array');
    return array[randInt(0, array.length - 1)] as T;
  },

  /**
   * Shuffle an array (returns a new array).
   */
  shuffle<T>(array: T[]): T[] {
    const result = [...array];
    for (let i = result.length - 1; i > 0; i--) {
      const j = randInt(0, i);
      const tmp = result[i];
      result[i] = result[j] as T;
      result[j] = tmp as T;
    }
    return result;
  },

  /**
   * Sample n elements from an array without replacement.
   */
  sample<T>(array: T[], n: number): T[] {
    if (n > array.length) throw new Error(`Cannot sample ${n} from array of length ${array.length}`);
    return fake.shuffle(array).slice(0, n);
  },

  /**
   * Generate a random IPv4 address.
   */
  ip(): string {
    return Array.from({ length: 4 }, () => randInt(0, 255)).join('.');
  },

  /**
   * Generate a random hex string.
   */
  hex(length = 8): string {
    return Array.from({ length }, () => HEX_CHARS[randInt(0, 15)] ?? '0').join('');
  },

  /**
   * Generate a URL-friendly slug.
   */
  slug(wordCount = 3): string {
    return Array.from({ length: wordCount }, () => {
      return SLUG_WORDS[randInt(0, SLUG_WORDS.length - 1)] ?? 'word';
    }).join('-');
  },

  /**
   * Generate a random username.
   */
  username(): string {
    const first = FIRST_NAMES[randInt(0, FIRST_NAMES.length - 1)]?.toLowerCase() ?? 'user';
    const n = randInt(10, 999);
    return `${first}${n}`;
  },

  /**
   * Generate a random phone number.
   */
  phone(): string {
    const area = randInt(200, 999);
    const prefix = randInt(200, 999);
    const line = randInt(1000, 9999);
    return `+1-${area}-${prefix}-${line}`;
  },

  /**
   * Generate a random word.
   */
  word(): string {
    return LOREM_WORDS[randInt(0, LOREM_WORDS.length - 1)] ?? 'lorem';
  },

  /**
   * Generate random words.
   */
  words(count = 3): string {
    return Array.from({ length: count }, () => fake.word()).join(' ');
  },

  /**
   * Seed the PRNG for deterministic output.
   */
  setSeed(newSeed: number): void {
    seed = newSeed;
  },
};

// ---------------------------------------------------------------------------
// Default fixture manager instance
// ---------------------------------------------------------------------------

export const fixtures = new FixtureManager();

// Register some common built-in fixtures
fixtures.define<{ id: number; name: string; email: string; createdAt: Date }>(
  'user',
  (seq) => ({
    id: seq,
    name: fake.name(),
    email: fake.email(),
    createdAt: new Date(),
  }),
);

fixtures.define<{ id: string; title: string; body: string; createdAt: Date }>(
  'post',
  (seq) => ({
    id: fake.uuid(),
    title: fake.sentence(5).replace('.', ''),
    body: fake.paragraph(),
    createdAt: new Date(),
  }),
);

export { FixtureManager as FixtureManagerClass };
