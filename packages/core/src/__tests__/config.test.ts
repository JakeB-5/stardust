import { describe, it, expect } from 'vitest';
import { ConfigManager } from '../config.js';
import { ConfigError } from '../errors.js';

// ---------------------------------------------------------------------------
// Basic get / set
// ---------------------------------------------------------------------------
describe('ConfigManager - basic get/set', () => {
  it('returns undefined for unknown path', () => {
    const c = new ConfigManager();
    expect(c.get('nonexistent')).toBeUndefined();
  });

  it('returns defaultValue for missing path', () => {
    const c = new ConfigManager();
    expect(c.get('missing', 'default')).toBe('default');
  });

  it('set() stores a value at a dot-notation path', () => {
    const c = new ConfigManager();
    c.set('app.name', 'myapp');
    expect(c.get('app.name')).toBe('myapp');
  });

  it('set() overrides existing values', () => {
    const c = new ConfigManager();
    c.loadObject({ port: 3000 });
    c.set('port', 4000);
    expect(c.get('port')).toBe(4000);
  });

  it('unset() removes a programmatic override', () => {
    const c = new ConfigManager();
    c.loadObject({ port: 3000 });
    c.set('port', 4000);
    c.unset('port');
    expect(c.get('port')).toBe(3000);
  });

  it('unset() returns false for non-existent key', () => {
    const c = new ConfigManager();
    expect(c.unset('missing')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// loadObject
// ---------------------------------------------------------------------------
describe('ConfigManager - loadObject()', () => {
  it('loads plain object data', () => {
    const c = new ConfigManager();
    c.loadObject({ host: 'localhost', port: 5432 });
    expect(c.get('host')).toBe('localhost');
    expect(c.get('port')).toBe(5432);
  });

  it('merges multiple sources', () => {
    const c = new ConfigManager();
    c.loadObject({ a: 1 });
    c.loadObject({ b: 2 });
    expect(c.get('a')).toBe(1);
    expect(c.get('b')).toBe(2);
  });

  it('higher priority source overrides lower', () => {
    const c = new ConfigManager();
    c.loadObject({ val: 'low' }, 'low', 0);
    c.loadObject({ val: 'high' }, 'high', 5);
    expect(c.get('val')).toBe('high');
  });

  it('returns this for chaining', () => {
    const c = new ConfigManager();
    expect(c.loadObject({})).toBe(c);
  });
});

// ---------------------------------------------------------------------------
// Typed getters
// ---------------------------------------------------------------------------
describe('ConfigManager - getString()', () => {
  it('returns string values', () => {
    const c = new ConfigManager();
    c.loadObject({ name: 'alice' });
    expect(c.getString('name')).toBe('alice');
  });

  it('coerces numbers to strings', () => {
    const c = new ConfigManager();
    c.loadObject({ port: 3000 });
    expect(c.getString('port')).toBe('3000');
  });

  it('returns defaultValue when missing', () => {
    const c = new ConfigManager();
    expect(c.getString('missing', 'default')).toBe('default');
  });
});

describe('ConfigManager - getNumber()', () => {
  it('returns numeric values', () => {
    const c = new ConfigManager();
    c.loadObject({ port: 3000 });
    expect(c.getNumber('port')).toBe(3000);
  });

  it('coerces string numerics', () => {
    const c = new ConfigManager();
    c.loadObject({ port: '8080' });
    expect(c.getNumber('port')).toBe(8080);
  });

  it('returns defaultValue when missing', () => {
    const c = new ConfigManager();
    expect(c.getNumber('missing', 42)).toBe(42);
  });

  it('throws ConfigError for non-numeric string', () => {
    const c = new ConfigManager();
    c.loadObject({ port: 'abc' });
    expect(() => c.getNumber('port')).toThrow(ConfigError);
  });
});

describe('ConfigManager - getBoolean()', () => {
  it('returns true/false for boolean values', () => {
    const c = new ConfigManager();
    c.loadObject({ debug: true, verbose: false });
    expect(c.getBoolean('debug')).toBe(true);
    expect(c.getBoolean('verbose')).toBe(false);
  });

  it('coerces "true"/"false" strings', () => {
    const c = new ConfigManager();
    c.loadObject({ flag1: 'true', flag2: 'false' });
    expect(c.getBoolean('flag1')).toBe(true);
    expect(c.getBoolean('flag2')).toBe(false);
  });

  it('coerces "1"/"0" strings', () => {
    const c = new ConfigManager();
    c.loadObject({ flag1: '1', flag2: '0' });
    expect(c.getBoolean('flag1')).toBe(true);
    expect(c.getBoolean('flag2')).toBe(false);
  });

  it('coerces "yes"/"no" strings', () => {
    const c = new ConfigManager();
    c.loadObject({ flag1: 'yes', flag2: 'no' });
    expect(c.getBoolean('flag1')).toBe(true);
    expect(c.getBoolean('flag2')).toBe(false);
  });

  it('throws ConfigError for invalid boolean string', () => {
    const c = new ConfigManager();
    c.loadObject({ flag: 'maybe' });
    expect(() => c.getBoolean('flag')).toThrow(ConfigError);
  });
});

describe('ConfigManager - getObject()', () => {
  it('returns nested object', () => {
    const c = new ConfigManager();
    c.loadObject({ db: { host: 'localhost' } });
    expect(c.getObject('db')).toEqual({ host: 'localhost' });
  });

  it('throws ConfigError when value is not an object', () => {
    const c = new ConfigManager();
    c.loadObject({ db: 'not-an-object' });
    expect(() => c.getObject('db')).toThrow(ConfigError);
  });
});

describe('ConfigManager - getArray()', () => {
  it('returns array values', () => {
    const c = new ConfigManager();
    c.loadObject({ tags: ['a', 'b', 'c'] });
    expect(c.getArray('tags')).toEqual(['a', 'b', 'c']);
  });

  it('splits comma-separated strings', () => {
    const c = new ConfigManager();
    c.loadObject({ tags: 'a, b, c' });
    expect(c.getArray('tags')).toEqual(['a', 'b', 'c']);
  });
});

// ---------------------------------------------------------------------------
// Required getters
// ---------------------------------------------------------------------------
describe('ConfigManager - required getters', () => {
  it('getRequired() returns value when present', () => {
    const c = new ConfigManager();
    c.loadObject({ key: 'value' });
    expect(c.getRequired('key')).toBe('value');
  });

  it('getRequired() throws ConfigError when absent', () => {
    const c = new ConfigManager();
    expect(() => c.getRequired('missing')).toThrow(ConfigError);
  });

  it('getRequiredString() returns string', () => {
    const c = new ConfigManager();
    c.loadObject({ name: 'alice' });
    expect(c.getRequiredString('name')).toBe('alice');
  });

  it('getRequiredNumber() returns number', () => {
    const c = new ConfigManager();
    c.loadObject({ port: 3000 });
    expect(c.getRequiredNumber('port')).toBe(3000);
  });

  it('getRequiredBoolean() returns boolean', () => {
    const c = new ConfigManager();
    c.loadObject({ debug: true });
    expect(c.getRequiredBoolean('debug')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Defaults
// ---------------------------------------------------------------------------
describe('ConfigManager - setDefaults()', () => {
  it('provides fallback values', () => {
    const c = new ConfigManager();
    c.setDefaults({ port: 3000, host: 'localhost' });
    expect(c.get('port')).toBe(3000);
  });

  it('defaults are overridden by loaded objects', () => {
    const c = new ConfigManager();
    c.setDefaults({ port: 3000 });
    c.loadObject({ port: 8080 });
    expect(c.get('port')).toBe(8080);
  });
});

// ---------------------------------------------------------------------------
// Schema defaults
// ---------------------------------------------------------------------------
describe('ConfigManager - schema defaults', () => {
  it('fills missing keys from schema defaults', () => {
    const c = new ConfigManager({
      schema: {
        'log.level': { default: 'info' },
      },
    });
    expect(c.get('log.level')).toBe('info');
  });

  it('schema default is not applied when key is explicitly set', () => {
    const c = new ConfigManager({
      schema: { port: { default: 3000 } },
    });
    c.loadObject({ port: 8080 });
    expect(c.get('port')).toBe(8080);
  });
});

// ---------------------------------------------------------------------------
// Namespace support
// ---------------------------------------------------------------------------
describe('ConfigManager - namespace()', () => {
  it('prefixes all path lookups with namespace', () => {
    const c = new ConfigManager();
    c.loadObject({ database: { host: 'db-host', port: 5432 } });
    const db = c.namespace('database');
    expect(db.getString('host')).toBe('db-host');
    expect(db.getNumber('port')).toBe(5432);
  });

  it('nested namespaces work', () => {
    const c = new ConfigManager();
    c.loadObject({ a: { b: { c: 42 } } });
    const ab = c.namespace('a').namespace('b');
    expect(ab.getNumber('c')).toBe(42);
  });
});

// ---------------------------------------------------------------------------
// Environment variable loading
// ---------------------------------------------------------------------------
describe('ConfigManager - loadEnvRecord()', () => {
  it('loads vars with a prefix', () => {
    const c = new ConfigManager();
    c.loadEnvRecord({ APP_HOST: 'myhost', APP_PORT: '3000' }, { prefix: 'APP_' });
    expect(c.getString('host')).toBe('myhost');
    expect(c.getNumber('port')).toBe(3000);
  });

  it('coerces boolean env values', () => {
    const c = new ConfigManager();
    c.loadEnvRecord({ APP_DEBUG: 'true' }, { prefix: 'APP_' });
    expect(c.getBoolean('debug')).toBe(true);
  });

  it('ignores vars that do not match the prefix', () => {
    const c = new ConfigManager();
    c.loadEnvRecord({ OTHER_VAR: 'ignored', APP_KEY: 'value' }, { prefix: 'APP_' });
    expect(c.getString('key')).toBe('value');
    expect(c.get('other')).toBeUndefined();
  });

  it('uses explicit mappings', () => {
    const c = new ConfigManager();
    c.loadEnvRecord(
      { MY_SPECIAL_VAR: 'special' },
      { mappings: { MY_SPECIAL_VAR: 'app.special' } },
    );
    expect(c.getString('app.special')).toBe('special');
  });

  it('handles nested paths via separator', () => {
    const c = new ConfigManager();
    c.loadEnvRecord({ APP_DB_HOST: 'db-host' }, { prefix: 'APP_' });
    expect(c.getString('db.host')).toBe('db-host');
  });
});

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------
describe('ConfigManager - validate()', () => {
  it('passes when all required keys are present', () => {
    const c = new ConfigManager({
      schema: { port: { required: true, type: 'number' } },
    });
    c.loadObject({ port: 3000 });
    expect(() => c.validate()).not.toThrow();
  });

  it('throws ConfigError when a required key is missing', () => {
    const c = new ConfigManager({
      schema: { port: { required: true } },
    });
    expect(() => c.validate()).toThrow(ConfigError);
  });

  it('throws ConfigError when type does not match', () => {
    const c = new ConfigManager({
      schema: { port: { type: 'number' } },
    });
    c.loadObject({ port: 'not-a-number' });
    expect(() => c.validate()).toThrow(ConfigError);
  });

  it('accumulates multiple validation errors', () => {
    const c = new ConfigManager({
      schema: {
        host: { required: true },
        port: { required: true },
      },
    });
    let error: ConfigError | undefined;
    try {
      c.validate();
    } catch (e) {
      error = e as ConfigError;
    }
    expect(error).toBeInstanceOf(ConfigError);
    expect(error?.message).toContain('host');
    expect(error?.message).toContain('port');
  });

  it('runs custom validator', () => {
    const c = new ConfigManager({
      schema: {
        port: {
          type: 'number',
          validator: (v) => {
            if ((v as number) < 1024) throw new Error('Port must be >= 1024');
          },
        },
      },
    });
    c.loadObject({ port: 80 });
    expect(() => c.validate()).toThrow(ConfigError);
  });
});

// ---------------------------------------------------------------------------
// toObject / toStardustConfig
// ---------------------------------------------------------------------------
describe('ConfigManager - toObject()', () => {
  it('returns a deep clone of merged config', () => {
    const c = new ConfigManager();
    c.loadObject({ a: { b: 1 } });
    const obj = c.toObject();
    (obj as { a: { b: number } }).a.b = 99;
    // Original should be unchanged
    expect(c.get('a.b')).toBe(1);
  });
});

describe('ConfigManager - constructor sources option', () => {
  it('accepts sources at construction', () => {
    const c = new ConfigManager({
      sources: [{ name: 'init', data: { x: 42 }, priority: 1 }],
    });
    expect(c.get('x')).toBe(42);
  });
});
