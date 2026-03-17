/**
 * @stardust/core - Module System
 *
 * Provides a structured way to group related services, declare inter-module
 * dependencies, and control which services are publicly visible.
 *
 * A `Module` owns a slice of the DI container and exposes selected services
 * to sibling modules. The `ModuleRegistry` orchestrates loading, wiring, and
 * lifecycle of all modules in the application.
 */

import { Container } from './container.js';
import { ModuleError } from './errors.js';
import type {
  ServiceIdentifier,
  RegistrationOptions,
  ModuleMetadata,
  ModuleRef,
  ProviderRecord,
} from './types.js';

// ---------------------------------------------------------------------------
// Re-export module-related types
// ---------------------------------------------------------------------------
export type { ModuleMetadata, ModuleRef, ProviderRecord };

// ---------------------------------------------------------------------------
// Module class
// ---------------------------------------------------------------------------

/**
 * Options passed to the `Module` constructor.
 */
export interface ModuleOptions {
  /** Human-readable name (default: class name). */
  name?: string;

  /**
   * Other module classes this module depends on.
   * Their exported services will be available inside this module's container.
   */
  imports?: ModuleRef[];

  /**
   * Services provided by this module.
   * Each record maps a `ServiceIdentifier` to its registration options.
   */
  providers?: ProviderRecord[];

  /**
   * Tokens whose resolved instances are exposed to modules that import this one.
   * Only tokens registered in `providers` may be exported.
   */
  exports?: ServiceIdentifier[];
}

/**
 * A `Module` groups a set of related providers and declares its dependencies
 * on other modules.
 *
 * @example
 * ```ts
 * class DatabaseModule extends Module {
 *   constructor() {
 *     super({
 *       name: 'DatabaseModule',
 *       providers: [
 *         { provide: 'DB', options: { factory: () => new Database(), lifetime: Lifetime.Singleton } },
 *       ],
 *       exports: ['DB'],
 *     });
 *   }
 * }
 * ```
 */
export class Module {
  readonly name: string;
  readonly imports: ModuleRef[];
  readonly providers: ProviderRecord[];
  readonly exports: ServiceIdentifier[];

  /** Internal container scoped to this module. Populated by the registry. */
  protected _container: Container | null = null;

  constructor(options: ModuleOptions = {}) {
    this.name = options.name ?? this.constructor.name;
    this.imports = options.imports ?? [];
    this.providers = options.providers ?? [];
    this.exports = options.exports ?? [];
  }

  /**
   * Called by the registry after all providers are registered and imports
   * have been wired. Override for module-level initialisation logic.
   */
  async onInit(): Promise<void> {
    // no-op by default
  }

  /**
   * Called by the registry during shutdown. Override to release resources.
   */
  async onDestroy(): Promise<void> {
    // no-op by default
  }

  /**
   * Resolve a service from this module's container.
   * @throws {ModuleError} if the container is not yet initialised.
   */
  resolve<T>(id: ServiceIdentifier<T>): T {
    if (!this._container) {
      throw new ModuleError(
        `Module '${this.name}' has not been initialised yet. ` +
          'Call ModuleRegistry.bootstrap() before resolving services.',
      );
    }
    return this._container.resolve(id);
  }

  /** Whether this module's container has been set up. */
  get isInitialised(): boolean {
    return this._container !== null;
  }

  /** Attach the container (called by the registry). */
  _setContainer(container: Container): void {
    this._container = container;
  }
}

// ---------------------------------------------------------------------------
// ModuleRegistry
// ---------------------------------------------------------------------------

/**
 * Options for `ModuleRegistry`.
 */
export interface ModuleRegistryOptions {
  /**
   * Root DI container. A new `Container` is created if not supplied.
   */
  rootContainer?: Container;
}

/**
 * Manages the loading, wiring, and lifecycle of a set of `Module` instances.
 *
 * @example
 * ```ts
 * const registry = new ModuleRegistry();
 * await registry.bootstrap([AppModule, DatabaseModule, HttpModule]);
 *
 * const server = registry.resolve(AppModule, 'HttpServer');
 * ```
 */
export class ModuleRegistry {
  private readonly _root: Container;

  /** All instantiated modules, keyed by constructor. */
  private readonly _modules = new Map<ModuleRef, Module>();

  /** Individual containers for each module. */
  private readonly _containers = new Map<ModuleRef, Container>();

  /** Tracks bootstrap state. */
  private _bootstrapped = false;

  constructor(options: ModuleRegistryOptions = {}) {
    this._root = options.rootContainer ?? new Container('registry-root');
  }

  // -------------------------------------------------------------------------
  // Bootstrap
  // -------------------------------------------------------------------------

  /**
   * Instantiate all module classes, register their providers into isolated
   * child containers, wire cross-module imports, then call `onInit()` on each.
   *
   * @param moduleRefs - Module classes (constructors) to load.
   * @throws {ModuleError} on circular imports or missing exports.
   */
  async bootstrap(moduleRefs: ModuleRef[]): Promise<void> {
    if (this._bootstrapped) {
      throw new ModuleError('ModuleRegistry has already been bootstrapped.');
    }

    // 1. Instantiate all modules
    for (const ref of moduleRefs) {
      const instance = new ref() as Module;
      this._modules.set(ref, instance);
    }

    // 2. Detect circular imports
    this._detectCircularImports(moduleRefs);

    // 3. Build topological load order (dependencies first)
    const ordered = this._topologicalSort(moduleRefs);

    // 4. Create containers and register providers
    for (const ref of ordered) {
      const mod = this._modules.get(ref)!;
      const container = this._root.createChild(`module:${mod.name}`);
      this._containers.set(ref, container);
      mod._setContainer(container);

      for (const record of mod.providers) {
        container.register(
          record.provide as ServiceIdentifier<unknown>,
          record.options as RegistrationOptions<unknown>,
        );
      }
    }

    // 5. Wire imports — make exported services available in importer containers
    for (const ref of ordered) {
      const mod = this._modules.get(ref)!;
      const consumerContainer = this._containers.get(ref)!;

      for (const importRef of mod.imports) {
        const importedMod = this._modules.get(importRef);
        if (!importedMod) {
          throw new ModuleError(
            `Module '${mod.name}' imports '${importRef.name}', ` +
              'but that module is not registered in the registry.',
          );
        }

        const importedContainer = this._containers.get(importRef)!;

        // Re-register each exported token in the consumer's container
        for (const exportedId of importedMod.exports) {
          const key = String(
            typeof exportedId === 'string'
              ? exportedId
              : typeof exportedId === 'symbol'
              ? exportedId.toString()
              : (exportedId as { name?: string }).name ?? String(exportedId),
          );

          if (!importedContainer.has(exportedId)) {
            throw new ModuleError(
              `Module '${importedMod.name}' exports token '${key}', ` +
                `but that token is not registered in its providers.`,
            );
          }

          // Use a factory that delegates to the originating container
          // so singleton semantics are preserved
          consumerContainer.register(exportedId as ServiceIdentifier<unknown>, {
            factory: () => importedContainer.resolve(exportedId as ServiceIdentifier<unknown>),
          });
        }
      }
    }

    // 6. Run onInit() hooks in dependency order
    for (const ref of ordered) {
      const mod = this._modules.get(ref)!;
      await mod.onInit();
    }

    this._bootstrapped = true;
  }

  // -------------------------------------------------------------------------
  // Resolution
  // -------------------------------------------------------------------------

  /**
   * Resolve a service token from a specific module's container.
   *
   * @example
   * const db = registry.resolve(DatabaseModule, 'DB');
   */
  resolve<T>(moduleRef: ModuleRef, id: ServiceIdentifier<T>): T {
    this._assertBootstrapped();
    const container = this._containers.get(moduleRef);
    if (!container) {
      throw new ModuleError(
        `Module '${moduleRef.name}' is not registered in this registry.`,
      );
    }
    return container.resolve(id);
  }

  /**
   * Resolve a service from the root container (globally registered services).
   */
  resolveGlobal<T>(id: ServiceIdentifier<T>): T {
    this._assertBootstrapped();
    return this._root.resolve(id);
  }

  // -------------------------------------------------------------------------
  // Shutdown
  // -------------------------------------------------------------------------

  /**
   * Call `onDestroy()` on all modules in reverse dependency order, then
   * dispose all containers.
   */
  async shutdown(): Promise<void> {
    this._assertBootstrapped();

    const ordered = this._topologicalSort([...this._modules.keys()]);

    // Destroy in reverse order
    for (const ref of [...ordered].reverse()) {
      const mod = this._modules.get(ref)!;
      await mod.onDestroy();
    }

    // Dispose containers
    for (const container of this._containers.values()) {
      await container.dispose();
    }

    this._modules.clear();
    this._containers.clear();
    this._bootstrapped = false;
  }

  // -------------------------------------------------------------------------
  // Introspection
  // -------------------------------------------------------------------------

  /**
   * Returns the module instance for a given module class.
   */
  getModule<T extends Module>(ref: new () => T): T | undefined {
    return this._modules.get(ref as ModuleRef) as T | undefined;
  }

  /**
   * Returns all registered module instances.
   */
  getModules(): Module[] {
    return [...this._modules.values()];
  }

  /**
   * Returns the root container.
   */
  get rootContainer(): Container {
    return this._root;
  }

  /** Whether `bootstrap()` has completed successfully. */
  get isBootstrapped(): boolean {
    return this._bootstrapped;
  }

  // -------------------------------------------------------------------------
  // Internal helpers
  // -------------------------------------------------------------------------

  private _assertBootstrapped(): void {
    if (!this._bootstrapped) {
      throw new ModuleError(
        'ModuleRegistry has not been bootstrapped. Call bootstrap() first.',
      );
    }
  }

  /**
   * Kahn's algorithm for topological sort.
   * Returns module refs in dependency-first order.
   */
  private _topologicalSort(refs: ModuleRef[]): ModuleRef[] {
    const refSet = new Set(refs);
    const inDegree = new Map<ModuleRef, number>();
    const dependents = new Map<ModuleRef, ModuleRef[]>();

    for (const ref of refs) {
      inDegree.set(ref, 0);
      dependents.set(ref, []);
    }

    for (const ref of refs) {
      const mod = this._modules.get(ref);
      if (!mod) continue;
      for (const importRef of mod.imports) {
        if (!refSet.has(importRef)) continue;
        inDegree.set(ref, (inDegree.get(ref) ?? 0) + 1);
        dependents.get(importRef)!.push(ref);
      }
    }

    const queue: ModuleRef[] = [];
    for (const ref of refs) {
      if ((inDegree.get(ref) ?? 0) === 0) queue.push(ref);
    }

    const result: ModuleRef[] = [];
    while (queue.length > 0) {
      const current = queue.shift()!;
      result.push(current);
      for (const dependent of dependents.get(current) ?? []) {
        const newDegree = (inDegree.get(dependent) ?? 0) - 1;
        inDegree.set(dependent, newDegree);
        if (newDegree === 0) queue.push(dependent);
      }
    }

    if (result.length !== refs.length) {
      throw new ModuleError(
        'Circular module import detected during topological sort.',
      );
    }

    return result;
  }

  /**
   * DFS-based circular import detection with clear chain reporting.
   */
  private _detectCircularImports(refs: ModuleRef[]): void {
    const refSet = new Set(refs);
    const visiting = new Set<ModuleRef>();
    const visited = new Set<ModuleRef>();

    const visit = (ref: ModuleRef, chain: ModuleRef[]): void => {
      if (visited.has(ref)) return;
      if (visiting.has(ref)) {
        const cycleStart = chain.indexOf(ref);
        const cycle = [...chain.slice(cycleStart), ref]
          .map((r) => {
            const m = this._modules.get(r);
            return m ? m.name : r.name;
          })
          .join(' → ');
        throw new ModuleError(`Circular module import detected: ${cycle}`);
      }

      visiting.add(ref);
      const mod = this._modules.get(ref);
      if (mod) {
        for (const importRef of mod.imports) {
          if (refSet.has(importRef)) {
            visit(importRef, [...chain, ref]);
          }
        }
      }
      visiting.delete(ref);
      visited.add(ref);
    };

    for (const ref of refs) {
      visit(ref, []);
    }
  }
}

// ---------------------------------------------------------------------------
// Convenience factory
// ---------------------------------------------------------------------------

/**
 * Create a `ModuleRegistry`, bootstrap the provided modules, and return the
 * registry.
 *
 * @example
 * ```ts
 * const registry = await createRegistry([AppModule, DbModule]);
 * ```
 */
export async function createRegistry(
  moduleRefs: ModuleRef[],
  options?: ModuleRegistryOptions,
): Promise<ModuleRegistry> {
  const registry = new ModuleRegistry(options);
  await registry.bootstrap(moduleRefs);
  return registry;
}
