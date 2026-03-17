/**
 * @stardust/events - Go-inspired Channels
 *
 * Buffered and unbuffered channels for structured async communication.
 * Supports send, receive, close, select, and async iteration.
 */

import { ChannelClosedError } from './types.js';
export { ChannelClosedError };

// ---------------------------------------------------------------------------
// Pending receiver record
// ---------------------------------------------------------------------------

interface PendingReceive<T> {
  resolve: (value: IteratorResult<T>) => void;
  reject: (err: Error) => void;
}

// ---------------------------------------------------------------------------
// Channel
// ---------------------------------------------------------------------------

/**
 * A buffered async channel inspired by Go's channel primitive.
 *
 * - Sends block (return a promise) when the buffer is full.
 * - Receives block (return a promise) when the buffer is empty.
 * - Closing a channel causes all pending and future receives to see `done: true`.
 *
 * @example
 * ```ts
 * const ch = new Channel<number>(4);
 * await ch.send(1);
 * await ch.send(2);
 * console.log(await ch.receive()); // 1
 *
 * // Async iteration
 * for await (const value of ch) {
 *   console.log(value);
 * }
 * ```
 */
export class Channel<T> {
  private readonly buffer: T[] = [];
  private _closed = false;

  /** Receivers waiting for a value. */
  private readonly pendingReceivers: PendingReceive<T>[] = [];

  /** Senders blocked because the buffer is full. */
  private readonly pendingSenders: Array<{
    value: T;
    resolve: () => void;
    reject: (err: Error) => void;
  }> = [];

  /**
   * @param capacity - Buffer capacity. 0 = unbuffered (synchronizes sender & receiver).
   */
  constructor(public readonly capacity = 0) {}

  // ---------------------------------------------------------------------------
  // Send
  // ---------------------------------------------------------------------------

  /**
   * Send a value into the channel.
   *
   * - If a receiver is waiting, it is resolved immediately.
   * - If the buffer has space, the value is buffered.
   * - Otherwise, the send blocks until space is available.
   *
   * @throws ChannelClosedError if the channel is closed.
   */
  send(value: T): Promise<void> {
    if (this._closed) {
      return Promise.reject(new ChannelClosedError());
    }

    // If there's a pending receiver, hand the value directly
    if (this.pendingReceivers.length > 0) {
      const receiver = this.pendingReceivers.shift()!;
      receiver.resolve({ value, done: false });
      return Promise.resolve();
    }

    // If there is buffer space, queue the value
    if (this.buffer.length < this.capacity) {
      this.buffer.push(value);
      return Promise.resolve();
    }

    // Unbuffered or full buffer: block until a receiver is ready
    return new Promise<void>((resolve, reject) => {
      this.pendingSenders.push({ value, resolve, reject });
    });
  }

  /**
   * Try to send a value without blocking.
   *
   * @returns true if the value was sent, false if the buffer is full or closed.
   */
  trySend(value: T): boolean {
    if (this._closed) return false;

    if (this.pendingReceivers.length > 0) {
      const receiver = this.pendingReceivers.shift()!;
      receiver.resolve({ value, done: false });
      return true;
    }

    if (this.buffer.length < this.capacity) {
      this.buffer.push(value);
      return true;
    }

    return false;
  }

  // ---------------------------------------------------------------------------
  // Receive
  // ---------------------------------------------------------------------------

  /**
   * Receive a value from the channel.
   *
   * - If the buffer has values, returns immediately.
   * - If the channel is closed and empty, returns `undefined`.
   * - Otherwise, blocks until a value is sent.
   */
  receive(): Promise<T | undefined> {
    return this._receiveIterator().then((result) =>
      result.done ? undefined : result.value,
    );
  }

  /**
   * Receive a value, returning an IteratorResult (used internally for async iteration).
   */
  private _receiveIterator(): Promise<IteratorResult<T>> {
    // Buffered value available
    if (this.buffer.length > 0) {
      const value = this.buffer.shift()!;

      // Unblock a pending sender into the now-freed buffer slot
      if (this.pendingSenders.length > 0) {
        const sender = this.pendingSenders.shift()!;
        this.buffer.push(sender.value);
        sender.resolve();
      }

      return Promise.resolve({ value, done: false });
    }

    // Channel is closed and empty
    if (this._closed) {
      return Promise.resolve({ value: undefined as unknown as T, done: true });
    }

    // Check for a blocked sender (unbuffered case)
    if (this.pendingSenders.length > 0) {
      const sender = this.pendingSenders.shift()!;
      sender.resolve();
      return Promise.resolve({ value: sender.value, done: false });
    }

    // Block until a value arrives or the channel closes
    return new Promise<IteratorResult<T>>((resolve, reject) => {
      this.pendingReceivers.push({ resolve, reject });
    });
  }

  // ---------------------------------------------------------------------------
  // Close
  // ---------------------------------------------------------------------------

  /**
   * Close the channel.
   *
   * - All pending receivers are resolved with `done: true`.
   * - All pending senders are rejected with ChannelClosedError.
   * - Subsequent sends will throw ChannelClosedError.
   */
  close(): void {
    if (this._closed) return;
    this._closed = true;

    // Drain pending receivers
    for (const receiver of this.pendingReceivers) {
      receiver.resolve({ value: undefined as unknown as T, done: true });
    }
    this.pendingReceivers.length = 0;

    // Reject pending senders
    const err = new ChannelClosedError();
    for (const sender of this.pendingSenders) {
      sender.reject(err);
    }
    this.pendingSenders.length = 0;
  }

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------

  /** Whether the channel has been closed. */
  get closed(): boolean {
    return this._closed;
  }

  /** Number of values currently buffered. */
  get length(): number {
    return this.buffer.length;
  }

  /** Whether the buffer is empty. */
  get isEmpty(): boolean {
    return this.buffer.length === 0;
  }

  /** Whether the buffer is full (always false for unbuffered when capacity=0). */
  get isFull(): boolean {
    return this.capacity > 0 && this.buffer.length >= this.capacity;
  }

  // ---------------------------------------------------------------------------
  // Async iteration
  // ---------------------------------------------------------------------------

  /**
   * Support `for await...of` iteration.
   * Yields values until the channel is closed.
   */
  [Symbol.asyncIterator](): AsyncIterator<T> {
    return {
      next: () => this._receiveIterator(),
    };
  }
}

// ---------------------------------------------------------------------------
// select — wait on multiple channels simultaneously
// ---------------------------------------------------------------------------

/**
 * Wait on multiple channels and return the value from whichever resolves first.
 *
 * Inspired by Go's `select` statement.
 *
 * @example
 * ```ts
 * const result = await select([ch1, ch2]);
 * console.log(result.index, result.value);
 * ```
 *
 * @returns Object with the `index` of the winning channel and its `value`.
 *          If all channels are closed, returns `{ index: -1, value: undefined }`.
 */
export async function select<T>(
  channels: ReadonlyArray<Channel<T>>,
): Promise<{ index: number; value: T | undefined; done: boolean }> {
  if (channels.length === 0) {
    return { index: -1, value: undefined, done: true };
  }

  return new Promise((resolve) => {
    let resolved = false;

    const settle = (index: number, value: T | undefined, done: boolean) => {
      if (resolved) return;
      resolved = true;
      resolve({ index, value, done });
    };

    for (let i = 0; i < channels.length; i++) {
      const idx = i;
      const ch = channels[i];

      ch.receive().then((value) => {
        settle(idx, value, value === undefined && ch.closed);
      });
    }
  });
}

// ---------------------------------------------------------------------------
// Convenience constructors
// ---------------------------------------------------------------------------

/**
 * Create a buffered channel with the given capacity.
 */
export function makeChannel<T>(capacity = 0): Channel<T> {
  return new Channel<T>(capacity);
}

/**
 * Create a channel that yields values from an array (useful for testing).
 */
export async function channelFrom<T>(
  values: T[],
  capacity?: number,
): Promise<Channel<T>> {
  const ch = new Channel<T>(capacity ?? values.length);
  for (const v of values) {
    await ch.send(v);
  }
  ch.close();
  return ch;
}
