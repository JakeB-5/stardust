/**
 * Aggregate tests — event-sourced aggregate base class
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Aggregate } from '../aggregate.js';
import { EventStore } from '../event-store.js';
import { createDomainEvent } from '../event.js';
import type { DomainEvent } from '../types.js';

// ---------------------------------------------------------------------------
// Concrete test aggregate
// ---------------------------------------------------------------------------

interface UserState {
  name: string;
  email: string;
  active: boolean;
  updatedAt?: string;
}

class UserAggregate extends Aggregate<UserState> {
  constructor(id: string) {
    super(id);
    this.state = { name: '', email: '', active: false };
  }

  // Command methods
  create(name: string, email: string): this {
    return this.apply(this.createEvent('UserCreated', { name, email }));
  }

  updateEmail(email: string): this {
    return this.apply(this.createEvent('UserEmailUpdated', { email }));
  }

  deactivate(): this {
    return this.apply(this.createEvent('UserDeactivated', {}));
  }

  // State accessor
  get name(): string { return this.state.name; }
  get email(): string { return this.state.email; }
  get active(): boolean { return this.state.active; }

  protected when(event: DomainEvent): void {
    switch (event.type) {
      case 'UserCreated': {
        const d = event.data as { name: string; email: string };
        this.state = { name: d.name, email: d.email, active: true };
        break;
      }
      case 'UserEmailUpdated': {
        const d = event.data as { email: string };
        this.state = { ...this.state, email: d.email };
        break;
      }
      case 'UserDeactivated': {
        this.state = { ...this.state, active: false };
        break;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Aggregate', () => {
  let store: EventStore;

  beforeEach(() => {
    store = new EventStore();
  });

  // ---------------------------------------------------------------------------
  // Construction
  // ---------------------------------------------------------------------------

  it('creates an aggregate with the given id', () => {
    const user = new UserAggregate('user-1');
    expect(user.id).toBe('user-1');
  });

  it('throws on empty aggregate id', () => {
    expect(() => new UserAggregate('')).toThrow();
  });

  it('starts at version -1 (new aggregate)', () => {
    const user = new UserAggregate('user-1');
    expect(user.version).toBe(-1);
  });

  // ---------------------------------------------------------------------------
  // apply
  // ---------------------------------------------------------------------------

  it('apply mutates state via when()', () => {
    const user = new UserAggregate('user-1');
    user.create('Alice', 'alice@example.com');
    expect(user.name).toBe('Alice');
    expect(user.email).toBe('alice@example.com');
    expect(user.active).toBe(true);
  });

  it('apply records uncommitted events', () => {
    const user = new UserAggregate('user-1');
    user.create('Alice', 'alice@example.com');
    user.updateEmail('alice2@example.com');
    expect(user.getUncommittedEvents()).toHaveLength(2);
  });

  it('uncommitted events have correct aggregateVersion', () => {
    const user = new UserAggregate('user-1');
    user.create('Alice', 'alice@example.com');
    user.updateEmail('new@example.com');
    const events = user.getUncommittedEvents();
    expect(events[0].aggregateVersion).toBe(0);
    expect(events[1].aggregateVersion).toBe(1);
  });

  it('uncommitted events have correct aggregateId', () => {
    const user = new UserAggregate('user-1');
    user.create('Alice', 'alice@example.com');
    expect(user.getUncommittedEvents()[0].aggregateId).toBe('user-1');
  });

  // ---------------------------------------------------------------------------
  // commit
  // ---------------------------------------------------------------------------

  it('commit persists events and clears uncommitted list', async () => {
    const user = new UserAggregate('user-1');
    user.create('Alice', 'alice@example.com');
    await user.commit(store);

    expect(user.getUncommittedEvents()).toHaveLength(0);
    const { events } = await store.read('user-1');
    expect(events).toHaveLength(1);
    expect(events[0].event.type).toBe('UserCreated');
  });

  it('commit advances version to last committed event', async () => {
    const user = new UserAggregate('user-1');
    user.create('Alice', 'alice@example.com');
    user.updateEmail('new@example.com');
    await user.commit(store);
    expect(user.version).toBe(1);
  });

  it('commit is a no-op when there are no uncommitted events', async () => {
    const user = new UserAggregate('user-1');
    await expect(user.commit(store)).resolves.toBe(user);
  });

  // ---------------------------------------------------------------------------
  // loadFromHistory
  // ---------------------------------------------------------------------------

  it('loadFromHistory reconstructs state from persisted events', async () => {
    // Write events to store
    const original = new UserAggregate('user-2');
    original.create('Bob', 'bob@example.com');
    original.updateEmail('bob2@example.com');
    original.deactivate();
    await original.commit(store);

    // Reconstruct
    const { events } = await store.read('user-2');
    const reconstructed = new UserAggregate('user-2');
    reconstructed.loadFromHistory(events);

    expect(reconstructed.name).toBe('Bob');
    expect(reconstructed.email).toBe('bob2@example.com');
    expect(reconstructed.active).toBe(false);
    expect(reconstructed.version).toBe(2);
    expect(reconstructed.getUncommittedEvents()).toHaveLength(0);
  });

  it('loadFromHistory accepts raw DomainEvents', () => {
    const events = [
      createDomainEvent('UserCreated', { name: 'Carol', email: 'c@example.com' }),
    ];
    const user = new UserAggregate('user-3');
    user.loadFromHistory(events);
    expect(user.name).toBe('Carol');
  });

  // ---------------------------------------------------------------------------
  // Snapshot
  // ---------------------------------------------------------------------------

  it('takeSnapshot captures current state and version', async () => {
    const user = new UserAggregate('user-snap');
    user.create('Dave', 'd@example.com');
    await user.commit(store);

    const snap = user.takeSnapshot();
    expect(snap.streamId).toBe('user-snap');
    expect(snap.version).toBe(0);
    expect(snap.state.name).toBe('Dave');
  });

  it('restoreFromSnapshot loads state and version', () => {
    const user = new UserAggregate('user-snap');
    const snap = {
      streamId: 'user-snap',
      version: 5,
      state: { name: 'Eve', email: 'eve@example.com', active: true },
      takenAt: new Date().toISOString(),
    };
    user.restoreFromSnapshot(snap);
    expect(user.version).toBe(5);
    expect(user.name).toBe('Eve');
    expect(user.getUncommittedEvents()).toHaveLength(0);
  });

  it('can load events after snapshot to fully reconstruct', async () => {
    // Create aggregate and persist two events
    const original = new UserAggregate('snap-full');
    original.create('Fred', 'fred@example.com');
    await original.commit(store);

    // Snapshot at version 0
    const snap = original.takeSnapshot();
    await store.saveSnapshot(snap);

    // Apply one more event
    original.updateEmail('fred2@example.com');
    await original.commit(store);

    // Reconstruct from snapshot + remaining events
    const snap2 = await store.loadSnapshot<UserState>('snap-full');
    const reconstructed = new UserAggregate('snap-full');
    reconstructed.restoreFromSnapshot(snap2!);
    const { events } = await store.read('snap-full', snap2!.version + 1);
    reconstructed.loadFromHistory(events);

    expect(reconstructed.email).toBe('fred2@example.com');
    expect(reconstructed.version).toBe(1);
  });
});
