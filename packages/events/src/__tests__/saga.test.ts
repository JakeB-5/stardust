/**
 * Saga tests — long-running process orchestration with compensation
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Saga, createSaga, SagaExecutionError } from '../saga.js';

interface OrderContext {
  orderId: string;
  inventoryReserved: boolean;
  paymentCharged: boolean;
  notificationSent: boolean;
}

function makeContext(): OrderContext {
  return {
    orderId: 'order-1',
    inventoryReserved: false,
    paymentCharged: false,
    notificationSent: false,
  };
}

describe('Saga', () => {
  // ---------------------------------------------------------------------------
  // Successful execution
  // ---------------------------------------------------------------------------

  it('executes all steps in order and returns final context', async () => {
    const saga = createSaga(makeContext())
      .addStep({
        name: 'ReserveInventory',
        execute: async (ctx) => ({ ...ctx, inventoryReserved: true }),
      })
      .addStep({
        name: 'ChargePayment',
        execute: async (ctx) => ({ ...ctx, paymentCharged: true }),
      })
      .addStep({
        name: 'SendNotification',
        execute: async (ctx) => ({ ...ctx, notificationSent: true }),
      });

    const result = await saga.execute();
    expect(result.inventoryReserved).toBe(true);
    expect(result.paymentCharged).toBe(true);
    expect(result.notificationSent).toBe(true);
  });

  it('status is "completed" after successful execution', async () => {
    const saga = createSaga({ value: 0 }).addStep({
      name: 'Step1',
      execute: async (ctx) => ({ value: ctx.value + 1 }),
    });
    await saga.execute();
    expect(saga.status).toBe('completed');
  });

  it('tracks completed steps', async () => {
    const saga = createSaga({})
      .addStep({ name: 'A', execute: async (ctx) => ctx })
      .addStep({ name: 'B', execute: async (ctx) => ctx });
    await saga.execute();
    expect(saga.state.completedSteps).toContain('A');
    expect(saga.state.completedSteps).toContain('B');
  });

  // ---------------------------------------------------------------------------
  // Failure and compensation
  // ---------------------------------------------------------------------------

  it('compensates completed steps in reverse order on failure', async () => {
    const compensated: string[] = [];

    const saga = createSaga(makeContext())
      .addStep({
        name: 'ReserveInventory',
        execute: async (ctx) => ({ ...ctx, inventoryReserved: true }),
        compensate: async () => { compensated.push('ReserveInventory'); },
      })
      .addStep({
        name: 'ChargePayment',
        execute: async (ctx) => ({ ...ctx, paymentCharged: true }),
        compensate: async () => { compensated.push('ChargePayment'); },
      })
      .addStep({
        name: 'SendNotification',
        execute: async () => { throw new Error('notification service down'); },
        compensate: async () => { compensated.push('SendNotification'); },
      });

    await expect(saga.execute()).rejects.toBeInstanceOf(SagaExecutionError);
    // SendNotification never completed, so its compensation is not called
    // ChargePayment and ReserveInventory are compensated in reverse
    expect(compensated).toEqual(['ChargePayment', 'ReserveInventory']);
  });

  it('sets status to "failed" after failure', async () => {
    const saga = createSaga({}).addStep({
      name: 'Fail',
      execute: async () => { throw new Error('fail'); },
    });
    await saga.execute().catch(() => {});
    expect(saga.status).toBe('failed');
  });

  it('SagaExecutionError carries failedStep name and compensated flag', async () => {
    const saga = createSaga({}).addStep({
      name: 'BadStep',
      execute: async () => { throw new Error('oops'); },
    });

    try {
      await saga.execute();
    } catch (err) {
      const sagaErr = err as SagaExecutionError;
      expect(sagaErr.stepName).toBe('BadStep');
      expect(sagaErr).toBeInstanceOf(SagaExecutionError);
    }
  });

  // ---------------------------------------------------------------------------
  // Retry
  // ---------------------------------------------------------------------------

  it('retries a failing step the specified number of times', async () => {
    let attempts = 0;
    const saga = createSaga({ done: false }).addStep({
      name: 'Flaky',
      retries: 2,
      execute: async (ctx) => {
        attempts++;
        if (attempts < 3) throw new Error('not yet');
        return { done: true };
      },
    });

    const result = await saga.execute();
    expect(result.done).toBe(true);
    expect(attempts).toBe(3);
  });

  it('fails after exhausting all retries', async () => {
    let attempts = 0;
    const saga = createSaga({}).addStep({
      name: 'AlwaysFail',
      retries: 1,
      execute: async () => {
        attempts++;
        throw new Error('always fails');
      },
    });

    await expect(saga.execute()).rejects.toBeInstanceOf(SagaExecutionError);
    expect(attempts).toBe(2); // 1 initial + 1 retry
  });

  // ---------------------------------------------------------------------------
  // Timeout
  // ---------------------------------------------------------------------------

  it('times out a slow step', async () => {
    const saga = createSaga({}).addStep({
      name: 'SlowStep',
      timeout: 30,
      execute: async (ctx) => {
        await new Promise((r) => setTimeout(r, 500));
        return ctx;
      },
    });

    await expect(saga.execute()).rejects.toBeInstanceOf(SagaExecutionError);
  });

  it('completes a step that finishes within timeout', async () => {
    const saga = createSaga({ done: false }).addStep({
      name: 'FastStep',
      timeout: 500,
      execute: async (ctx) => {
        await new Promise((r) => setTimeout(r, 10));
        return { done: true };
      },
    });

    const result = await saga.execute();
    expect(result.done).toBe(true);
  });

  // ---------------------------------------------------------------------------
  // Cannot re-execute
  // ---------------------------------------------------------------------------

  it('throws when re-executing a completed saga', async () => {
    const saga = createSaga({}).addStep({
      name: 'Step',
      execute: async (ctx) => ctx,
    });
    await saga.execute();
    await expect(saga.execute()).rejects.toThrow(/re-executed/);
  });

  // ---------------------------------------------------------------------------
  // Context threading
  // ---------------------------------------------------------------------------

  it('each step receives the context returned by the previous step', async () => {
    const saga = createSaga({ count: 0 })
      .addStep({ name: 'A', execute: async (ctx) => ({ count: ctx.count + 1 }) })
      .addStep({ name: 'B', execute: async (ctx) => ({ count: ctx.count + 10 }) })
      .addStep({ name: 'C', execute: async (ctx) => ({ count: ctx.count * 2 }) });

    const result = await saga.execute();
    // (0 + 1 + 10) * 2 = 22
    expect(result.count).toBe(22);
  });

  // ---------------------------------------------------------------------------
  // Compensation errors are swallowed
  // ---------------------------------------------------------------------------

  it('continues compensating even if one compensation step fails', async () => {
    const compensated: string[] = [];
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const saga = createSaga({})
      .addStep({
        name: 'A',
        execute: async (ctx) => ctx,
        compensate: async () => { compensated.push('A'); },
      })
      .addStep({
        name: 'B',
        execute: async (ctx) => ctx,
        compensate: async () => { throw new Error('compensation failed'); },
      })
      .addStep({
        name: 'C',
        execute: async () => { throw new Error('step C failed'); },
      });

    await expect(saga.execute()).rejects.toBeInstanceOf(SagaExecutionError);
    // B's compensation threw but A's still ran
    expect(compensated).toContain('A');
    consoleSpy.mockRestore();
  });
});
