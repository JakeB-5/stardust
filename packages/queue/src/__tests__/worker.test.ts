/**
 * Tests for Worker
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Worker } from '../worker.js';
import { MemoryQueueStore } from '../storage/memory.js';
import { Job } from '../job.js';

type Data = { n: number };

function makeStore() {
  return new MemoryQueueStore<Data>();
}

async function addJob(store: MemoryQueueStore<Data>, n: number, opts = {}) {
  const job = new Job<Data>('test', { n }, opts);
  await store.enqueue(job);
  return job;
}

describe('Worker – basic processing', () => {
  it('processes a single job', async () => {
    const store = makeStore();
    const results: number[] = [];

    const worker = new Worker<Data, number>(store, async (job) => {
      results.push(job.data.n);
      return job.data.n;
    }, { pollInterval: 20 });

    await addJob(store, 42);
    await new Promise((r) => setTimeout(r, 200));

    expect(results).toContain(42);
    await worker.close();
  });

  it('processes multiple jobs', async () => {
    const store = makeStore();
    const results: number[] = [];

    const worker = new Worker<Data, number>(store, async (job) => {
      results.push(job.data.n);
      return job.data.n;
    }, { concurrency: 2, pollInterval: 20 });

    for (let i = 1; i <= 5; i++) await addJob(store, i);
    await new Promise((r) => setTimeout(r, 300));

    expect(results.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
    await worker.close();
  });

  it('marks job as completed after success', async () => {
    const store = makeStore();
    const job = await addJob(store, 1);

    const worker = new Worker<Data>(store, async () => 'done', { pollInterval: 20 });
    await new Promise((r) => setTimeout(r, 200));

    const updated = await store.getJob(job.id);
    expect(updated?.status).toBe('completed');
    await worker.close();
  });

  it('marks job as failed after handler throws', async () => {
    const store = makeStore();
    const job = await addJob(store, 1);

    const worker = new Worker<Data>(store, async () => {
      throw new Error('boom');
    }, { pollInterval: 20 });

    await new Promise((r) => setTimeout(r, 200));

    const updated = await store.getJob(job.id);
    expect(updated?.status).toBe('failed');
    await worker.close();
  });
});

describe('Worker – concurrency', () => {
  it('respects concurrency limit', async () => {
    const store = makeStore();
    let concurrent = 0;
    let maxConcurrent = 0;

    const worker = new Worker<Data>(store, async () => {
      concurrent++;
      maxConcurrent = Math.max(maxConcurrent, concurrent);
      await new Promise((r) => setTimeout(r, 50));
      concurrent--;
    }, { concurrency: 2, pollInterval: 10 });

    for (let i = 0; i < 6; i++) await addJob(store, i);
    await new Promise((r) => setTimeout(r, 500));

    expect(maxConcurrent).toBeLessThanOrEqual(2);
    await worker.close();
  });

  it('runs up to concurrency limit in parallel', async () => {
    const store = makeStore();
    let concurrent = 0;
    let reachedTwo = false;

    const worker = new Worker<Data>(store, async () => {
      concurrent++;
      if (concurrent >= 2) reachedTwo = true;
      await new Promise((r) => setTimeout(r, 80));
      concurrent--;
    }, { concurrency: 2, pollInterval: 10 });

    for (let i = 0; i < 4; i++) await addJob(store, i);
    await new Promise((r) => setTimeout(r, 400));

    expect(reachedTwo).toBe(true);
    await worker.close();
  });
});

describe('Worker – retry', () => {
  it('retries a job when canRetry is true', async () => {
    const store = makeStore();
    let callCount = 0;

    const worker = new Worker<Data>(store, async () => {
      callCount++;
      if (callCount < 3) throw new Error('not yet');
      return 'ok';
    }, { pollInterval: 20 });

    await addJob(store, 1, { attempts: 3 });
    await new Promise((r) => setTimeout(r, 400));

    expect(callCount).toBe(3);
    await worker.close();
  });

  it('stops retrying after maxAttempts', async () => {
    const store = makeStore();
    let callCount = 0;

    const worker = new Worker<Data>(store, async () => {
      callCount++;
      throw new Error('always fails');
    }, { pollInterval: 20 });

    await addJob(store, 1, { attempts: 2 });
    await new Promise((r) => setTimeout(r, 300));

    expect(callCount).toBe(2);
    await worker.close();
  });
});

describe('Worker – events', () => {
  it('emits "active" when job starts', async () => {
    const store = makeStore();
    const activeIds: string[] = [];

    const worker = new Worker<Data>(store, async () => {}, { pollInterval: 20 });
    worker.on('active', (id: string) => activeIds.push(id));

    const job = await addJob(store, 1);
    await new Promise((r) => setTimeout(r, 200));

    expect(activeIds).toContain(job.id);
    await worker.close();
  });

  it('emits "completed" when job succeeds', async () => {
    const store = makeStore();
    const completedIds: string[] = [];

    const worker = new Worker<Data>(store, async () => 'result', { pollInterval: 20 });
    worker.on('completed', (id: string) => completedIds.push(id));

    const job = await addJob(store, 1);
    await new Promise((r) => setTimeout(r, 200));

    expect(completedIds).toContain(job.id);
    await worker.close();
  });

  it('emits "failed" when job exhausts retries', async () => {
    const store = makeStore();
    const failedIds: string[] = [];

    const worker = new Worker<Data>(store, async () => { throw new Error('fail'); }, { pollInterval: 20 });
    worker.on('failed', (id: string) => failedIds.push(id));

    const job = await addJob(store, 1, { attempts: 1 });
    await new Promise((r) => setTimeout(r, 200));

    expect(failedIds).toContain(job.id);
    await worker.close();
  });

  it('emits "drained" when all jobs are done', async () => {
    const store = makeStore();
    let drained = false;

    const worker = new Worker<Data>(store, async () => {}, { pollInterval: 20 });
    worker.on('drained', () => { drained = true; });

    await addJob(store, 1);
    await new Promise((r) => setTimeout(r, 300));

    expect(drained).toBe(true);
    await worker.close();
  });
});

describe('Worker – pause / resume', () => {
  it('pause() stops picking up new jobs', async () => {
    const store = makeStore();
    const processed: number[] = [];

    const worker = new Worker<Data>(store, async (job) => {
      processed.push(job.data.n);
    }, { pollInterval: 20 });

    worker.pause();
    await addJob(store, 1);
    await new Promise((r) => setTimeout(r, 150));

    expect(processed).toHaveLength(0);
    expect(worker.isPaused).toBe(true);

    worker.resume();
    await new Promise((r) => setTimeout(r, 200));
    expect(processed).toContain(1);

    await worker.close();
  });

  it('emits paused / resumed events', async () => {
    const store = makeStore();
    const events: string[] = [];

    const worker = new Worker<Data>(store, async () => {}, { pollInterval: 100 });
    worker.on('paused', () => events.push('paused'));
    worker.on('resumed', () => events.push('resumed'));

    worker.pause();
    worker.resume();

    expect(events).toContain('paused');
    expect(events).toContain('resumed');

    await worker.close();
  });
});

describe('Worker – drain()', () => {
  it('resolves when queue is empty', async () => {
    const store = makeStore();
    const worker = new Worker<Data>(store, async () => {
      await new Promise((r) => setTimeout(r, 30));
    }, { concurrency: 2, pollInterval: 10 });

    for (let i = 0; i < 4; i++) await addJob(store, i);
    await worker.drain();

    expect(worker.activeCount).toBe(0);
    await worker.close();
  });
});

describe('Worker – graceful shutdown', () => {
  it('close() waits for active jobs to finish', async () => {
    const store = makeStore();
    let finished = false;

    const worker = new Worker<Data>(store, async () => {
      await new Promise((r) => setTimeout(r, 100));
      finished = true;
    }, { pollInterval: 10 });

    await addJob(store, 1);
    await new Promise((r) => setTimeout(r, 30)); // Let job start

    const closePromise = worker.close();
    await closePromise;

    expect(finished).toBe(true);
  });

  it('close() is idempotent', async () => {
    const store = makeStore();
    const worker = new Worker<Data>(store, async () => {}, { pollInterval: 100 });
    await worker.close();
    await expect(worker.close()).resolves.not.toThrow();
  });
});

describe('Worker – timeout', () => {
  it('fails job when it exceeds timeout', async () => {
    const store = makeStore();
    const failedIds: string[] = [];

    const worker = new Worker<Data>(store, async () => {
      await new Promise((r) => setTimeout(r, 500));
    }, { pollInterval: 10 });
    worker.on('failed', (id: string) => failedIds.push(id));

    const job = await addJob(store, 1, { timeout: 50, attempts: 1 });
    await new Promise((r) => setTimeout(r, 300));

    expect(failedIds).toContain(job.id);
    await worker.close();
  });
});
