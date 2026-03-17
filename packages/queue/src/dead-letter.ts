/**
 * @stardust/queue - Dead Letter Queue
 *
 * Stores jobs that have exhausted all retry attempts.
 * Supports inspection, selective retry, and purging.
 */

import type { DeadLetterItem } from './types.js';

// ---------------------------------------------------------------------------
// DeadLetterQueue
// ---------------------------------------------------------------------------

export class DeadLetterQueue<T = unknown> {
  private readonly items: Map<string, DeadLetterItem<T>> = new Map();

  // -------------------------------------------------------------------------
  // Write operations
  // -------------------------------------------------------------------------

  /**
   * Move a failed job into the dead-letter queue.
   */
  add(item: DeadLetterItem<T>): void {
    this.items.set(item.jobId, item);
  }

  // -------------------------------------------------------------------------
  // Read operations
  // -------------------------------------------------------------------------

  /**
   * View all dead-lettered jobs without removing them.
   */
  peek(limit?: number): DeadLetterItem<T>[] {
    const all = [...this.items.values()].sort(
      (a, b) => b.failedAt.getTime() - a.failedAt.getTime(),
    );
    return limit !== undefined ? all.slice(0, limit) : all;
  }

  /**
   * Look up a specific dead-lettered job by id.
   */
  get(jobId: string): DeadLetterItem<T> | undefined {
    return this.items.get(jobId);
  }

  /**
   * Number of jobs currently in the dead-letter queue.
   */
  count(): number {
    return this.items.size;
  }

  /**
   * Check whether a job is in the dead-letter queue.
   */
  has(jobId: string): boolean {
    return this.items.has(jobId);
  }

  // -------------------------------------------------------------------------
  // Retry operations
  // -------------------------------------------------------------------------

  /**
   * Remove a specific job from the dead-letter queue and return its data
   * so the caller can re-enqueue it.
   * Returns undefined if the job is not found.
   */
  retry(jobId: string): DeadLetterItem<T> | undefined {
    const item = this.items.get(jobId);
    if (!item) return undefined;
    this.items.delete(jobId);
    return item;
  }

  /**
   * Remove ALL jobs from the dead-letter queue and return their data
   * so the caller can re-enqueue them.
   */
  retryAll(): DeadLetterItem<T>[] {
    const all = this.peek();
    this.items.clear();
    return all;
  }

  // -------------------------------------------------------------------------
  // Maintenance
  // -------------------------------------------------------------------------

  /**
   * Remove all dead-lettered jobs.
   */
  purge(): number {
    const size = this.items.size;
    this.items.clear();
    return size;
  }

  /**
   * Remove dead-lettered jobs older than `age` milliseconds.
   */
  purgeOlderThan(age: number): number {
    const cutoff = Date.now() - age;
    let removed = 0;
    for (const [id, item] of this.items) {
      if (item.failedAt.getTime() < cutoff) {
        this.items.delete(id);
        removed++;
      }
    }
    return removed;
  }

  /**
   * Iterate over all dead-letter items.
   */
  [Symbol.iterator](): IterableIterator<DeadLetterItem<T>> {
    return this.items.values();
  }
}
