/**
 * Tests for Job lifecycle
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { Job } from '../job.js';

describe('Job – construction', () => {
  it('creates a job with defaults', () => {
    const job = new Job('test', { value: 1 });
    expect(job.id).toBeTruthy();
    expect(job.name).toBe('test');
    expect(job.data).toEqual({ value: 1 });
    expect(job.status).toBe('waiting');
    expect(job.priority).toBe(0);
    expect(job.maxAttempts).toBe(1);
    expect(job.attempts).toBe(0);
    expect(job.currentProgress).toBe(0);
    expect(job.logs).toHaveLength(0);
  });

  it('creates a delayed job when delay option is set', () => {
    const job = new Job('test', {}, { delay: 5000 });
    expect(job.status).toBe('delayed');
    expect(job.processAfter).toBeInstanceOf(Date);
    expect(job.processAfter!.getTime()).toBeGreaterThan(Date.now());
  });

  it('assigns priority from options', () => {
    const job = new Job('test', {}, { priority: 10 });
    expect(job.priority).toBe(10);
  });

  it('assigns maxAttempts from attempts option', () => {
    const job = new Job('test', {}, { attempts: 5 });
    expect(job.maxAttempts).toBe(5);
  });

  it('generates unique IDs', () => {
    const ids = new Set(Array.from({ length: 100 }, () => new Job('t', {}).id));
    expect(ids.size).toBe(100);
  });
});

describe('Job – progress()', () => {
  it('updates progress value', () => {
    const job = new Job('test', {});
    job.progress(50);
    expect(job.currentProgress).toBe(50);
  });

  it('throws on out-of-range progress', () => {
    const job = new Job('test', {});
    expect(() => job.progress(-1)).toThrow();
    expect(() => job.progress(101)).toThrow();
  });

  it('accepts 0 and 100', () => {
    const job = new Job('test', {});
    expect(() => job.progress(0)).not.toThrow();
    expect(() => job.progress(100)).not.toThrow();
  });
});

describe('Job – log()', () => {
  it('appends log entries with timestamp', () => {
    const job = new Job('test', {});
    job.log('step 1');
    job.log('step 2');
    expect(job.logs).toHaveLength(2);
    expect(job.logs[0]).toContain('step 1');
    expect(job.logs[1]).toContain('step 2');
  });
});

describe('Job – moveToActive()', () => {
  it('transitions to active status', () => {
    const job = new Job('test', {});
    job.moveToActive('lock-abc');
    expect(job.status).toBe('active');
    expect(job.startedAt).toBeInstanceOf(Date);
    expect(job.lockToken).toBe('lock-abc');
    expect(job.attempts).toBe(1);
  });
});

describe('Job – moveToCompleted()', () => {
  it('transitions to completed and stores result', () => {
    const job = new Job<unknown, string>('test', {});
    job.moveToActive('lock');
    job.moveToCompleted('done');
    expect(job.status).toBe('completed');
    expect(job.result).toBe('done');
    expect(job.completedAt).toBeInstanceOf(Date);
    expect(job.currentProgress).toBe(100);
    expect(job.lockToken).toBeUndefined();
  });
});

describe('Job – moveToFailed()', () => {
  it('transitions to failed with Error object', () => {
    const job = new Job('test', {});
    job.moveToActive('lock');
    const err = new Error('something broke');
    job.moveToFailed(err);
    expect(job.status).toBe('failed');
    expect(job.failedAt).toBeInstanceOf(Date);
    expect(job.errorMessage).toBe('something broke');
    expect(job.error).toBe(err);
  });

  it('transitions to failed with string message', () => {
    const job = new Job('test', {});
    job.moveToFailed('string error');
    expect(job.status).toBe('failed');
    expect(job.errorMessage).toBe('string error');
    expect(job.error).toBeInstanceOf(Error);
  });
});

describe('Job – retry()', () => {
  it('re-queues job as waiting when canRetry', () => {
    const job = new Job('test', {}, { attempts: 3 });
    job.moveToActive('lock');
    job.moveToFailed(new Error('oops'));
    job.retry();
    expect(job.status).toBe('waiting');
    expect(job.error).toBeUndefined();
    expect(job.lockToken).toBeUndefined();
  });

  it('creates a delayed job when backoff is configured', () => {
    const job = new Job('test', {}, {
      attempts: 3,
      backoff: { type: 'fixed', delay: 1000 },
    });
    job.moveToActive('lock');
    job.retry();
    expect(job.status).toBe('delayed');
    expect(job.processAfter).toBeInstanceOf(Date);
  });

  it('throws when canRetry is false', () => {
    const job = new Job('test', {}, { attempts: 1 });
    job.moveToActive('lock');
    job.moveToCompleted(null);
    // attempts = 1, maxAttempts = 1
    expect(() => job.retry()).toThrow();
  });
});

describe('Job – canRetry', () => {
  it('is true when attemptsMade < maxAttempts', () => {
    const job = new Job('test', {}, { attempts: 3 });
    expect(job.canRetry).toBe(true);
    job.moveToActive('l');
    expect(job.canRetry).toBe(true); // 1 < 3
  });

  it('is false when all attempts exhausted', () => {
    const job = new Job('test', {}, { attempts: 1 });
    job.moveToActive('l');
    expect(job.canRetry).toBe(false); // 1 == 1
  });
});

describe('Job – moveToPaused() / resume()', () => {
  it('pauses and resumes a waiting job', () => {
    const job = new Job('test', {});
    job.moveToPaused();
    expect(job.status).toBe('paused');
    job.resume();
    expect(job.status).toBe('waiting');
  });

  it('does not pause an active job', () => {
    const job = new Job('test', {});
    job.moveToActive('lock');
    job.moveToPaused();
    expect(job.status).toBe('active'); // unchanged
  });
});

describe('Job – isReady', () => {
  it('is true for waiting jobs', () => {
    const job = new Job('test', {});
    expect(job.isReady).toBe(true);
  });

  it('is false for delayed jobs with future processAfter', () => {
    const job = new Job('test', {}, { delay: 60_000 });
    expect(job.isReady).toBe(false);
  });
});

describe('Job – heartbeat()', () => {
  it('updates lastHeartbeat', async () => {
    const job = new Job('test', {});
    job.moveToActive('lock');
    const before = job.lastHeartbeat!.getTime();
    await new Promise((r) => setTimeout(r, 5));
    job.heartbeat();
    expect(job.lastHeartbeat!.getTime()).toBeGreaterThan(before);
  });
});

describe('Job – toJSON() / fromJSON()', () => {
  it('round-trips a waiting job', () => {
    const original = new Job('my-job', { x: 42 }, { priority: 5, attempts: 3 });
    const raw = original.toJSON();
    const restored = Job.fromJSON<{ x: number }>(raw as Record<string, unknown>);

    expect(restored.name).toBe('my-job');
    expect(restored.data).toEqual({ x: 42 });
    expect(restored.priority).toBe(5);
    expect(restored.maxAttempts).toBe(3);
    expect(restored.status).toBe('waiting');
  });

  it('round-trips a completed job', () => {
    const job = new Job<unknown, string>('test', {});
    job.moveToActive('lock');
    job.moveToCompleted('result');
    const raw = job.toJSON();
    const restored = Job.fromJSON<unknown, string>(raw as Record<string, unknown>);
    expect(restored.status).toBe('completed');
    expect(restored.result).toBe('result');
    expect(restored.completedAt).toBeInstanceOf(Date);
  });
});
