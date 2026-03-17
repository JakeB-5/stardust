/**
 * @stardust/core - Shared Types and Interfaces
 *
 * Foundational type definitions used across the entire Stardust platform.
 */

// ---------------------------------------------------------------------------
// Service Identifiers
// ---------------------------------------------------------------------------

/**
 * A token that uniquely identifies a service in the container.
 * Can be a string, Symbol, or a class constructor.
 */
export type ServiceIdentifier<T = unknown> = string | symbol | (new (...args: unknown[]) => T);

/**
 * Extract the instance type from a ServiceIdentifier.
 */
export type InferType<TId extends ServiceIdentifier> =
  TId extends new (...args: unknown[]) => infer T ? T : unknown;

// ---------------------------------------------------------------------------
// Lifetime
// ---------------------------------------------------------------------------

/**
 * Controls how long a service instance lives in the container.
 */
export enum Lifetime {
  /**
   * A single instance is created and reused for the lifetime of the container.
   */
  Singleton = 'singleton',

  /**
   * A new instance is created each time the service is resolved.
   */
  Transient = 'transient',

  /**
   * One instance per scope (child container). Falls back to singleton if no scope exists.
   */
  Scoped = 'scoped',
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

/**
 * Describes how a service is created and managed.
 */
export interface Provider<T> {
  /** How long the created instance lives. Defaults to Singleton. */
  lifetime: Lifetime;

  /** Factory function that receives the container for dependency resolution. */
  factory: (container: IContainer) => T;
}

/**
 * Options for registering a service via factory function.
 */
export interface FactoryRegistration<T> {
  factory: (container: IContainer) => T;
  lifetime?: Lifetime;
}

/**
 * Options for registering a pre-constructed value.
 */
export interface ValueRegistration<T> {
  value: T;
}

/**
 * Options for registering a class constructor.
 */
export interface ClassRegistration<T> {
  useClass: new (...args: unknown[]) => T;
  lifetime?: Lifetime;
  deps?: ServiceIdentifier[];
}

/**
 * Union of all registration option types.
 */
export type RegistrationOptions<T> =
  | FactoryRegistration<T>
  | ValueRegistration<T>
  | ClassRegistration<T>;

// ---------------------------------------------------------------------------
// Container Interface
// ---------------------------------------------------------------------------

/**
 * Core contract for a dependency injection container.
 */
export interface IContainer {
  /**
   * Register a service with the given identifier.
   */
  register<T>(id: ServiceIdentifier<T>, options: RegistrationOptions<T>): this;

  /**
   * Resolve a service by its identifier.
   * @throws {ContainerError} if the service cannot be resolved.
   */
  resolve<T>(id: ServiceIdentifier<T>): T;

  /**
   * Check whether a service is registered.
   */
  has(id: ServiceIdentifier): boolean;

  /**
   * Remove a registration.
   */
  unregister(id: ServiceIdentifier): boolean;

  /**
   * Create a child container that inherits registrations from this container.
   */
  createScope(): IContainer;
}

// ---------------------------------------------------------------------------
// Module Metadata
// ---------------------------------------------------------------------------

/**
 * Metadata describing a module's dependencies, providers, and public API.
 */
export interface ModuleMetadata {
  /** Human-readable name for debugging. */
  name: string;

  /** Other modules this module depends on. */
  imports?: ModuleRef[];

  /** Services provided by this module. */
  providers?: ProviderRecord[];

  /** Services that other modules may import. */
  exports?: ServiceIdentifier[];
}

/** A reference to a module class constructor. */
export type ModuleRef = new () => object;

/** A record describing a provider within a module. */
export interface ProviderRecord {
  provide: ServiceIdentifier;
  options: RegistrationOptions<unknown>;
}

// ---------------------------------------------------------------------------
// Stardust Configuration
// ---------------------------------------------------------------------------

/**
 * Top-level application configuration shape.
 */
export interface StardustConfig {
  /** Application name. */
  name: string;

  /** Application version. */
  version: string;

  /** Execution environment. */
  env: 'development' | 'test' | 'production';

  /** Logging configuration. */
  log?: {
    level?: 'debug' | 'info' | 'warn' | 'error';
    format?: 'json' | 'pretty';
  };

  /** Database connection settings (example domain config). */
  database?: {
    host?: string;
    port?: number;
    name?: string;
    user?: string;
    password?: string;
    ssl?: boolean;
  };

  /** Additional arbitrary keys. */
  [key: string]: unknown;
}

// ---------------------------------------------------------------------------
// Lifecycle Interfaces
// ---------------------------------------------------------------------------

/**
 * A service that can be initialised before starting.
 */
export interface Initialisable {
  init(): Promise<void> | void;
}

/**
 * A service that can be started.
 */
export interface Startable {
  start(): Promise<void> | void;
}

/**
 * A service that can be stopped.
 */
export interface Stoppable {
  stop(): Promise<void> | void;
}

/**
 * A service that can release resources.
 */
export interface Disposable {
  dispose(): Promise<void> | void;
}

/**
 * Phases of the application lifecycle.
 */
export type LifecyclePhase = 'init' | 'start' | 'stop' | 'dispose';

/**
 * A function called during a lifecycle transition.
 */
export type LifecycleHook = (phase: LifecyclePhase) => Promise<void> | void;

// ---------------------------------------------------------------------------
// Generic Utility Types
// ---------------------------------------------------------------------------

/**
 * Recursively makes all properties optional.
 */
export type DeepPartial<T> = T extends object
  ? { [P in keyof T]?: DeepPartial<T[P]> }
  : T;

/**
 * Recursively makes all properties readonly.
 */
export type DeepReadonly<T> = T extends (infer U)[]
  ? ReadonlyArray<DeepReadonly<U>>
  : T extends object
  ? { readonly [P in keyof T]: DeepReadonly<T[P]> }
  : T;

/**
 * Makes specified keys optional.
 */
export type Optional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

/**
 * Makes specified keys required.
 */
export type RequiredKeys<T, K extends keyof T> = Omit<T, K> & Required<Pick<T, K>>;

/**
 * Extracts keys whose value type extends U.
 */
export type KeysOfType<T, U> = {
  [K in keyof T]: T[K] extends U ? K : never;
}[keyof T];

/**
 * A value that may be null or undefined.
 */
export type Nullable<T> = T | null | undefined;

/**
 * A value or a Promise of a value.
 */
export type MaybePromise<T> = T | Promise<T>;

/**
 * A plain record with string keys.
 */
export type PlainObject = Record<string, unknown>;

/**
 * Represents any class constructor.
 */
export type Constructor<T = object> = new (...args: unknown[]) => T;

/**
 * A function that takes no arguments and returns T.
 */
export type Factory<T> = () => T;

/**
 * A function that takes a container and returns T.
 */
export type ContainerFactory<T> = (container: IContainer) => T;

/**
 * Awaited value – unwraps Promise<T> to T.
 */
export type Awaited<T> = T extends Promise<infer U> ? U : T;

/**
 * Non-nullable version of T.
 */
export type NonNullable<T> = T extends null | undefined ? never : T;

/**
 * Merge two types, with B's keys overriding A's.
 */
export type Merge<A, B> = Omit<A, keyof B> & B;

/**
 * Turns a union into an intersection.
 */
export type UnionToIntersection<U> = (U extends unknown ? (x: U) => void : never) extends (
  x: infer I,
) => void
  ? I
  : never;

/**
 * A primitive value.
 */
export type Primitive = string | number | boolean | bigint | symbol | null | undefined;

/**
 * Checks whether T is a plain object (not an array, function, or primitive).
 */
export type IsPlainObject<T> = T extends object
  ? T extends Function | Array<unknown> | Date | RegExp | Map<unknown, unknown> | Set<unknown>
    ? false
    : true
  : false;
