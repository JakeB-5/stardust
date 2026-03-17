/**
 * Channel tests — Go-inspired buffered channels
 */

import { describe, it, expect, vi } from 'vitest';
import { Channel, select, makeChannel, channelFrom, ChannelClosedError } from '../channel.js';

describe('Channel', () => {
  // ---------------------------------------------------------------------------
  // Basic send / receive
  // ---------------------------------------------------------------------------

  it('sends and receives a single value (buffered)', async () => {
    const ch = new Channel<number>(1);
    await ch.send(42);
    const val = await ch.receive();
    expect(val).toBe(42);
  });

  it('receives in FIFO order', async () => {
    const ch = new Channel<number>(3);
    await ch.send(1);
    await ch.send(2);
    await ch.send(3);
    expect(await ch.receive()).toBe(1);
    expect(await ch.receive()).toBe(2);
    expect(await ch.receive()).toBe(3);
  });

  it('receive on empty channel waits until a value is sent', async () => {
    const ch = new Channel<string>(1);
    let received = '';
    const p = ch.receive().then((v) => { received = v ?? ''; });
    expect(received).toBe('');
    await ch.send('hello');
    await p;
    expect(received).toBe('hello');
  });

  it('send on full channel waits until a receiver drains', async () => {
    const ch = new Channel<number>(1);
    await ch.send(1);

    let sent = false;
    const p = ch.send(2).then(() => { sent = true; });
    // Not yet sent because buffer is full
    expect(sent).toBe(false);
    await ch.receive(); // drain one slot
    await p;
    expect(sent).toBe(true);
  });

  // ---------------------------------------------------------------------------
  // close
  // ---------------------------------------------------------------------------

  it('receive on closed empty channel returns undefined', async () => {
    const ch = new Channel<number>(1);
    ch.close();
    const val = await ch.receive();
    expect(val).toBeUndefined();
  });

  it('receive drains buffered values before returning undefined', async () => {
    const ch = new Channel<number>(2);
    await ch.send(10);
    await ch.send(20);
    ch.close();
    expect(await ch.receive()).toBe(10);
    expect(await ch.receive()).toBe(20);
    expect(await ch.receive()).toBeUndefined();
  });

  it('send on closed channel throws ChannelClosedError', async () => {
    const ch = new Channel<number>(1);
    ch.close();
    await expect(ch.send(1)).rejects.toBeInstanceOf(ChannelClosedError);
  });

  it('close is idempotent', () => {
    const ch = new Channel<number>(1);
    expect(() => { ch.close(); ch.close(); }).not.toThrow();
  });

  it('closed property reflects state', () => {
    const ch = new Channel<number>(1);
    expect(ch.closed).toBe(false);
    ch.close();
    expect(ch.closed).toBe(true);
  });

  // ---------------------------------------------------------------------------
  // State properties
  // ---------------------------------------------------------------------------

  it('length returns number of buffered items', async () => {
    const ch = new Channel<number>(3);
    await ch.send(1);
    await ch.send(2);
    expect(ch.length).toBe(2);
  });

  it('isEmpty returns true on empty channel', () => {
    const ch = new Channel<number>(3);
    expect(ch.isEmpty).toBe(true);
  });

  it('isFull returns true when buffer is full', async () => {
    const ch = new Channel<number>(2);
    await ch.send(1);
    await ch.send(2);
    expect(ch.isFull).toBe(true);
  });

  it('trySend returns false on full buffer', async () => {
    const ch = new Channel<number>(1);
    await ch.send(1);
    expect(ch.trySend(2)).toBe(false);
  });

  it('trySend returns true when buffer has space', () => {
    const ch = new Channel<number>(2);
    expect(ch.trySend(1)).toBe(true);
    expect(ch.length).toBe(1);
  });

  // ---------------------------------------------------------------------------
  // Async iteration
  // ---------------------------------------------------------------------------

  it('for await...of iterates all values until channel is closed', async () => {
    const ch = new Channel<number>(5);
    await ch.send(1);
    await ch.send(2);
    await ch.send(3);
    ch.close();

    const values: number[] = [];
    for await (const v of ch) {
      values.push(v);
    }
    expect(values).toEqual([1, 2, 3]);
  });

  // ---------------------------------------------------------------------------
  // select
  // ---------------------------------------------------------------------------

  it('select returns from whichever channel resolves first', async () => {
    const ch1 = new Channel<string>(1);
    const ch2 = new Channel<string>(1);

    await ch2.send('from ch2');

    const result = await select([ch1, ch2]);
    expect(result.index).toBe(1);
    expect(result.value).toBe('from ch2');
  });

  it('select on all-closed channels returns done: true', async () => {
    const ch1 = new Channel<number>();
    const ch2 = new Channel<number>();
    ch1.close();
    ch2.close();

    const result = await select([ch1, ch2]);
    expect(result.done).toBe(true);
  });

  it('select with empty array returns index -1', async () => {
    const result = await select([]);
    expect(result.index).toBe(-1);
  });

  // ---------------------------------------------------------------------------
  // Utility constructors
  // ---------------------------------------------------------------------------

  it('makeChannel creates a channel with given capacity', () => {
    const ch = makeChannel<number>(5);
    expect(ch.capacity).toBe(5);
  });

  it('channelFrom pre-fills and closes the channel', async () => {
    const ch = await channelFrom([10, 20, 30]);
    expect(ch.closed).toBe(true);
    expect(ch.length).toBe(3);
    expect(await ch.receive()).toBe(10);
  });

  // ---------------------------------------------------------------------------
  // Unbuffered channel (capacity = 0)
  // ---------------------------------------------------------------------------

  it('unbuffered channel synchronizes sender and receiver', async () => {
    const ch = new Channel<number>(0);
    const received: number[] = [];

    // Start receiver first
    const receivePromise = ch.receive().then((v) => { if (v !== undefined) received.push(v); });
    await ch.send(99);
    await receivePromise;
    expect(received).toEqual([99]);
  });
});
