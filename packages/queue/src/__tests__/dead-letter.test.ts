/**
 * Tests for DeadLetterQueue
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { DeadLetterQueue } from '../dead-letter.js';
import type { DeadLetterItem } from '../types.js';

function makeItem(id: string, minsAgo = 0): DeadLetterItem<{ v: number }> {
  return {
    jobId: id,
    name: 'test-job',
    data: { v: parseInt(id) },
    error: 'Something failed',
    attempts: 3,
    failedAt: new Date(Date.now() - minsAgo * 60_000),
    originalQueuedAt: new Date(Date.now() - (minsAgo + 5) * 60_000),
  };
}

describe('DeadLetterQueue', () => {
  let dlq: DeadLetterQueue<{ v: number }>;

  beforeEach(() => {
    dlq = new DeadLetterQueue();
  });

  // -------------------------------------------------------------------------
  // add / count
  // -------------------------------------------------------------------------

  it('starts empty', () => {
    expect(dlq.count()).toBe(0);
  });

  it('add() stores items and count() returns correct number', () => {
    dlq.add(makeItem('1'));
    dlq.add(makeItem('2'));
    dlq.add(makeItem('3'));
    expect(dlq.count()).toBe(3);
  });

  it('add() overwrites existing item with same jobId', () => {
    dlq.add(makeItem('1'));
    dlq.add({ ...makeItem('1'), error: 'new error' });
    expect(dlq.count()).toBe(1);
    expect(dlq.get('1')!.error).toBe('new error');
  });

  // -------------------------------------------------------------------------
  // peek
  // -------------------------------------------------------------------------

  it('peek() returns all items sorted newest-first', () => {
    dlq.add(makeItem('1', 10)); // 10 mins ago
    dlq.add(makeItem('2', 5));  // 5 mins ago
    dlq.add(makeItem('3', 1));  // 1 min ago
    const items = dlq.peek();
    expect(items[0].jobId).toBe('3');
    expect(items[1].jobId).toBe('2');
    expect(items[2].jobId).toBe('1');
  });

  it('peek() with limit returns at most N items', () => {
    for (let i = 0; i < 5; i++) dlq.add(makeItem(String(i)));
    expect(dlq.peek(2)).toHaveLength(2);
  });

  it('peek() does not remove items', () => {
    dlq.add(makeItem('1'));
    dlq.peek();
    expect(dlq.count()).toBe(1);
  });

  // -------------------------------------------------------------------------
  // get / has
  // -------------------------------------------------------------------------

  it('get() retrieves a specific item', () => {
    dlq.add(makeItem('42'));
    const item = dlq.get('42');
    expect(item).toBeDefined();
    expect(item!.jobId).toBe('42');
  });

  it('get() returns undefined for missing id', () => {
    expect(dlq.get('nonexistent')).toBeUndefined();
  });

  it('has() returns true for existing items', () => {
    dlq.add(makeItem('x'));
    expect(dlq.has('x')).toBe(true);
    expect(dlq.has('y')).toBe(false);
  });

  // -------------------------------------------------------------------------
  // retry
  // -------------------------------------------------------------------------

  it('retry() removes and returns the item', () => {
    dlq.add(makeItem('1'));
    const item = dlq.retry('1');
    expect(item).toBeDefined();
    expect(item!.jobId).toBe('1');
    expect(dlq.count()).toBe(0);
  });

  it('retry() returns undefined for missing id', () => {
    expect(dlq.retry('nonexistent')).toBeUndefined();
  });

  // -------------------------------------------------------------------------
  // retryAll
  // -------------------------------------------------------------------------

  it('retryAll() removes all items and returns them', () => {
    dlq.add(makeItem('1'));
    dlq.add(makeItem('2'));
    const items = dlq.retryAll();
    expect(items).toHaveLength(2);
    expect(dlq.count()).toBe(0);
  });

  it('retryAll() returns empty array when queue is empty', () => {
    expect(dlq.retryAll()).toHaveLength(0);
  });

  // -------------------------------------------------------------------------
  // purge
  // -------------------------------------------------------------------------

  it('purge() removes all items and returns count', () => {
    dlq.add(makeItem('1'));
    dlq.add(makeItem('2'));
    const n = dlq.purge();
    expect(n).toBe(2);
    expect(dlq.count()).toBe(0);
  });

  it('purgeOlderThan() removes only old items', () => {
    dlq.add(makeItem('old', 120));  // 2 hours ago
    dlq.add(makeItem('new', 1));    // 1 min ago
    const removed = dlq.purgeOlderThan(60 * 60_000); // 1 hour threshold
    expect(removed).toBe(1);
    expect(dlq.count()).toBe(1);
    expect(dlq.has('new')).toBe(true);
  });

  // -------------------------------------------------------------------------
  // iterator
  // -------------------------------------------------------------------------

  it('is iterable', () => {
    dlq.add(makeItem('1'));
    dlq.add(makeItem('2'));
    const ids: string[] = [];
    for (const item of dlq) {
      ids.push(item.jobId);
    }
    expect(ids).toHaveLength(2);
  });
});
