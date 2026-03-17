import { describe, it, expect, vi } from 'vitest';
import { Module, ModuleRegistry, createRegistry } from '../module.js';
import { ModuleError } from '../errors.js';
import { Lifetime } from '../types.js';

// ---------------------------------------------------------------------------
// Helper factories
// ---------------------------------------------------------------------------

function makeModuleClass(opts: {
  name?: string;
  imports?: ConstructorParameters<typeof Module>[0]['imports'];
  providers?: ConstructorParameters<typeof Module>[0]['providers'];
  exports?: ConstructorParameters<typeof Module>[0]['exports'];
  onInit?: () => Promise<void> | void;
  onDestroy?: () => Promise<void> | void;
}) {
  return class TestModule extends Module {
    constructor() {
      super({
        name: opts.name ?? 'TestModule',
        imports: opts.imports ?? [],
        providers: opts.providers ?? [],
        exports: opts.exports ?? [],
      });
    }
    override async onInit() { await opts.onInit?.(); }
    override async onDestroy() { await opts.onDestroy?.(); }
  };
}

// ---------------------------------------------------------------------------
// Module class
// ---------------------------------------------------------------------------
describe('Module', () => {
  it('stores name, imports, providers, exports', () => {
    class Mod extends Module {
      constructor() {
        super({ name: 'TestMod', imports: [], providers: [], exports: [] });
      }
    }
    const m = new Mod();
    expect(m.name).toBe('TestMod');
    expect(m.imports).toEqual([]);
    expect(m.providers).toEqual([]);
    expect(m.exports).toEqual([]);
  });

  it('defaults name to class name', () => {
    class MyMod extends Module {}
    const m = new MyMod();
    expect(m.name).toBe('MyMod');
  });

  it('isInitialised is false before bootstrap', () => {
    class Mod extends Module {}
    expect(new Mod().isInitialised).toBe(false);
  });

  it('throws ModuleError when resolving before bootstrap', () => {
    class Mod extends Module {}
    const m = new Mod();
    expect(() => m.resolve('anything')).toThrow(ModuleError);
  });
});

// ---------------------------------------------------------------------------
// ModuleRegistry - bootstrap
// ---------------------------------------------------------------------------
describe('ModuleRegistry - bootstrap', () => {
  it('bootstraps a single module with a value provider', async () => {
    const Mod = makeModuleClass({
      name: 'ValueMod',
      providers: [{ provide: 'greeting', options: { value: 'hello' } }],
      exports: ['greeting'],
    });
    const registry = new ModuleRegistry();
    await registry.bootstrap([Mod]);
    expect(registry.resolve(Mod, 'greeting')).toBe('hello');
  });

  it('bootstraps a module with a factory provider', async () => {
    const Mod = makeModuleClass({
      name: 'FactoryMod',
      providers: [
        { provide: 'counter', options: { factory: () => ({ count: 0 }), lifetime: Lifetime.Singleton } },
      ],
      exports: ['counter'],
    });
    const registry = new ModuleRegistry();
    await registry.bootstrap([Mod]);
    const counter = registry.resolve<{ count: number }>(Mod, 'counter');
    expect(counter.count).toBe(0);
  });

  it('calls onInit() on each module', async () => {
    const onInit = vi.fn();
    const Mod = makeModuleClass({ name: 'InitMod', onInit });
    const registry = new ModuleRegistry();
    await registry.bootstrap([Mod]);
    expect(onInit).toHaveBeenCalledTimes(1);
  });

  it('throws ModuleError when called twice', async () => {
    const Mod = makeModuleClass({ name: 'OnceMod' });
    const registry = new ModuleRegistry();
    await registry.bootstrap([Mod]);
    await expect(registry.bootstrap([Mod])).rejects.toThrow(ModuleError);
  });

  it('isBootstrapped is true after bootstrap', async () => {
    const registry = new ModuleRegistry();
    await registry.bootstrap([makeModuleClass({ name: 'A' })]);
    expect(registry.isBootstrapped).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Module imports & exports wiring
// ---------------------------------------------------------------------------
describe('ModuleRegistry - imports/exports wiring', () => {
  it('exported services are available in importing module', async () => {
    const ProviderMod = makeModuleClass({
      name: 'ProviderMod',
      providers: [{ provide: 'db', options: { value: 'database-connection' } }],
      exports: ['db'],
    });

    const ConsumerMod = makeModuleClass({
      name: 'ConsumerMod',
      imports: [ProviderMod],
      providers: [],
      exports: [],
    });

    const registry = new ModuleRegistry();
    await registry.bootstrap([ProviderMod, ConsumerMod]);

    expect(registry.resolve(ConsumerMod, 'db')).toBe('database-connection');
  });

  it('non-exported services are NOT available in importing module', async () => {
    const ProviderMod = makeModuleClass({
      name: 'ProviderMod',
      providers: [{ provide: 'secret', options: { value: 'private' } }],
      exports: [], // not exported
    });

    const ConsumerMod = makeModuleClass({
      name: 'ConsumerMod',
      imports: [ProviderMod],
    });

    const registry = new ModuleRegistry();
    await registry.bootstrap([ProviderMod, ConsumerMod]);

    expect(() => registry.resolve(ConsumerMod, 'secret')).toThrow();
  });

  it('throws ModuleError when exporting an unregistered token', async () => {
    const BadMod = makeModuleClass({
      name: 'BadMod',
      providers: [],
      exports: ['nonexistent'],
    });

    const Consumer = makeModuleClass({
      name: 'Consumer',
      imports: [BadMod],
    });

    const registry = new ModuleRegistry();
    await expect(registry.bootstrap([BadMod, Consumer])).rejects.toThrow(ModuleError);
  });

  it('singleton semantics preserved across module boundary', async () => {
    let callCount = 0;
    const ProviderMod = makeModuleClass({
      name: 'ProviderMod',
      providers: [
        {
          provide: 'svc',
          options: {
            factory: () => { callCount++; return { id: callCount }; },
            lifetime: Lifetime.Singleton,
          },
        },
      ],
      exports: ['svc'],
    });

    const ConsumerMod = makeModuleClass({
      name: 'ConsumerMod',
      imports: [ProviderMod],
    });

    const registry = new ModuleRegistry();
    await registry.bootstrap([ProviderMod, ConsumerMod]);

    registry.resolve(ProviderMod, 'svc');
    registry.resolve(ConsumerMod, 'svc');
    expect(callCount).toBe(1); // factory called only once
  });
});

// ---------------------------------------------------------------------------
// Topological sort / dependency ordering
// ---------------------------------------------------------------------------
describe('ModuleRegistry - dependency ordering', () => {
  it('initialises dependencies before dependents', async () => {
    const order: string[] = [];

    const A = makeModuleClass({ name: 'A', onInit: () => { order.push('A'); } });
    const B = makeModuleClass({ name: 'B', imports: [A], onInit: () => { order.push('B'); } });

    const registry = new ModuleRegistry();
    await registry.bootstrap([B, A]); // intentionally out of order
    expect(order.indexOf('A')).toBeLessThan(order.indexOf('B'));
  });
});

// ---------------------------------------------------------------------------
// Circular import detection
// ---------------------------------------------------------------------------
describe('ModuleRegistry - circular import detection', () => {
  it('throws ModuleError for direct circular imports', async () => {
    // We can't set up a direct circular class reference easily, so use
    // registry's topological sort which handles that path:
    class A extends Module {
      constructor() { super({ name: 'A', imports: [B] }); }
    }
    class B extends Module {
      constructor() { super({ name: 'B', imports: [A] }); }
    }

    const registry = new ModuleRegistry();
    await expect(registry.bootstrap([A, B])).rejects.toThrow(ModuleError);
  });
});

// ---------------------------------------------------------------------------
// shutdown
// ---------------------------------------------------------------------------
describe('ModuleRegistry - shutdown', () => {
  it('calls onDestroy on all modules', async () => {
    const onDestroy = vi.fn();
    const Mod = makeModuleClass({ name: 'DestroyMod', onDestroy });
    const registry = new ModuleRegistry();
    await registry.bootstrap([Mod]);
    await registry.shutdown();
    expect(onDestroy).toHaveBeenCalledTimes(1);
  });

  it('isBootstrapped is false after shutdown', async () => {
    const Mod = makeModuleClass({ name: 'ShutdownMod' });
    const registry = new ModuleRegistry();
    await registry.bootstrap([Mod]);
    await registry.shutdown();
    expect(registry.isBootstrapped).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// getModule / getModules
// ---------------------------------------------------------------------------
describe('ModuleRegistry - introspection', () => {
  it('getModule returns the module instance', async () => {
    class MyMod extends Module {}
    const registry = new ModuleRegistry();
    await registry.bootstrap([MyMod]);
    expect(registry.getModule(MyMod)).toBeInstanceOf(MyMod);
  });

  it('getModules returns all instances', async () => {
    const A = makeModuleClass({ name: 'A' });
    const B = makeModuleClass({ name: 'B' });
    const registry = new ModuleRegistry();
    await registry.bootstrap([A, B]);
    expect(registry.getModules().length).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// createRegistry convenience factory
// ---------------------------------------------------------------------------
describe('createRegistry()', () => {
  it('bootstraps and returns a ModuleRegistry', async () => {
    const Mod = makeModuleClass({ name: 'Convenient' });
    const registry = await createRegistry([Mod]);
    expect(registry).toBeInstanceOf(ModuleRegistry);
    expect(registry.isBootstrapped).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// resolve before bootstrap
// ---------------------------------------------------------------------------
describe('ModuleRegistry - pre-bootstrap guard', () => {
  it('resolve throws ModuleError before bootstrap', () => {
    const Mod = makeModuleClass({ name: 'Mod' });
    const registry = new ModuleRegistry();
    expect(() => registry.resolve(Mod, 'x')).toThrow(ModuleError);
  });
});
