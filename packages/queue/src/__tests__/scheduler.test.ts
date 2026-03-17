/**
 * Tests for Scheduler
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Scheduler } from '../scheduler.js';
import { Queue } from '../queue.js';

describe('Scheduler – basic scheduling', () => {
  let queue: Queue<{ label: string }>;
  let scheduler: Scheduler<{ label: string }>;

  beforeEach(() => {
    queue = new Queue('sched-queue');
    scheduler = new Scheduler(queue, { tickInterval: 100 });
  });

  afterEach(async () => {
    await scheduler.close();
    await queue.close();
  });

  it('registers a schedule', () => {
    scheduler.schedule('my-job', '* * * * *', { label: 'test' });
    expect(scheduler.size).toBe(1);
    const schedules = scheduler.getScheduled();
    expect(schedules[0].name).toBe('my-job');
    expect(schedules[0].cronExpression).toBe('* * * * *');
  });

  it('unschedule() removes a schedule by name', () => {
    scheduler.schedule('job-a', '* * * * *', { label: 'a' });
    scheduler.schedule('job-b', '* * * * *', { label: 'b' });
    expect(scheduler.size).toBe(2);
    const removed = scheduler.unschedule('job-a');
    expect(removed).toBe(true);
    expect(scheduler.size).toBe(1);
  });

  it('unschedule() returns false for unknown name', () => {
    expect(scheduler.unschedule('nonexistent')).toBe(false);
  });

  it('getScheduled() lists all schedules', () => {
    scheduler.schedule('a', '0 * * * *', { label: 'a' });
    scheduler.schedule('b', '0 0 * * *', { label: 'b' });
    const list = scheduler.getScheduled();
    expect(list.map((s) => s.name)).toContain('a');
    expect(list.map((s) => s.name)).toContain('b');
  });

  it('getSchedule() returns a specific schedule', () => {
    scheduler.schedule('x', '* * * * *', { label: 'x' });
    const s = scheduler.getSchedule('x');
    expect(s).toBeDefined();
    expect(s!.name).toBe('x');
  });

  it('getSchedule() returns undefined for unknown', () => {
    expect(scheduler.getSchedule('z')).toBeUndefined();
  });

  it('throws for closed scheduler', async () => {
    await scheduler.close();
    expect(() => scheduler.schedule('x', '* * * * *', { label: 'x' })).toThrow();
  });
});

describe('Scheduler – immediate option', () => {
  it('fires immediately when immediate:true', async () => {
    const q = new Queue<{ v: number }>('immediate-queue');
    const s = new Scheduler(q, { tickInterval: 50 });

    s.schedule('now', '0 0 1 1 *', { v: 1 }, { immediate: true });
    await new Promise((r) => setTimeout(r, 100));

    expect(await q.count('waiting')).toBeGreaterThanOrEqual(1);
    await s.close();
    await q.close();
  });

  it('does not fire immediately without immediate:true', async () => {
    const q = new Queue<{ v: number }>('no-immediate-queue');
    const s = new Scheduler(q, { tickInterval: 50 });

    // Schedule for a far-future cron (Jan 1 at midnight - won't fire in test)
    s.schedule('future', '0 0 1 1 *', { v: 1 });
    await new Promise((r) => setTimeout(r, 100));

    expect(await q.count('waiting')).toBe(0);
    await s.close();
    await q.close();
  });
});

describe('Scheduler – pause/resume schedule', () => {
  it('pauseSchedule() stops a schedule from firing', async () => {
    const q = new Queue<{ v: number }>('pause-sched-queue');
    const s = new Scheduler(q, { tickInterval: 50 });

    s.schedule('paused-job', '* * * * * *', { v: 1 }); // every second (6-field)
    s.pauseSchedule('paused-job');
    s.start();

    await new Promise((r) => setTimeout(r, 200));
    // Should not have fired
    expect(await q.count('waiting')).toBe(0);

    await s.close();
    await q.close();
  });

  it('resumeSchedule() re-enables a paused schedule', async () => {
    const q = new Queue<{ v: number }>('resume-sched-queue');
    const s = new Scheduler(q, { tickInterval: 50 });

    s.schedule('resume-job', '* * * * * *', { v: 1 });
    s.pauseSchedule('resume-job');
    s.start();

    await new Promise((r) => setTimeout(r, 100));
    s.resumeSchedule('resume-job');
    await new Promise((r) => setTimeout(r, 200));

    // Should have fired at least once after resume
    expect(await q.count()).toBeGreaterThanOrEqual(1);
    await s.close();
    await q.close();
  });
});

describe('Scheduler – tick fires schedules', () => {
  it('enqueues a job when cron matches current second (6-field)', async () => {
    const q = new Queue<{ fired: boolean }>('tick-queue');
    const s = new Scheduler(q, { tickInterval: 50 });

    // every-second schedule
    s.schedule('every-sec', '* * * * * *', { fired: true });
    s.start();

    await new Promise((r) => setTimeout(r, 1200));

    const count = await q.count();
    expect(count).toBeGreaterThanOrEqual(1);
    await s.close();
    await q.close();
  });
});

describe('Scheduler – overlap prevention', () => {
  it('preventOverlap skips firing when previous job still running', async () => {
    const q = new Queue<{ v: number }>('overlap-queue');
    const s = new Scheduler(q, { tickInterval: 50 });

    s.schedule('overlap-job', '* * * * * *', { v: 1 }, { preventOverlap: true });
    s.start();

    // Simulate a running job for this schedule
    const runningSet: Set<string> = (s as unknown as { runningJobs: Set<string> })['runningJobs'];
    runningSet.add('overlap-job');

    await new Promise((r) => setTimeout(r, 200));
    runningSet.delete('overlap-job');

    // While running, nothing should have been enqueued
    expect(await q.count()).toBe(0);
    await s.close();
    await q.close();
  });
});

describe('Scheduler – start / stop', () => {
  it('start() is idempotent', () => {
    const q = new Queue<{ x: number }>('idempotent-start');
    const s = new Scheduler(q, { tickInterval: 500 });
    s.start();
    s.start(); // second call should be no-op
    s.stop();
    void q.close();
  });

  it('stop() halts the tick loop', async () => {
    const q = new Queue<{ v: number }>('stop-test');
    const s = new Scheduler(q, { tickInterval: 50 });
    s.schedule('every-sec', '* * * * * *', { v: 1 });
    s.start();
    await new Promise((r) => setTimeout(r, 120));
    s.stop();
    const countAtStop = await q.count();
    await new Promise((r) => setTimeout(r, 200));
    // No new jobs after stop
    expect(await q.count()).toBe(countAtStop);
    await q.close();
  });
});
