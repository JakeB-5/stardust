/**
 * EventStore tests (event sourcing)
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { EventStore } from '../event-store.js';
import { createDomainEvent } from '../event.js';
import { OptimisticConcurrencyError, StreamNotFoundError } from '../types.js';

describe('EventStore', () => {
  let store: EventStore;

  beforeEach(() => {
    store = new EventStore();
  });

  // ---------------------------------------------------------------------------
  // append
  // ---------------------------------------------------------------------------

  it('appends events and returns envelopes', async () => {
    const events = [
      createDomainEvent('UserCreated', { id: '1', name: 'Alice' }),
      createDomainEvent('UserVerified', { id: '1' }),
    ];

    const envelopes = await store.append('user-1', events);

    expect(envelopes).toHaveLength(2);
    expect(envelopes[0].streamId).toBe('user-1');
    expect(envelopes[0].streamVersion).toBe(0);
    expect(envelopes[1].streamVersion).toBe(1);
    expect(envelopes[0].event.type).toBe('UserCreated');
  });

  it('assigns sequential global positions across streams', async () => {
    const [e1] = await store.append('stream-a', [createDomainEvent('A', {})]);
    const [e2] = await store.append('stream-b', [createDomainEvent('B', {})]);
    expect(e2.globalPosition).toBeGreaterThan(e1.globalPosition);
  });

  it('returns empty array when appending zero events', async () => {
    const result = await store.append('stream-x', []);
    expect(result).toEqual([]);
  });

  it('throws on empty streamId', async () => {
    await expect(
      store.append('', [createDomainEvent('X', {})])
    ).rejects.toThrow();
  });

  // ---------------------------------------------------------------------------
  // read
  // ---------------------------------------------------------------------------

  it('reads all events from a stream', async () => {
    await store.append('user-1', [
      createDomainEvent('A', { n: 1 }),
      createDomainEvent('B', { n: 2 }),
    ]);

    const result = await store.read('user-1');
    expect(result.events).toHaveLength(2);
    expect(result.lastVersion).toBe(1);
  });

  it('reads events from a specific version', async () => {
    await store.append('user-1', [
      createDomainEvent('A', {}),
      createDomainEvent('B', {}),
      createDomainEvent('C', {}),
    ]);

    const result = await store.read('user-1', 1);
    expect(result.events).toHaveLength(2);
    expect(result.events[0].event.type).toBe('B');
  });

  it('returns empty result for non-existent stream', async () => {
    const result = await store.read('no-such-stream');
    expect(result.events).toHaveLength(0);
    expect(result.lastVersion).toBe(-1);
  });

  // ---------------------------------------------------------------------------
  // readRequired
  // ---------------------------------------------------------------------------

  it('readRequired throws StreamNotFoundError for missing stream', async () => {
    await expect(store.readRequired('ghost-stream')).rejects.toBeInstanceOf(StreamNotFoundError);
  });

  it('readRequired returns events for an existing stream', async () => {
    await store.append('s', [createDomainEvent('X', {})]);
    const result = await store.readRequired('s');
    expect(result.events).toHaveLength(1);
  });

  // ---------------------------------------------------------------------------
  // readAll
  // ---------------------------------------------------------------------------

  it('readAll returns events from all streams in global order', async () => {
    await store.append('s1', [createDomainEvent('E1', {})]);
    await store.append('s2', [createDomainEvent('E2', {})]);
    await store.append('s1', [createDomainEvent('E3', {})]);

    const all = await store.readAll();
    expect(all).toHaveLength(3);
    expect(all[0].event.type).toBe('E1');
    expect(all[1].event.type).toBe('E2');
    expect(all[2].event.type).toBe('E3');
  });

  it('readAll with fromPosition skips earlier events', async () => {
    await store.append('s', [
      createDomainEvent('A', {}),
      createDomainEvent('B', {}),
      createDomainEvent('C', {}),
    ]);

    const all = await store.readAll({ fromPosition: 1 });
    expect(all).toHaveLength(2);
    expect(all[0].event.type).toBe('B');
  });

  // ---------------------------------------------------------------------------
  // Optimistic concurrency
  // ---------------------------------------------------------------------------

  it('appends successfully with correct expectedVersion', async () => {
    await store.append('s', [createDomainEvent('A', {})]);
    await expect(
      store.append('s', [createDomainEvent('B', {})], { expectedVersion: 0 })
    ).resolves.toHaveLength(1);
  });

  it('throws OptimisticConcurrencyError on version mismatch', async () => {
    await store.append('s', [createDomainEvent('A', {})]);
    await expect(
      store.append('s', [createDomainEvent('B', {})], { expectedVersion: 5 })
    ).rejects.toBeInstanceOf(OptimisticConcurrencyError);
  });

  it('appends with expectedVersion -1 on a new stream', async () => {
    await expect(
      store.append('new-stream', [createDomainEvent('A', {})], { expectedVersion: -1 })
    ).resolves.toHaveLength(1);
  });

  // ---------------------------------------------------------------------------
  // subscribe
  // ---------------------------------------------------------------------------

  it('subscribe receives new events appended after subscription', async () => {
    const received: string[] = [];
    store.subscribe('stream-sub', (env) => {
      received.push(env.event.type);
    });

    await store.append('stream-sub', [
      createDomainEvent('X', {}),
      createDomainEvent('Y', {}),
    ]);

    await new Promise((r) => setTimeout(r, 20));
    expect(received).toContain('X');
    expect(received).toContain('Y');
  });

  it('unsubscribe stops receiving events', async () => {
    const received: string[] = [];
    const unsub = store.subscribe('stream-u', (env) => {
      received.push(env.event.type);
    });

    unsub();
    await store.append('stream-u', [createDomainEvent('Z', {})]);
    await new Promise((r) => setTimeout(r, 20));
    expect(received).toHaveLength(0);
  });

  // ---------------------------------------------------------------------------
  // Snapshots
  // ---------------------------------------------------------------------------

  it('saves and loads a snapshot', async () => {
    const snapshot = {
      streamId: 'agg-1',
      version: 10,
      state: { count: 10 },
      takenAt: new Date().toISOString(),
    };

    await store.saveSnapshot(snapshot);
    const loaded = await store.loadSnapshot<{ count: number }>('agg-1');
    expect(loaded).toBeDefined();
    expect(loaded!.version).toBe(10);
    expect(loaded!.state.count).toBe(10);
  });

  it('loadSnapshot returns undefined if no snapshot exists', async () => {
    const snap = await store.loadSnapshot('no-snap');
    expect(snap).toBeUndefined();
  });

  // ---------------------------------------------------------------------------
  // streamExists / getStreamVersion
  // ---------------------------------------------------------------------------

  it('streamExists returns false for unknown stream', async () => {
    expect(await store.streamExists('unknown')).toBe(false);
  });

  it('streamExists returns true after append', async () => {
    await store.append('exists-stream', [createDomainEvent('E', {})]);
    expect(await store.streamExists('exists-stream')).toBe(true);
  });

  it('getStreamVersion returns -1 for unknown stream', async () => {
    expect(await store.getStreamVersion('nope')).toBe(-1);
  });

  it('getStreamVersion returns last streamVersion after appends', async () => {
    await store.append('v-stream', [
      createDomainEvent('A', {}),
      createDomainEvent('B', {}),
    ]);
    expect(await store.getStreamVersion('v-stream')).toBe(1);
  });

  // ---------------------------------------------------------------------------
  // clear
  // ---------------------------------------------------------------------------

  it('clear removes all events', async () => {
    await store.append('s', [createDomainEvent('X', {})]);
    await store.clear();
    const result = await store.readAll();
    expect(result).toHaveLength(0);
  });
});
