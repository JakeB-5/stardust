/**
 * @stardust/core - Lifecycle Manager
 *
 * Manages application service lifecycle through four ordered phases:
 *   init → start → stop → dispose
 *
 * Services are sorted by priority within each phase and executed with
 * configurable per-phase timeouts. Event hooks fire before and after
 * each phase transition.
 */

import type { LifecyclePhase, LifecycleHook, Startable, Stoppable, Disposable } from './types.js';
import { LifecycleError } from './errors.js';
import { withTimeout } from './utils.js';

// ---------------------------------------------------------------------------
// Public re-exports (interfaces already declared in types.ts)
// ---------------------------------------------------------------------------
export type { Startable, Stoppable, Disposable };

// ---------------------------------------------------------------------------
// Entry / Registration types
// ---------------------------------------------------------------------------

/** Options when registering a service with the `LifecycleManager`. */
export interface LifecycleEntryOptions {
  /**
   * Execution order within a phase. Lower numbers run first (default: 0).
   * Negative values are allowed.
   */
  priority?: number;

  /**
   * Human-readable label for log messages and error reporting.
   * Defaults to the service constructor name or 'anonymous'.
   */
  name?: string;

  /**
   * Per-phase timeout overrides in milliseconds.
   * If not specified the manager's global timeout is used.
   */
  timeouts?: Partial<Record<LifecyclePhase, number>>;
}

/** Internal descriptor stored for each registered service. */
interface LifecycleEntry {
  service: object;
  priority: number;
  name: string;
  timeouts: Partial<Record<LifecyclePhase, number>>;
}

// ---------------------------------------------------------------------------
// Event types
// ---------------------------------------------------------------------------

/** Emitted before a phase starts. */
export interface LifecyclePhaseStartEvent {
  phase: LifecyclePhase;
  serviceCount: number;
}

/** Emitted after a phase completes successfully. */
export interface LifecyclePhaseCompleteEvent {
  phase: LifecyclePhase;
  durationMs: number;
}

/** Emitted when a single service fails during a phase. */
export interface LifecycleServiceErrorEvent {
  phase: LifecyclePhase;
  serviceName: string;
  error: unknown;
}

/** Union of all lifecycle event payloads. */
export type LifecycleEvent =
  | { type: 'phaseStart'; payload: LifecyclePhaseStartEvent }
  | { type: 'phaseComplete'; payload: LifecyclePhaseCompleteEvent }
  | { type: 'serviceError'; payload: LifecycleServiceErrorEvent };

/** Listener function for lifecycle events. */
export type LifecycleEventListener = (event: LifecycleEvent) => void;

// ---------------------------------------------------------------------------
// LifecycleManager
// ---------------------------------------------------------------------------

/**
 * Global options for a `LifecycleManager` instance.
 */
export interface LifecycleManagerOptions {
  /**
   * Default timeout per phase in milliseconds (default: 30_000).
   * Individual entries may override this.
   */
  defaultTimeoutMs?: number;

  /**
   * If `true`, errors from one service during a phase are collected and
   * rethrown together after all services have been attempted, rather than
   * aborting the phase immediately (default: `false`).
   */
  continueOnError?: boolean;
}

/**
 * Manages the ordered initialisation, start, stop, and disposal of services.
 *
 * @example
 * ```ts
 * const lm = new LifecycleManager();
 *
 * lm.register(dbService, { name: 'database', priority: 10 });
 * lm.register(httpServer, { name: 'http', priority: 20 });
 *
 * await lm.init();
 * await lm.start();
 *
 * process.on('SIGTERM', async () => {
 *   await lm.stop();
 *   await lm.dispose();
 *   process.exit(0);
 * });
 * ```
 */
export class LifecycleManager {
  private readonly _entries: LifecycleEntry[] = [];
  private readonly _listeners: LifecycleEventListener[] = [];
  private readonly _hooks: Map<LifecyclePhase, LifecycleHook[]> = new Map();
  private readonly _options: Required<LifecycleManagerOptions>;

  /** Which phases have already been executed. */
  private readonly _completed = new Set<LifecyclePhase>();

  /** Current phase being executed (or `null` when idle). */
  private _currentPhase: LifecyclePhase | null = null;

  constructor(options: LifecycleManagerOptions = {}) {
    this._options = {
      defaultTimeoutMs: options.defaultTimeoutMs ?? 30_000,
      continueOnError: options.continueOnError ?? false,
    };
  }

  // -------------------------------------------------------------------------
  // Registration
  // -------------------------------------------------------------------------

  /**
   * Register a service with the lifecycle manager.
   *
   * @param service  - The service object to manage.
   * @param options  - Optional priority, name, and per-phase timeouts.
   * @returns `this` for chaining.
   */
  register(service: object, options: LifecycleEntryOptions = {}): this {
    const name =
      options.name ??
      (service.constructor !== Object ? service.constructor.name : 'anonymous');

    this._entries.push({
      service,
      priority: options.priority ?? 0,
      name,
      timeouts: options.timeouts ?? {},
    });
    return this;
  }

  /**
   * Unregister a service.
   * @returns `true` if the service was found and removed.
   */
  unregister(service: object): boolean {
    const idx = this._entries.findIndex((e) => e.service === service);
    if (idx === -1) return false;
    this._entries.splice(idx, 1);
    return true;
  }

  // -------------------------------------------------------------------------
  // Phase hooks
  // -------------------------------------------------------------------------

  /**
   * Register a hook to be called at the start of a lifecycle phase.
   * Hooks run before the services in that phase.
   *
   * @param phase - The phase to hook into.
   * @param hook  - Async or sync function called with the phase name.
   */
  addHook(phase: LifecyclePhase, hook: LifecycleHook): this {
    const existing = this._hooks.get(phase) ?? [];
    existing.push(hook);
    this._hooks.set(phase, existing);
    return this;
  }

  /** Remove a previously registered hook. */
  removeHook(phase: LifecyclePhase, hook: LifecycleHook): boolean {
    const hooks = this._hooks.get(phase);
    if (!hooks) return false;
    const idx = hooks.indexOf(hook);
    if (idx === -1) return false;
    hooks.splice(idx, 1);
    return true;
  }

  // -------------------------------------------------------------------------
  // Event listeners
  // -------------------------------------------------------------------------

  /** Subscribe to lifecycle events. */
  addEventListener(listener: LifecycleEventListener): this {
    this._listeners.push(listener);
    return this;
  }

  /** Unsubscribe a listener. */
  removeEventListener(listener: LifecycleEventListener): boolean {
    const idx = this._listeners.indexOf(listener);
    if (idx === -1) return false;
    this._listeners.splice(idx, 1);
    return true;
  }

  private _emit(event: LifecycleEvent): void {
    for (const listener of this._listeners) {
      try {
        listener(event);
      } catch {
        // Listener errors must not abort lifecycle
      }
    }
  }

  // -------------------------------------------------------------------------
  // Phase execution
  // -------------------------------------------------------------------------

  /** Execute the `init` phase (calls `.init()` on each service that has it). */
  async init(): Promise<void> {
    await this._runPhase('init', (svc) => {
      if (typeof (svc as { init?: unknown }).init === 'function') {
        return (svc as { init(): Promise<void> | void }).init();
      }
    });
  }

  /** Execute the `start` phase (calls `.start()` on each `Startable`). */
  async start(): Promise<void> {
    await this._runPhase('start', (svc) => {
      if (typeof (svc as Startable).start === 'function') {
        return (svc as Startable).start();
      }
    });
  }

  /**
   * Execute the `stop` phase (calls `.stop()` on each `Stoppable`).
   * Services are stopped in **reverse** priority order.
   */
  async stop(): Promise<void> {
    await this._runPhase('stop', (svc) => {
      if (typeof (svc as Stoppable).stop === 'function') {
        return (svc as Stoppable).stop();
      }
    }, { reverse: true });
  }

  /**
   * Execute the `dispose` phase (calls `.dispose()` on each `Disposable`).
   * Services are disposed in **reverse** priority order.
   */
  async dispose(): Promise<void> {
    await this._runPhase('dispose', (svc) => {
      if (typeof (svc as Disposable).dispose === 'function') {
        return (svc as Disposable).dispose();
      }
    }, { reverse: true });
  }

  /**
   * Convenience: stop and then dispose in one call.
   */
  async shutdown(): Promise<void> {
    await this.stop();
    await this.dispose();
  }

  // -------------------------------------------------------------------------
  // Internal phase runner
  // -------------------------------------------------------------------------

  private async _runPhase(
    phase: LifecyclePhase,
    invoke: (svc: object) => Promise<void> | void | undefined,
    opts: { reverse?: boolean } = {},
  ): Promise<void> {
    if (this._currentPhase !== null) {
      throw new LifecycleError(
        `Cannot start phase '${phase}' while phase '${this._currentPhase}' is still running`,
      );
    }

    this._currentPhase = phase;
    const startedAt = Date.now();

    // Run hooks first
    const hooks = this._hooks.get(phase) ?? [];
    for (const hook of hooks) {
      await hook(phase);
    }

    // Sort entries by priority
    const sorted = [...this._entries].sort((a, b) =>
      opts.reverse ? b.priority - a.priority : a.priority - b.priority,
    );

    this._emit({
      type: 'phaseStart',
      payload: { phase, serviceCount: sorted.length },
    });

    const errors: Array<{ name: string; error: unknown }> = [];

    for (const entry of sorted) {
      const timeoutMs = entry.timeouts[phase] ?? this._options.defaultTimeoutMs;

      try {
        const result = invoke(entry.service);
        if (result !== undefined) {
          await withTimeout(result, timeoutMs, `${entry.name}.${phase}`);
        }
      } catch (error) {
        if (this._options.continueOnError) {
          errors.push({ name: entry.name, error });
          this._emit({
            type: 'serviceError',
            payload: { phase, serviceName: entry.name, error },
          });
        } else {
          this._currentPhase = null;
          throw new LifecycleError(
            `Service '${entry.name}' failed during phase '${phase}': ${
              error instanceof Error ? error.message : String(error)
            }`,
            { phase, serviceName: entry.name, cause: error },
          );
        }
      }
    }

    this._completed.add(phase);
    this._currentPhase = null;

    this._emit({
      type: 'phaseComplete',
      payload: { phase, durationMs: Date.now() - startedAt },
    });

    if (errors.length > 0) {
      const summary = errors.map((e) => `${e.name}: ${String(e.error)}`).join('; ');
      throw new LifecycleError(
        `${errors.length} service(s) failed during phase '${phase}': ${summary}`,
        { phase, errors },
      );
    }
  }

  // -------------------------------------------------------------------------
  // State inspection
  // -------------------------------------------------------------------------

  /** Returns the set of phases that have completed. */
  get completedPhases(): ReadonlySet<LifecyclePhase> {
    return this._completed;
  }

  /** Returns the phase currently being executed, or `null`. */
  get currentPhase(): LifecyclePhase | null {
    return this._currentPhase;
  }

  /** Number of registered services. */
  get size(): number {
    return this._entries.length;
  }

  /** `true` when all four phases have completed. */
  get isFullyDisposed(): boolean {
    return (
      this._completed.has('init') &&
      this._completed.has('start') &&
      this._completed.has('stop') &&
      this._completed.has('dispose')
    );
  }
}
