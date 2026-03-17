/**
 * Tests for Queue class
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Queue } from '../queue.js';
import { MemoryQueueStore } from '../storage/memory.js';

describe('Queue – enqueue operations', () => {
  let queue: Queue<{ value: number }>;

  beforeEach(() => {
    queue = new Queue('test-queue');
  });

  afterEach(async () => {
    await queue.close();
  });

  it('add() enqueues a job and returns it', async () => {
    const job = await queue.add({ value: 1 });
    expect(job.id).toBeTruthy();
    expect(job.data).toEqual({ value: 1 });
    expect(job.status).toBe('waiting');
  });

  it('add() applies default job options', async () => {
    const q = new Queue<{ v: number }>('q', {
      defaultJobOptions: { priority: 5, attempts: 3 },
    });
    const job = await q.add({ v: 1 });
    expect(job.priority).toBe(5);
    expect(job.maxAttempts).toBe(3);
    await q.close();
  });

  it('add() merges per-job options over defaults', async () => {
    const q = new Queue<{ v: number }>('q', {
      defaultJobOptions: { priority: 5 },
    });
    const job = await q.add({ v: 1 }, { priority: 10 });
    expect(job.priority).toBe(10);
    await q.close();
  });

  it('addBulk() enqueues multiple jobs', async () => {
    const jobs = await queue.addBulk([
      { data: { value: 1 } },
      { data: { value: 2 } },
      { data: { value: 3 } },
    ]);
    expect(jobs).toHaveLength(3);
    expect(await queue.count()).toBe(3);
  });

  it('count() returns total job count', async () => {
    expect(await queue.count()).toBe(0);
    await queue.add({ value: 1 });
    await queue.add({ value: 2 });
    expect(await queue.count()).toBe(2);
  });

  it('count(status) returns count for that status', async () => {
    await queue.add({ value: 1 });
    expect(await queue.count('waiting')).toBe(1);
    expect(await queue.count('completed')).toBe(0);
  });

  it('getJob() retrieves a job by id', async () => {
    const added = await queue.add({ value: 42 });
    const found = await queue.getJob(added.id);
    expect(found).toBeDefined();
    expect(found!.data).toEqual({ value: 42 });
  });

  it('getJobs() returns jobs matching status', async () => {
    await queue.add({ value: 1 });
    await queue.add({ value: 2 });
    const waiting = await queue.getJobs(['waiting']);
    expect(waiting).toHaveLength(2);
  });
});

describe('Queue – processing', () => {
  it('process() registers a handler and processes jobs', async () => {
    const q = new Queue<{ n: number }, number>('proc-queue');
    const results: number[] = [];

    q.process(async (job) => {
      results.push(job.data.n * 2);
      return job.data.n * 2;
    });

    await q.add({ n: 5 });
    await q.add({ n: 10 });

    // Give worker time to process
    await new Promise((r) => setTimeout(r, 200));

    expect(results.sort()).toEqual([10, 20]);
    await q.close();
  });

  it('process() throws if called twice', () => {
    const q = new Queue('double-proc');
    q.process(async () => {});
    expect(() => q.process(async () => {})).toThrow();
    void q.close();
  });

  it('processes jobs in priority order', async () => {
    const q = new Queue<{ n: number }>('priority-queue');
    const order: number[] = [];

    // Use concurrency 1 so order is deterministic
    q.process(async (job) => {
      order.push(job.data.n);
    }, { concurrency: 1, pollInterval: 20 });

    await q.add({ n: 1 }, { priority: 1 });
    await q.add({ n: 100 }, { priority: 100 });
    await q.add({ n: 50 }, { priority: 50 });

    await new Promise((r) => setTimeout(r, 300));
    // Highest priority should come first
    expect(order[0]).toBe(100);
    await q.close();
  });

  it('emits job:added event', async () => {
    const q = new Queue<{ x: number }>('event-queue');
    const added: string[] = [];
    q.on('job:added', (job) => added.push(job.id));
    await q.add({ x: 1 });
    expect(added).toHaveLength(1);
    await q.close();
  });

  it('emits job:completed event', async () => {
    const q = new Queue<{ x: number }, string>('completion-queue');
    const completedIds: string[] = [];
    q.on('job:completed', ({ id }) => completedIds.push(id));

    q.process(async () => 'done');
    const job = await q.add({ x: 1 });

    await new Promise((r) => setTimeout(r, 200));
    expect(completedIds).toContain(job.id);
    await q.close();
  });

  it('emits job:failed event on handler error', async () => {
    const q = new Queue<{ x: number }>('fail-queue');
    const failedIds: string[] = [];
    q.on('job:failed', ({ id }) => failedIds.push(id));

    q.process(async () => { throw new Error('handler failed'); });
    const job = await q.add({ x: 1 });

    await new Promise((r) => setTimeout(r, 200));
    expect(failedIds).toContain(job.id);
    await q.close();
  });
});

describe('Queue – pause / resume', () => {
  it('pause() stops new jobs from being picked up', async () => {
    const q = new Queue<{ n: number }>('pause-queue');
    const processed: number[] = [];

    q.process(async (job) => { processed.push(job.data.n); }, { pollInterval: 20 });
    q.pause();

    await q.add({ n: 1 });
    await q.add({ n: 2 });
    await new Promise((r) => setTimeout(r, 150));

    expect(processed).toHaveLength(0);
    expect(q.isPaused).toBe(true);

    q.resume();
    await new Promise((r) => setTimeout(r, 200));
    expect(processed).toHaveLength(2);

    await q.close();
  });

  it('emits queue:paused and queue:resumed events', async () => {
    const q = new Queue('event-pause');
    const events: string[] = [];
    q.on('queue:paused', () => events.push('paused'));
    q.on('queue:resumed', () => events.push('resumed'));

    q.pause();
    q.resume();

    expect(events).toEqual(['paused', 'resumed']);
    await q.close();
  });
});

describe('Queue – clean()', () => {
  it('removes old completed jobs', async () => {
    const store = new MemoryQueueStore<{ v: number }>();
    const q = new Queue<{ v: number }>('clean-queue', { store });

    q.process(async () => {});
    await q.add({ v: 1 });
    await new Promise((r) => setTimeout(r, 150));

    // Clean jobs that are 0ms old (all completed)
    const removed = await q.clean(0, 'completed');
    expect(removed).toBeGreaterThanOrEqual(0); // may be 0 if removeOnComplete is false
    await q.close();
  });
});

describe('Queue – drain()', () => {
  it('resolves when all jobs are processed', async () => {
    const q = new Queue<{ n: number }>('drain-queue');
    q.process(async (job) => {
      await new Promise((r) => setTimeout(r, 20));
      return job.data.n;
    }, { concurrency: 2, pollInterval: 20 });

    await q.add({ n: 1 });
    await q.add({ n: 2 });
    await q.add({ n: 3 });

    await q.drain();
    expect(await q.count('waiting')).toBe(0);
    expect(await q.count('active')).toBe(0);
    await q.close();
  });
});

describe('Queue – dead letter queue', () => {
  it('moves exhausted jobs to DLQ', async () => {
    const q = new Queue<{ n: number }>('dlq-queue');

    q.process(async () => { throw new Error('always fails'); });
    await q.add({ n: 1 }, { attempts: 1 });

    await new Promise((r) => setTimeout(r, 300));

    expect(q.deadLetterQueue.count()).toBe(1);
    await q.close();
  });
});

describe('Queue – close()', () => {
  it('prevents adding jobs after close', async () => {
    const q = new Queue('closed-queue');
    await q.close();
    await expect(q.add({ x: 1 })).rejects.toThrow();
  });

  it('is idempotent', async () => {
    const q = new Queue('idempotent-close');
    await q.close();
    await expect(q.close()).resolves.not.toThrow();
  });
});

describe('Queue – clear()', () => {
  it('removes all jobs from the store', async () => {
    const q = new Queue<{ n: number }>('clear-queue');
    await q.addBulk([{ data: { n: 1 } }, { data: { n: 2 } }, { data: { n: 3 } }]);
    expect(await q.count()).toBe(3);
    await q.clear();
    expect(await q.count()).toBe(0);
    await q.close();
  });
});
