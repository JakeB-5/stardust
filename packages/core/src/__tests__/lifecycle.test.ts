import { describe, it, expect, vi } from 'vitest';
import { LifecycleManager } from '../lifecycle.js';
import { LifecycleError } from '../errors.js';

// ---------------------------------------------------------------------------
// Helper builders
// ---------------------------------------------------------------------------
function makeSvc(overrides: Partial<{
  init: () => void | Promise<void>;
  start: () => void | Promise<void>;
  stop: () => void | Promise<void>;
  dispose: () => void | Promise<void>;
}> = {}) {
  return {
    init: vi.fn(overrides.init ?? (() => {})),
    start: vi.fn(overrides.start ?? (() => {})),
    stop: vi.fn(overrides.stop ?? (() => {})),
    dispose: vi.fn(overrides.dispose ?? (() => {})),
  };
}

// ---------------------------------------------------------------------------
// Basic phase execution
// ---------------------------------------------------------------------------
describe('LifecycleManager - basic phases', () => {
  it('calls init() on registered services', async () => {
    const lm = new LifecycleManager();
    const svc = makeSvc();
    lm.register(svc);
    await lm.init();
    expect(svc.init).toHaveBeenCalledTimes(1);
  });

  it('calls start() on registered services', async () => {
    const lm = new LifecycleManager();
    const svc = makeSvc();
    lm.register(svc);
    await lm.start();
    expect(svc.start).toHaveBeenCalledTimes(1);
  });

  it('calls stop() on registered services', async () => {
    const lm = new LifecycleManager();
    const svc = makeSvc();
    lm.register(svc);
    await lm.stop();
    expect(svc.stop).toHaveBeenCalledTimes(1);
  });

  it('calls dispose() on registered services', async () => {
    const lm = new LifecycleManager();
    const svc = makeSvc();
    lm.register(svc);
    await lm.dispose();
    expect(svc.dispose).toHaveBeenCalledTimes(1);
  });

  it('skips services that do not implement a phase method', async () => {
    const lm = new LifecycleManager();
    const svc = { start: vi.fn() }; // no init/stop/dispose
    lm.register(svc);
    // Should not throw
    await expect(lm.init()).resolves.toBeUndefined();
    await expect(lm.stop()).resolves.toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Priority ordering
// ---------------------------------------------------------------------------
describe('LifecycleManager - priority ordering', () => {
  it('runs lower priority first in init/start', async () => {
    const order: number[] = [];
    const lm = new LifecycleManager();
    lm.register({ start: () => { order.push(20); } }, { priority: 20 });
    lm.register({ start: () => { order.push(5); } }, { priority: 5 });
    lm.register({ start: () => { order.push(10); } }, { priority: 10 });
    await lm.start();
    expect(order).toEqual([5, 10, 20]);
  });

  it('runs higher priority first in stop (reverse order)', async () => {
    const order: number[] = [];
    const lm = new LifecycleManager();
    lm.register({ stop: () => { order.push(5); } }, { priority: 5 });
    lm.register({ stop: () => { order.push(20); } }, { priority: 20 });
    await lm.stop();
    expect(order).toEqual([20, 5]);
  });

  it('runs higher priority first in dispose (reverse order)', async () => {
    const order: number[] = [];
    const lm = new LifecycleManager();
    lm.register({ dispose: () => { order.push(1); } }, { priority: 1 });
    lm.register({ dispose: () => { order.push(3); } }, { priority: 3 });
    await lm.dispose();
    expect(order).toEqual([3, 1]);
  });
});

// ---------------------------------------------------------------------------
// Async services
// ---------------------------------------------------------------------------
describe('LifecycleManager - async services', () => {
  it('awaits async start()', async () => {
    const lm = new LifecycleManager();
    let started = false;
    const svc = {
      start: async () => {
        await new Promise<void>((r) => setTimeout(r, 10));
        started = true;
      },
    };
    lm.register(svc);
    await lm.start();
    expect(started).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Error handling (default: abort on first error)
// ---------------------------------------------------------------------------
describe('LifecycleManager - error handling (abort mode)', () => {
  it('throws LifecycleError when a service fails', async () => {
    const lm = new LifecycleManager();
    lm.register({ start: () => { throw new Error('boom'); } });
    await expect(lm.start()).rejects.toThrow(LifecycleError);
  });

  it('error message contains the service name', async () => {
    const lm = new LifecycleManager();
    lm.register({ start: () => { throw new Error('boom'); } }, { name: 'MySvc' });
    await expect(lm.start()).rejects.toThrow('MySvc');
  });

  it('subsequent services are not called after failure (abort mode)', async () => {
    const lm = new LifecycleManager();
    lm.register({ start: () => { throw new Error('fail'); } }, { priority: 1 });
    const second = vi.fn();
    lm.register({ start: second }, { priority: 2 });
    await lm.start().catch(() => {});
    expect(second).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Error handling (continueOnError mode)
// ---------------------------------------------------------------------------
describe('LifecycleManager - continueOnError mode', () => {
  it('collects errors from all services before rethrowing', async () => {
    const lm = new LifecycleManager({ continueOnError: true });
    const second = vi.fn();
    lm.register({ start: () => { throw new Error('fail1'); } }, { priority: 1 });
    lm.register({ start: second }, { priority: 2 });
    await expect(lm.start()).rejects.toThrow(LifecycleError);
    expect(second).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Phase hooks
// ---------------------------------------------------------------------------
describe('LifecycleManager - phase hooks', () => {
  it('calls hook before services in the phase', async () => {
    const order: string[] = [];
    const lm = new LifecycleManager();
    lm.addHook('start', () => { order.push('hook'); });
    lm.register({ start: () => { order.push('svc'); } });
    await lm.start();
    expect(order[0]).toBe('hook');
    expect(order[1]).toBe('svc');
  });

  it('supports async hooks', async () => {
    let hookRan = false;
    const lm = new LifecycleManager();
    lm.addHook('init', async () => {
      await new Promise<void>((r) => setTimeout(r, 10));
      hookRan = true;
    });
    lm.register(makeSvc());
    await lm.init();
    expect(hookRan).toBe(true);
  });

  it('removeHook stops the hook from firing', async () => {
    const hook = vi.fn();
    const lm = new LifecycleManager();
    lm.addHook('start', hook);
    lm.removeHook('start', hook);
    lm.register(makeSvc());
    await lm.start();
    expect(hook).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Event listeners
// ---------------------------------------------------------------------------
describe('LifecycleManager - event listeners', () => {
  it('emits phaseStart and phaseComplete events', async () => {
    const events: string[] = [];
    const lm = new LifecycleManager();
    lm.addEventListener((e) => events.push(e.type));
    lm.register(makeSvc());
    await lm.init();
    expect(events).toContain('phaseStart');
    expect(events).toContain('phaseComplete');
  });

  it('emits serviceError in continueOnError mode', async () => {
    const errorEvents: unknown[] = [];
    const lm = new LifecycleManager({ continueOnError: true });
    lm.addEventListener((e) => {
      if (e.type === 'serviceError') errorEvents.push(e.payload);
    });
    lm.register({ start: () => { throw new Error('oops'); } });
    await lm.start().catch(() => {});
    expect(errorEvents.length).toBe(1);
  });

  it('removeEventListener stops events', async () => {
    const listener = vi.fn();
    const lm = new LifecycleManager();
    lm.addEventListener(listener);
    lm.removeEventListener(listener);
    lm.register(makeSvc());
    await lm.init();
    expect(listener).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// shutdown()
// ---------------------------------------------------------------------------
describe('LifecycleManager - shutdown()', () => {
  it('calls stop then dispose', async () => {
    const order: string[] = [];
    const lm = new LifecycleManager();
    lm.register({
      stop: () => { order.push('stop'); },
      dispose: () => { order.push('dispose'); },
    });
    await lm.shutdown();
    expect(order).toEqual(['stop', 'dispose']);
  });
});

// ---------------------------------------------------------------------------
// unregister()
// ---------------------------------------------------------------------------
describe('LifecycleManager - unregister()', () => {
  it('returns true and removes the service', async () => {
    const lm = new LifecycleManager();
    const svc = makeSvc();
    lm.register(svc);
    expect(lm.unregister(svc)).toBe(true);
    await lm.start();
    expect(svc.start).not.toHaveBeenCalled();
  });

  it('returns false for unknown services', () => {
    const lm = new LifecycleManager();
    expect(lm.unregister({})).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// State inspection
// ---------------------------------------------------------------------------
describe('LifecycleManager - state', () => {
  it('completedPhases tracks executed phases', async () => {
    const lm = new LifecycleManager();
    lm.register(makeSvc());
    await lm.init();
    expect(lm.completedPhases.has('init')).toBe(true);
    expect(lm.completedPhases.has('start')).toBe(false);
  });

  it('size returns registered service count', () => {
    const lm = new LifecycleManager();
    lm.register(makeSvc());
    lm.register(makeSvc());
    expect(lm.size).toBe(2);
  });

  it('isFullyDisposed is true after all phases', async () => {
    const lm = new LifecycleManager();
    lm.register(makeSvc());
    await lm.init();
    await lm.start();
    await lm.stop();
    await lm.dispose();
    expect(lm.isFullyDisposed).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Timeout enforcement
// ---------------------------------------------------------------------------
describe('LifecycleManager - timeouts', () => {
  it('throws when a service exceeds its phase timeout', async () => {
    const lm = new LifecycleManager({ defaultTimeoutMs: 30 });
    lm.register({
      start: () => new Promise<void>((r) => setTimeout(r, 500)),
    });
    await expect(lm.start()).rejects.toThrow();
  });
});
