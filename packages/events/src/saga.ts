/**
 * @stardust/events - Saga / Process Manager
 *
 * Orchestrates long-running processes with compensation (rollback) support.
 * Each step can be retried independently; failures trigger reverse-order
 * compensation of all previously completed steps.
 */

import type { SagaStep, SagaState, SagaStatus } from './types.js';
import { SagaExecutionError } from './types.js';

export { SagaExecutionError };
export type { SagaStep, SagaState, SagaStatus };

// ---------------------------------------------------------------------------
// Timeout helper
// ---------------------------------------------------------------------------

function withTimeout<T>(promise: Promise<T>, ms: number, stepName: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Saga step '${stepName}' timed out after ${ms}ms`));
    }, ms);

    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

// ---------------------------------------------------------------------------
// Saga class
// ---------------------------------------------------------------------------

/**
 * Executes a series of steps with compensation (rollback) on failure.
 *
 * Steps run sequentially. Each step receives the current context and must
 * return the (optionally updated) context. If any step fails after all
 * retries are exhausted, compensation functions for already-completed steps
 * are called in reverse order.
 *
 * @example
 * ```ts
 * const saga = new Saga({ orderId: '123', total: 99.99 })
 *   .addStep({
 *     name: 'ReserveInventory',
 *     execute: async (ctx) => { await reserve(ctx.orderId); return ctx; },
 *     compensate: async (ctx) => { await release(ctx.orderId); },
 *   })
 *   .addStep({
 *     name: 'ChargePayment',
 *     execute: async (ctx) => { await charge(ctx.total); return ctx; },
 *     compensate: async (ctx) => { await refund(ctx.total); },
 *   });
 *
 * const finalContext = await saga.execute();
 * ```
 */
export class Saga<TContext = unknown> {
  private readonly steps: SagaStep<TContext>[] = [];
  private _state: SagaState<TContext>;

  constructor(initialContext: TContext) {
    this._state = {
      status: 'pending',
      completedSteps: [],
      context: initialContext,
    };
  }

  // ---------------------------------------------------------------------------
  // Step builder
  // ---------------------------------------------------------------------------

  /**
   * Add a step to the saga.
   */
  addStep(step: SagaStep<TContext>): this {
    this.steps.push(step);
    return this;
  }

  // ---------------------------------------------------------------------------
  // State access
  // ---------------------------------------------------------------------------

  /** Current execution state. */
  get state(): Readonly<SagaState<TContext>> {
    return this._state;
  }

  /** Current saga status. */
  get status(): SagaStatus {
    return this._state.status;
  }

  // ---------------------------------------------------------------------------
  // Execution
  // ---------------------------------------------------------------------------

  /**
   * Execute all steps in order.
   *
   * @returns The final context after all steps complete.
   * @throws SagaExecutionError if any step fails and compensation was attempted.
   */
  async execute(): Promise<TContext> {
    if (this._state.status !== 'pending') {
      throw new Error(
        `Saga cannot be re-executed in status '${this._state.status}'. Create a new Saga instance.`,
      );
    }

    this._state = { ...this._state, status: 'running' };

    for (const step of this.steps) {
      const success = await this._executeStep(step);

      if (!success) {
        // Step failed after all retries — compensate
        this._state = { ...this._state, status: 'compensating', failedStep: step.name };
        const compensated = await this._compensate();

        this._state = { ...this._state, status: 'failed' };
        throw new SagaExecutionError(
          step.name,
          this._state.error ?? new Error(`Step '${step.name}' failed`),
          compensated,
        );
      }
    }

    this._state = { ...this._state, status: 'completed' };
    return this._state.context;
  }

  // ---------------------------------------------------------------------------
  // Private step execution
  // ---------------------------------------------------------------------------

  private async _executeStep(step: SagaStep<TContext>): Promise<boolean> {
    const maxAttempts = (step.retries ?? 0) + 1;
    let lastError: Error | undefined;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        let p: Promise<TContext> = Promise.resolve(step.execute(this._state.context));

        if (step.timeout !== undefined) {
          p = withTimeout(p, step.timeout, step.name);
        }

        const nextContext = await p;
        this._state = {
          ...this._state,
          context: nextContext,
          completedSteps: [...this._state.completedSteps, step.name],
        };
        return true;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));

        if (attempt < maxAttempts - 1) {
          // Will retry
          continue;
        }
      }
    }

    // All attempts exhausted
    this._state = { ...this._state, error: lastError };
    return false;
  }

  // ---------------------------------------------------------------------------
  // Compensation
  // ---------------------------------------------------------------------------

  /**
   * Run compensation for all completed steps in reverse order.
   *
   * @returns true if all compensations succeeded, false if any failed.
   */
  private async _compensate(): Promise<boolean> {
    const completedStepNames = [...this._state.completedSteps].reverse();
    let allSucceeded = true;

    for (const stepName of completedStepNames) {
      const step = this.steps.find((s) => s.name === stepName);
      if (!step?.compensate) continue;

      try {
        await step.compensate(this._state.context);
      } catch (compensationError) {
        allSucceeded = false;
        console.error(
          `[Saga] Compensation for step '${stepName}' failed:`,
          compensationError,
        );
        // Continue compensating other steps despite this failure
      }
    }

    return allSucceeded;
  }
}

// ---------------------------------------------------------------------------
// Convenience builder
// ---------------------------------------------------------------------------

/**
 * Create a new Saga with an initial context.
 *
 * @example
 * ```ts
 * const result = await createSaga({ orderId: '1' })
 *   .addStep({ name: 'Reserve', execute: ..., compensate: ... })
 *   .execute();
 * ```
 */
export function createSaga<TContext>(initialContext: TContext): Saga<TContext> {
  return new Saga(initialContext);
}
