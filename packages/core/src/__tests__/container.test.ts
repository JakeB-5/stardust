import { describe, it, expect, vi } from 'vitest';
import {
  Container,
  getGlobalContainer,
  resetGlobalContainer,
  setGlobalContainer,
} from '../container.js';
import { Lifetime } from '../types.js';
import { ContainerError, CircularDependencyError } from '../errors.js';

// ---------------------------------------------------------------------------
// Basic registration & resolution
// ---------------------------------------------------------------------------
describe('Container - basic registration', () => {
  it('registers and resolves a value', () => {
    const c = new Container();
    c.register('timeout', { value: 5000 });
    expect(c.resolve('timeout')).toBe(5000);
  });

  it('registers and resolves a factory', () => {
    const c = new Container();
    c.register('greeting', { factory: () => 'hello' });
    expect(c.resolve('greeting')).toBe('hello');
  });

  it('registers and resolves a class', () => {
    class MyService {
      greet() { return 'hi'; }
    }
    const c = new Container();
    c.register(MyService, { useClass: MyService });
    const svc = c.resolve(MyService);
    expect(svc).toBeInstanceOf(MyService);
    expect(svc.greet()).toBe('hi');
  });

  it('register() returns this for chaining', () => {
    const c = new Container();
    const returned = c.register('a', { value: 1 });
    expect(returned).toBe(c);
  });

  it('resolves with Symbol token', () => {
    const TOKEN = Symbol('token');
    const c = new Container();
    c.register(TOKEN, { value: 'sym-value' });
    expect(c.resolve(TOKEN)).toBe('sym-value');
  });

  it('throws ContainerError for unregistered token', () => {
    const c = new Container();
    expect(() => c.resolve('missing')).toThrow(ContainerError);
  });
});

// ---------------------------------------------------------------------------
// Lifetime: Singleton
// ---------------------------------------------------------------------------
describe('Container - Singleton lifetime', () => {
  it('returns the same instance on every resolve', () => {
    const c = new Container();
    c.register('svc', { factory: () => ({ id: Math.random() }), lifetime: Lifetime.Singleton });
    const a = c.resolve<{ id: number }>('svc');
    const b = c.resolve<{ id: number }>('svc');
    expect(a).toBe(b);
  });

  it('value registration is always singleton', () => {
    const obj = { x: 1 };
    const c = new Container();
    c.register('obj', { value: obj });
    expect(c.resolve('obj')).toBe(obj);
    expect(c.resolve('obj')).toBe(obj);
  });

  it('factory called exactly once for singleton', () => {
    const factory = vi.fn().mockReturnValue({});
    const c = new Container();
    c.register('svc', { factory, lifetime: Lifetime.Singleton });
    c.resolve('svc');
    c.resolve('svc');
    expect(factory).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// Lifetime: Transient
// ---------------------------------------------------------------------------
describe('Container - Transient lifetime', () => {
  it('creates a new instance on every resolve', () => {
    const c = new Container();
    c.register('svc', { factory: () => ({ id: Math.random() }), lifetime: Lifetime.Transient });
    const a = c.resolve<{ id: number }>('svc');
    const b = c.resolve<{ id: number }>('svc');
    expect(a).not.toBe(b);
  });

  it('factory called each time for transient', () => {
    const factory = vi.fn().mockReturnValue({});
    const c = new Container();
    c.register('svc', { factory, lifetime: Lifetime.Transient });
    c.resolve('svc');
    c.resolve('svc');
    expect(factory).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------------------
// Lifetime: Scoped
// ---------------------------------------------------------------------------
describe('Container - Scoped lifetime', () => {
  it('same instance within one scope', () => {
    const c = new Container();
    c.register('svc', { factory: () => ({ id: Math.random() }), lifetime: Lifetime.Scoped });
    const scope = c.createScope();
    const a = scope.resolve<{ id: number }>('svc');
    const b = scope.resolve<{ id: number }>('svc');
    expect(a).toBe(b);
  });

  it('different instances across scopes', () => {
    const c = new Container();
    c.register('svc', { factory: () => ({ id: Math.random() }), lifetime: Lifetime.Scoped });
    const scope1 = c.createScope();
    const scope2 = c.createScope();
    const a = scope1.resolve<{ id: number }>('svc');
    const b = scope2.resolve<{ id: number }>('svc');
    expect(a).not.toBe(b);
  });
});

// ---------------------------------------------------------------------------
// has() / hasOwn()
// ---------------------------------------------------------------------------
describe('Container - has()', () => {
  it('returns true for registered tokens', () => {
    const c = new Container();
    c.register('a', { value: 1 });
    expect(c.has('a')).toBe(true);
  });

  it('returns false for unregistered tokens', () => {
    const c = new Container();
    expect(c.has('missing')).toBe(false);
  });

  it('returns true via parent resolution', () => {
    const parent = new Container();
    parent.register('a', { value: 1 });
    const child = parent.createScope();
    expect(child.has('a')).toBe(true);
  });

  it('hasOwn returns false for parent-only tokens', () => {
    const parent = new Container();
    parent.register('a', { value: 1 });
    const child = parent.createScope();
    expect(child.hasOwn('a')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// unregister()
// ---------------------------------------------------------------------------
describe('Container - unregister()', () => {
  it('removes a registration and returns true', () => {
    const c = new Container();
    c.register('a', { value: 1 });
    expect(c.unregister('a')).toBe(true);
    expect(c.has('a')).toBe(false);
  });

  it('returns false for non-existent token', () => {
    const c = new Container();
    expect(c.unregister('missing')).toBe(false);
  });

  it('throws when resolving after unregister', () => {
    const c = new Container();
    c.register('a', { value: 1 });
    c.unregister('a');
    expect(() => c.resolve('a')).toThrow(ContainerError);
  });

  it('clears cached singleton on re-register after unregister', () => {
    const c = new Container();
    c.register('svc', { factory: () => ({ id: Math.random() }), lifetime: Lifetime.Singleton });
    const first = c.resolve<{ id: number }>('svc');
    c.unregister('svc');
    c.register('svc', { factory: () => ({ id: Math.random() }), lifetime: Lifetime.Singleton });
    const second = c.resolve<{ id: number }>('svc');
    expect(first.id).not.toBe(second.id);
  });
});

// ---------------------------------------------------------------------------
// Child containers & parent fallback
// ---------------------------------------------------------------------------
describe('Container - child containers', () => {
  it('child inherits parent registrations', () => {
    const parent = new Container('parent');
    parent.register('shared', { value: 'from-parent' });
    const child = parent.createScope();
    expect(child.resolve('shared')).toBe('from-parent');
  });

  it('child registration shadows parent', () => {
    const parent = new Container('parent');
    parent.register('svc', { value: 'parent-value' });
    const child = parent.createScope();
    child.register('svc', { value: 'child-value' });
    expect(child.resolve('svc')).toBe('child-value');
    expect(parent.resolve('svc')).toBe('parent-value');
  });

  it('createChild creates a named child', () => {
    const parent = new Container('root');
    const child = parent.createChild('request');
    expect(child.name).toBe('request');
  });

  it('parent is not affected by child registrations', () => {
    const parent = new Container();
    const child = parent.createScope();
    child.register('child-only', { value: 42 });
    expect(parent.has('child-only')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Class registration with dependencies
// ---------------------------------------------------------------------------
describe('Container - class registration with deps', () => {
  it('injects dependencies via deps array', () => {
    class Logger {
      log(msg: string) { return msg; }
    }
    class Service {
      constructor(public logger: Logger) {}
    }
    const c = new Container();
    c.register(Logger, { useClass: Logger });
    c.register(Service, { useClass: Service, deps: [Logger] });
    const svc = c.resolve(Service);
    expect(svc).toBeInstanceOf(Service);
    expect(svc.logger).toBeInstanceOf(Logger);
  });
});

// ---------------------------------------------------------------------------
// Circular dependency detection
// ---------------------------------------------------------------------------
describe('Container - circular dependency detection', () => {
  it('throws CircularDependencyError for direct circular dep', () => {
    const c = new Container();
    c.register('a', { factory: (container) => container.resolve('b'), lifetime: Lifetime.Transient });
    c.register('b', { factory: (container) => container.resolve('a'), lifetime: Lifetime.Transient });
    expect(() => c.resolve('a')).toThrow(CircularDependencyError);
  });

  it('error message contains the cycle chain', () => {
    const c = new Container();
    c.register('x', { factory: (container) => container.resolve('x'), lifetime: Lifetime.Transient });
    let thrown: unknown;
    try {
      c.resolve('x');
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(CircularDependencyError);
    expect((thrown as CircularDependencyError).chain).toContain('x');
  });
});

// ---------------------------------------------------------------------------
// Factory receives the container
// ---------------------------------------------------------------------------
describe('Container - factory receives container', () => {
  it('factory can resolve other services', () => {
    const c = new Container();
    c.register('name', { value: 'world' });
    c.register('greeting', {
      factory: (container) => `Hello, ${container.resolve('name')}!`,
    });
    expect(c.resolve('greeting')).toBe('Hello, world!');
  });
});

// ---------------------------------------------------------------------------
// registerMany
// ---------------------------------------------------------------------------
describe('Container - registerMany()', () => {
  it('registers multiple services', () => {
    const c = new Container();
    c.registerMany([
      ['a', { value: 1 }],
      ['b', { value: 2 }],
    ]);
    expect(c.resolve('a')).toBe(1);
    expect(c.resolve('b')).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Introspection
// ---------------------------------------------------------------------------
describe('Container - introspection', () => {
  it('size returns the count of own registrations', () => {
    const c = new Container();
    c.register('a', { value: 1 });
    c.register('b', { value: 2 });
    expect(c.size).toBe(2);
  });

  it('registeredKeys returns own keys', () => {
    const c = new Container();
    c.register('a', { value: 1 });
    expect(c.registeredKeys().length).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// dispose()
// ---------------------------------------------------------------------------
describe('Container - dispose()', () => {
  it('calls dispose() on singleton instances that have it', async () => {
    const disposed = vi.fn();
    const c = new Container();
    c.register('svc', { factory: () => ({ dispose: disposed }), lifetime: Lifetime.Singleton });
    c.resolve('svc'); // instantiate
    await c.dispose();
    expect(disposed).toHaveBeenCalled();
  });

  it('clears singletons after dispose', async () => {
    const factory = vi.fn().mockReturnValue({});
    const c = new Container();
    c.register('svc', { factory, lifetime: Lifetime.Singleton });
    c.resolve('svc');
    await c.dispose();
    c.resolve('svc'); // should create a new instance
    expect(factory).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------------------
// Invalid registration
// ---------------------------------------------------------------------------
describe('Container - invalid registration', () => {
  it('throws ContainerError for missing factory/value/useClass', () => {
    const c = new Container();
    expect(() => c.register('bad', {} as never)).toThrow(ContainerError);
  });
});

// ---------------------------------------------------------------------------
// Global container helpers
// ---------------------------------------------------------------------------
describe('Global container', () => {
  it('getGlobalContainer returns a Container', () => {
    resetGlobalContainer();
    const g = getGlobalContainer();
    expect(g).toBeInstanceOf(Container);
  });

  it('getGlobalContainer returns the same instance on repeated calls', () => {
    resetGlobalContainer();
    expect(getGlobalContainer()).toBe(getGlobalContainer());
  });

  it('setGlobalContainer replaces the global', () => {
    const custom = new Container('custom');
    setGlobalContainer(custom);
    expect(getGlobalContainer()).toBe(custom);
    resetGlobalContainer();
  });

  it('resetGlobalContainer causes a fresh container on next access', () => {
    const first = getGlobalContainer();
    resetGlobalContainer();
    const second = getGlobalContainer();
    expect(first).not.toBe(second);
    resetGlobalContainer();
  });
});

// ---------------------------------------------------------------------------
// Re-registration overwrites
// ---------------------------------------------------------------------------
describe('Container - re-registration', () => {
  it('later registration overwrites earlier one', () => {
    const c = new Container();
    c.register('val', { value: 'first' });
    c.register('val', { value: 'second' });
    expect(c.resolve('val')).toBe('second');
  });
});

// ---------------------------------------------------------------------------
// Container name
// ---------------------------------------------------------------------------
describe('Container - name', () => {
  it('has a default name of root', () => {
    const c = new Container();
    expect(c.name).toBe('root');
  });

  it('accepts a custom name', () => {
    const c = new Container('my-container');
    expect(c.name).toBe('my-container');
  });
});
