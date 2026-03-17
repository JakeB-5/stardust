/**
 * @stardust/core - Dependency Injection Container
 *
 * A lightweight, type-safe DI container supporting singleton, transient, and
 * scoped lifetimes, factory/value/class registration, circular-dependency
 * detection, and hierarchical child containers.
 */

import {
  type ServiceIdentifier,
  type Provider,
  type IContainer,
  type RegistrationOptions,
  type FactoryRegistration,
  type ValueRegistration,
  type ClassRegistration,
  Lifetime,
} from './types.js';
import { ContainerError, CircularDependencyError } from './errors.js';
import { isClass } from './utils.js';

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Convert any ServiceIdentifier to a stable string key for Map lookups. */
function toKey(id: ServiceIdentifier): string {
  if (typeof id === 'string') return `str:${id}`;
  if (typeof id === 'symbol') return `sym:${id.toString()}`;
  // class constructor
  return `cls:${id.name ?? String(id)}`;
}

function isValueRegistration<T>(opt: RegistrationOptions<T>): opt is ValueRegistration<T> {
  return 'value' in opt;
}

function isClassRegistration<T>(opt: RegistrationOptions<T>): opt is ClassRegistration<T> {
  return 'useClass' in opt;
}

function isFactoryRegistration<T>(opt: RegistrationOptions<T>): opt is FactoryRegistration<T> {
  return 'factory' in opt;
}

/** Build a Provider<T> from RegistrationOptions<T>. */
function buildProvider<T>(options: RegistrationOptions<T>): Provider<T> {
  if (isValueRegistration(options)) {
    return {
      lifetime: Lifetime.Singleton,
      factory: () => options.value,
    };
  }

  if (isClassRegistration(options)) {
    const { useClass, lifetime = Lifetime.Singleton, deps = [] } = options;
    return {
      lifetime,
      factory: (container: IContainer) => {
        const resolvedDeps = deps.map((d) => container.resolve(d));
        return new useClass(...resolvedDeps);
      },
    };
  }

  if (isFactoryRegistration(options)) {
    return {
      lifetime: options.lifetime ?? Lifetime.Singleton,
      factory: options.factory,
    };
  }

  throw new ContainerError('Invalid registration options: must have value, useClass, or factory');
}

// ---------------------------------------------------------------------------
// Container
// ---------------------------------------------------------------------------

/**
 * Dependency injection container.
 *
 * @example
 * ```ts
 * const container = new Container();
 *
 * container.register('logger', { value: console });
 * container.register('db', {
 *   factory: (c) => new Database(c.resolve('config')),
 *   lifetime: Lifetime.Singleton,
 * });
 *
 * const db = container.resolve<Database>('db');
 * ```
 */
export class Container implements IContainer {
  /** Debug-friendly name for this container instance. */
  readonly name: string;

  /** Parent container (for child/scope containers). */
  private readonly _parent: Container | null;

  /** Registered providers keyed by normalised token. */
  private readonly _providers = new Map<string, Provider<unknown>>();

  /** Cache for singleton instances keyed by normalised token. */
  private readonly _singletons = new Map<string, unknown>();

  /** Track tokens currently being resolved to detect circular deps. */
  private readonly _resolving = new Set<string>();

  /** Original identifiers stored for readable error messages. */
  private readonly _identifiers = new Map<string, ServiceIdentifier>();

  constructor(name = 'root', parent: Container | null = null) {
    this.name = name;
    this._parent = parent;
  }

  // -------------------------------------------------------------------------
  // Registration
  // -------------------------------------------------------------------------

  /**
   * Register a service with the container.
   *
   * @param id    - Token identifying the service (string, symbol, or class).
   * @param options - Registration descriptor: value, factory, or class.
   * @returns `this` for chaining.
   *
   * @example
   * container.register('timeout', { value: 5000 });
   * container.register(MyService, { useClass: MyService });
   * container.register('repo', { factory: c => new Repo(c.resolve(DB)), lifetime: Lifetime.Scoped });
   */
  register<T>(id: ServiceIdentifier<T>, options: RegistrationOptions<T>): this {
    const key = toKey(id);
    const provider = buildProvider(options) as Provider<unknown>;
    this._providers.set(key, provider);
    this._identifiers.set(key, id);
    // Clear any cached singleton when re-registering
    this._singletons.delete(key);
    return this;
  }

  // -------------------------------------------------------------------------
  // Resolution
  // -------------------------------------------------------------------------

  /**
   * Resolve a service by its identifier.
   *
   * @throws {ContainerError} if the token is not registered.
   * @throws {CircularDependencyError} if a circular dependency is detected.
   *
   * @example
   * const svc = container.resolve<MyService>(MyService);
   */
  resolve<T>(id: ServiceIdentifier<T>): T {
    const key = toKey(id);

    // Circular dependency detection
    if (this._resolving.has(key)) {
      const chain = [...this._resolving, key].map((k) => {
        const origId = this._identifiers.get(k);
        if (!origId) return k;
        if (typeof origId === 'string') return origId;
        if (typeof origId === 'symbol') return origId.toString();
        return (origId as { name?: string }).name ?? k;
      });
      throw new CircularDependencyError(chain);
    }

    // --- Own provider lookup ---
    if (this._providers.has(key)) {
      return this._resolveOwn<T>(key);
    }

    // --- Parent fallback ---
    if (this._parent) {
      return this._parent.resolve<T>(id);
    }

    const label =
      typeof id === 'string'
        ? id
        : typeof id === 'symbol'
        ? id.toString()
        : (id as { name?: string }).name ?? String(id);

    throw new ContainerError(
      `Service '${label}' is not registered in container '${this.name}'`,
      { token: label },
    );
  }

  /** Resolve using an owned provider (key guaranteed to exist in `_providers`). */
  private _resolveOwn<T>(key: string): T {
    const provider = this._providers.get(key)!;

    if (provider.lifetime === Lifetime.Singleton) {
      if (this._singletons.has(key)) {
        return this._singletons.get(key) as T;
      }
      this._resolving.add(key);
      try {
        const instance = provider.factory(this) as T;
        this._singletons.set(key, instance);
        return instance;
      } finally {
        this._resolving.delete(key);
      }
    }

    if (provider.lifetime === Lifetime.Scoped) {
      // In a scoped container, scoped services behave like singletons
      if (this._singletons.has(key)) {
        return this._singletons.get(key) as T;
      }
      this._resolving.add(key);
      try {
        const instance = provider.factory(this) as T;
        this._singletons.set(key, instance);
        return instance;
      } finally {
        this._resolving.delete(key);
      }
    }

    // Transient – always create a new instance
    this._resolving.add(key);
    try {
      return provider.factory(this) as T;
    } finally {
      this._resolving.delete(key);
    }
  }

  // -------------------------------------------------------------------------
  // Querying
  // -------------------------------------------------------------------------

  /**
   * Returns `true` if the token is registered in this container or any ancestor.
   */
  has(id: ServiceIdentifier): boolean {
    const key = toKey(id);
    if (this._providers.has(key)) return true;
    return this._parent ? this._parent.has(id) : false;
  }

  /**
   * Returns `true` if the token is registered **directly** in this container
   * (i.e. not inherited from a parent).
   */
  hasOwn(id: ServiceIdentifier): boolean {
    return this._providers.has(toKey(id));
  }

  // -------------------------------------------------------------------------
  // Removal
  // -------------------------------------------------------------------------

  /**
   * Remove a registration from this container.
   * Also clears any cached singleton for the token.
   *
   * @returns `true` if the token was found and removed; `false` otherwise.
   */
  unregister(id: ServiceIdentifier): boolean {
    const key = toKey(id);
    const existed = this._providers.delete(key);
    this._singletons.delete(key);
    this._identifiers.delete(key);
    return existed;
  }

  // -------------------------------------------------------------------------
  // Child / Scope containers
  // -------------------------------------------------------------------------

  /**
   * Create a child (scope) container that inherits all registrations from
   * this container but maintains its own singleton cache for `Scoped` services.
   *
   * @example
   * const scope = container.createScope();
   * const repo = scope.resolve<RequestRepo>(RequestRepo);
   */
  createScope(): Container {
    return new Container(`${this.name}:scope`, this);
  }

  /**
   * Create a named child container.
   */
  createChild(name: string): Container {
    return new Container(name, this);
  }

  // -------------------------------------------------------------------------
  // Introspection
  // -------------------------------------------------------------------------

  /**
   * Returns all registered token keys in this container (excluding parents).
   */
  registeredKeys(): string[] {
    return [...this._providers.keys()];
  }

  /**
   * Returns the number of registrations in this container (excluding parents).
   */
  get size(): number {
    return this._providers.size;
  }

  /**
   * Dispose of all singleton instances by calling `.dispose()` if available,
   * then clear caches.
   */
  async dispose(): Promise<void> {
    for (const [, instance] of this._singletons) {
      if (
        instance !== null &&
        typeof instance === 'object' &&
        typeof (instance as { dispose?: unknown }).dispose === 'function'
      ) {
        await (instance as { dispose(): Promise<void> | void }).dispose();
      }
    }
    this._singletons.clear();
  }

  // -------------------------------------------------------------------------
  // Bulk registration helpers
  // -------------------------------------------------------------------------

  /**
   * Register multiple services at once.
   *
   * @example
   * container.registerMany([
   *   [Logger, { useClass: ConsoleLogger }],
   *   ['config', { value: appConfig }],
   * ]);
   */
  registerMany<T>(
    registrations: [ServiceIdentifier<T>, RegistrationOptions<T>][],
  ): this {
    for (const [id, opts] of registrations) {
      this.register(id, opts);
    }
    return this;
  }
}

// ---------------------------------------------------------------------------
// Module-level singleton (optional convenience)
// ---------------------------------------------------------------------------

let _globalContainer: Container | null = null;

/**
 * Return the process-level global container, creating it on first call.
 * Useful for simple applications that don't need multiple containers.
 */
export function getGlobalContainer(): Container {
  if (!_globalContainer) {
    _globalContainer = new Container('global');
  }
  return _globalContainer;
}

/**
 * Replace the global container. Primarily for testing.
 */
export function setGlobalContainer(container: Container): void {
  _globalContainer = container;
}

/**
 * Reset the global container back to `null`. Primarily for testing.
 */
export function resetGlobalContainer(): void {
  _globalContainer = null;
}
