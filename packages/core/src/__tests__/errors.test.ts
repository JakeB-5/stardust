import { describe, it, expect } from 'vitest';
import {
  StardustError,
  NotFoundError,
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  ConflictError,
  TimeoutError,
  InternalError,
  ConfigError,
  ContainerError,
  CircularDependencyError,
  LifecycleError,
  ModuleError,
  deserializeError,
  type SerializedError,
} from '../errors.js';

// ---------------------------------------------------------------------------
// StardustError (base)
// ---------------------------------------------------------------------------
describe('StardustError', () => {
  it('sets name, code, statusCode, and message', () => {
    const e = new StardustError('boom', 'TEST_CODE', 418);
    expect(e.message).toBe('boom');
    expect(e.code).toBe('TEST_CODE');
    expect(e.statusCode).toBe(418);
    expect(e.name).toBe('StardustError');
  });

  it('defaults code to STARDUST_ERROR and statusCode to 500', () => {
    const e = new StardustError('oops');
    expect(e.code).toBe('STARDUST_ERROR');
    expect(e.statusCode).toBe(500);
  });

  it('stores optional details', () => {
    const details = { field: 'email' };
    const e = new StardustError('bad', 'X', 400, details);
    expect(e.details).toEqual(details);
  });

  it('is an instance of Error', () => {
    expect(new StardustError('x')).toBeInstanceOf(Error);
  });

  it('has a stack trace', () => {
    const e = new StardustError('x');
    expect(e.stack).toBeTruthy();
  });

  describe('toJSON()', () => {
    it('serialises core fields', () => {
      const e = new StardustError('msg', 'CODE', 400);
      const json = e.toJSON();
      expect(json.name).toBe('StardustError');
      expect(json.code).toBe('CODE');
      expect(json.message).toBe('msg');
      expect(json.statusCode).toBe(400);
    });

    it('includes details when present', () => {
      const e = new StardustError('msg', 'C', 400, { x: 1 });
      expect(e.toJSON().details).toEqual({ x: 1 });
    });

    it('omits details when absent', () => {
      const e = new StardustError('msg');
      expect(e.toJSON()).not.toHaveProperty('details');
    });

    it('includes stack when includeStack=true', () => {
      const e = new StardustError('msg');
      expect(e.toJSON(true).stack).toBeTruthy();
    });

    it('omits stack by default', () => {
      const e = new StardustError('msg');
      expect(e.toJSON()).not.toHaveProperty('stack');
    });
  });

  describe('isStardustError()', () => {
    it('returns true for StardustError instances', () => {
      expect(StardustError.isStardustError(new StardustError('x'))).toBe(true);
    });

    it('returns true for subclass instances', () => {
      expect(StardustError.isStardustError(new NotFoundError('User'))).toBe(true);
    });

    it('returns false for plain Error', () => {
      expect(StardustError.isStardustError(new Error('x'))).toBe(false);
    });

    it('returns false for non-errors', () => {
      expect(StardustError.isStardustError('string')).toBe(false);
      expect(StardustError.isStardustError(null)).toBe(false);
    });
  });

  describe('from()', () => {
    it('returns the same StardustError unchanged', () => {
      const e = new NotFoundError('Resource');
      expect(StardustError.from(e)).toBe(e);
    });

    it('wraps a plain Error into InternalError', () => {
      const wrapped = StardustError.from(new Error('plain'));
      expect(wrapped).toBeInstanceOf(InternalError);
      expect(wrapped.message).toBe('plain');
    });

    it('wraps a string into InternalError', () => {
      const wrapped = StardustError.from('something bad');
      expect(wrapped).toBeInstanceOf(InternalError);
      expect(wrapped.message).toContain('something bad');
    });
  });
});

// ---------------------------------------------------------------------------
// NotFoundError
// ---------------------------------------------------------------------------
describe('NotFoundError', () => {
  it('includes resource and id in message', () => {
    const e = new NotFoundError('User', 42);
    expect(e.message).toContain('User');
    expect(e.message).toContain('42');
    expect(e.statusCode).toBe(404);
    expect(e.code).toBe('NOT_FOUND');
  });

  it('works without id', () => {
    const e = new NotFoundError('Session');
    expect(e.message).toContain('Session');
    expect(e.message).not.toContain('undefined');
  });
});

// ---------------------------------------------------------------------------
// ValidationError
// ---------------------------------------------------------------------------
describe('ValidationError', () => {
  it('has correct code and statusCode', () => {
    const e = new ValidationError('Invalid email');
    expect(e.code).toBe('VALIDATION_ERROR');
    expect(e.statusCode).toBe(422);
  });

  it('stores details', () => {
    const e = new ValidationError('bad', { field: 'email' });
    expect(e.details).toEqual({ field: 'email' });
  });
});

// ---------------------------------------------------------------------------
// UnauthorizedError
// ---------------------------------------------------------------------------
describe('UnauthorizedError', () => {
  it('defaults to 401 with sensible message', () => {
    const e = new UnauthorizedError();
    expect(e.statusCode).toBe(401);
    expect(e.code).toBe('UNAUTHORIZED');
    expect(e.message).toBeTruthy();
  });

  it('accepts custom message', () => {
    const e = new UnauthorizedError('Token expired');
    expect(e.message).toBe('Token expired');
  });
});

// ---------------------------------------------------------------------------
// ForbiddenError
// ---------------------------------------------------------------------------
describe('ForbiddenError', () => {
  it('has correct status and code', () => {
    const e = new ForbiddenError();
    expect(e.statusCode).toBe(403);
    expect(e.code).toBe('FORBIDDEN');
  });
});

// ---------------------------------------------------------------------------
// ConflictError
// ---------------------------------------------------------------------------
describe('ConflictError', () => {
  it('includes resource, field, and value in message', () => {
    const e = new ConflictError('User', 'email', 'alice@example.com');
    expect(e.message).toContain('User');
    expect(e.message).toContain('email');
    expect(e.message).toContain('alice@example.com');
    expect(e.statusCode).toBe(409);
    expect(e.code).toBe('CONFLICT');
  });

  it('works with resource only', () => {
    const e = new ConflictError('User');
    expect(e.message).toContain('User');
  });
});

// ---------------------------------------------------------------------------
// TimeoutError
// ---------------------------------------------------------------------------
describe('TimeoutError', () => {
  it('includes operation name and timeout value', () => {
    const e = new TimeoutError('db query', 5000);
    expect(e.message).toContain('db query');
    expect(e.message).toContain('5000');
    expect(e.statusCode).toBe(408);
    expect(e.code).toBe('TIMEOUT');
  });

  it('works without timeout value', () => {
    const e = new TimeoutError('fetch');
    expect(e.message).toContain('fetch');
  });
});

// ---------------------------------------------------------------------------
// InternalError
// ---------------------------------------------------------------------------
describe('InternalError', () => {
  it('has 500 and INTERNAL_ERROR code', () => {
    const e = new InternalError();
    expect(e.statusCode).toBe(500);
    expect(e.code).toBe('INTERNAL_ERROR');
  });
});

// ---------------------------------------------------------------------------
// ConfigError
// ---------------------------------------------------------------------------
describe('ConfigError', () => {
  it('has CONFIG_ERROR code', () => {
    const e = new ConfigError('bad config');
    expect(e.code).toBe('CONFIG_ERROR');
    expect(e.statusCode).toBe(500);
  });
});

// ---------------------------------------------------------------------------
// ContainerError
// ---------------------------------------------------------------------------
describe('ContainerError', () => {
  it('has CONTAINER_ERROR code', () => {
    const e = new ContainerError('not found');
    expect(e.code).toBe('CONTAINER_ERROR');
  });
});

// ---------------------------------------------------------------------------
// CircularDependencyError
// ---------------------------------------------------------------------------
describe('CircularDependencyError', () => {
  it('includes full chain in message', () => {
    const chain = ['A', 'B', 'C', 'A'];
    const e = new CircularDependencyError(chain);
    expect(e.message).toContain('A');
    expect(e.message).toContain('B');
    expect(e.message).toContain('C');
    expect(e.chain).toEqual(chain);
  });

  it('is a ContainerError', () => {
    expect(new CircularDependencyError(['X', 'X'])).toBeInstanceOf(ContainerError);
  });
});

// ---------------------------------------------------------------------------
// LifecycleError
// ---------------------------------------------------------------------------
describe('LifecycleError', () => {
  it('has LIFECYCLE_ERROR code', () => {
    const e = new LifecycleError('phase failed');
    expect(e.code).toBe('LIFECYCLE_ERROR');
  });
});

// ---------------------------------------------------------------------------
// ModuleError
// ---------------------------------------------------------------------------
describe('ModuleError', () => {
  it('has MODULE_ERROR code', () => {
    const e = new ModuleError('bootstrap failed');
    expect(e.code).toBe('MODULE_ERROR');
  });
});

// ---------------------------------------------------------------------------
// deserializeError
// ---------------------------------------------------------------------------
describe('deserializeError', () => {
  it('reconstructs a StardustError from a SerializedError', () => {
    const original = new ValidationError('bad input', { field: 'name' });
    const serialized = original.toJSON();
    const restored = deserializeError(serialized);

    expect(restored.message).toBe(original.message);
    expect(restored.code).toBe(original.code);
    expect(restored.statusCode).toBe(original.statusCode);
    expect(restored).toBeInstanceOf(StardustError);
  });

  it('preserves name from serialized form', () => {
    const serialized: SerializedError = {
      name: 'CustomError',
      code: 'CUSTOM',
      message: 'custom msg',
      statusCode: 418,
    };
    const e = deserializeError(serialized);
    expect(e.name).toBe('CustomError');
  });
});
