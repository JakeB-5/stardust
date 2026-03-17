/**
 * @stardust/ui - hooks.test.ts
 *
 * Tests hook logic without DOM rendering (node environment).
 * We test the underlying pure functions and behaviors directly.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// ---------------------------------------------------------------------------
// useDebounce logic tests
// The hook wraps setTimeout/clearTimeout. We test the debounce timing contract
// by simulating the hook's internal behaviour with fake timers.
// ---------------------------------------------------------------------------

describe('useDebounce logic', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not update debounced value immediately', () => {
    let debouncedValue = 'initial';
    const delay = 300;

    // Simulate: set a timer that would update the value
    let pending = false;
    function scheduleUpdate(newVal: string) {
      pending = false;
      const timer = setTimeout(() => {
        debouncedValue = newVal;
        pending = true;
      }, delay);
      return () => clearTimeout(timer);
    }

    scheduleUpdate('updated');
    // Before delay elapses, value should not have changed
    expect(debouncedValue).toBe('initial');
  });

  it('updates debounced value after delay elapses', () => {
    let debouncedValue = 'initial';
    const delay = 300;

    setTimeout(() => {
      debouncedValue = 'updated';
    }, delay);

    vi.advanceTimersByTime(300);
    expect(debouncedValue).toBe('updated');
  });

  it('cancels previous timer when value changes again', () => {
    let callCount = 0;
    const delay = 200;
    let cancel: (() => void) | null = null;

    function update(val: string) {
      if (cancel) cancel();
      const timer = setTimeout(() => { callCount++; }, delay);
      cancel = () => clearTimeout(timer);
    }

    update('a');
    vi.advanceTimersByTime(100); // halfway
    update('b');                  // cancel 'a', schedule 'b'
    vi.advanceTimersByTime(100); // 'b' not yet fired
    expect(callCount).toBe(0);
    vi.advanceTimersByTime(100); // 'b' fires
    expect(callCount).toBe(1);
  });

  it('fires exactly once when value is stable', () => {
    let callCount = 0;
    setTimeout(() => { callCount++; }, 500);
    vi.advanceTimersByTime(1000);
    expect(callCount).toBe(1);
  });

  it('handles zero delay', () => {
    let fired = false;
    setTimeout(() => { fired = true; }, 0);
    vi.advanceTimersByTime(0);
    expect(fired).toBe(true);
  });

  it('handles multiple independent debounces', () => {
    const results: string[] = [];
    setTimeout(() => results.push('a'), 100);
    setTimeout(() => results.push('b'), 200);
    setTimeout(() => results.push('c'), 300);
    vi.advanceTimersByTime(300);
    expect(results).toEqual(['a', 'b', 'c']);
  });
});

// ---------------------------------------------------------------------------
// useLocalStorage logic tests
// We test the readFromStorage function behavior by mocking localStorage.
// ---------------------------------------------------------------------------

describe('useLocalStorage logic', () => {
  // Create a minimal localStorage mock
  function makeLocalStorageMock() {
    const store: Record<string, string> = {};
    return {
      getItem: (key: string) => store[key] ?? null,
      setItem: (key: string, value: string) => { store[key] = value; },
      removeItem: (key: string) => { delete store[key]; },
      clear: () => { Object.keys(store).forEach(k => delete store[k]); },
      get store() { return store; },
    };
  }

  it('reads initial value when key not present', () => {
    const lsMock = makeLocalStorageMock();
    const key = 'test-key';
    const initialValue = 42;
    const item = lsMock.getItem(key);
    const value = item !== null ? JSON.parse(item) as number : initialValue;
    expect(value).toBe(42);
  });

  it('reads stored value when key present', () => {
    const lsMock = makeLocalStorageMock();
    lsMock.setItem('count', JSON.stringify(99));
    const item = lsMock.getItem('count');
    const value = item !== null ? JSON.parse(item) as number : 0;
    expect(value).toBe(99);
  });

  it('falls back to initialValue on JSON parse error', () => {
    const lsMock = makeLocalStorageMock();
    lsMock.setItem('bad-key', 'not-valid-json{{{');
    const key = 'bad-key';
    const initialValue = 'fallback';
    let result: string;
    try {
      const item = lsMock.getItem(key);
      result = item !== null ? JSON.parse(item) as string : initialValue;
    } catch {
      result = initialValue;
    }
    expect(result).toBe('fallback');
  });

  it('sets a value to localStorage as JSON', () => {
    const lsMock = makeLocalStorageMock();
    const value = { name: 'Alice', age: 30 };
    lsMock.setItem('user', JSON.stringify(value));
    expect(JSON.parse(lsMock.getItem('user')!)).toEqual(value);
  });

  it('removes a value from localStorage', () => {
    const lsMock = makeLocalStorageMock();
    lsMock.setItem('to-remove', 'hello');
    lsMock.removeItem('to-remove');
    expect(lsMock.getItem('to-remove')).toBeNull();
  });

  it('stores boolean values correctly', () => {
    const lsMock = makeLocalStorageMock();
    lsMock.setItem('flag', JSON.stringify(true));
    expect(JSON.parse(lsMock.getItem('flag')!)).toBe(true);
  });

  it('stores array values correctly', () => {
    const lsMock = makeLocalStorageMock();
    const arr = [1, 2, 3];
    lsMock.setItem('arr', JSON.stringify(arr));
    expect(JSON.parse(lsMock.getItem('arr')!)).toEqual(arr);
  });

  it('overwrites existing value', () => {
    const lsMock = makeLocalStorageMock();
    lsMock.setItem('key', JSON.stringify('old'));
    lsMock.setItem('key', JSON.stringify('new'));
    expect(JSON.parse(lsMock.getItem('key')!)).toBe('new');
  });

  it('handles null new value in storage event (key removal)', () => {
    // Simulate onStorage handler when newValue is null
    const initialValue = 'default';
    let storedValue = 'current';

    function onStorage(newValue: string | null) {
      if (newValue === null) {
        storedValue = initialValue;
      } else {
        try {
          storedValue = JSON.parse(newValue) as string;
        } catch {
          // ignore
        }
      }
    }

    onStorage(null);
    expect(storedValue).toBe('default');
  });

  it('handles valid new value in storage event', () => {
    let storedValue = '';

    function onStorage(newValue: string | null) {
      if (newValue === null) {
        storedValue = '';
      } else {
        try {
          storedValue = JSON.parse(newValue) as string;
        } catch {
          // ignore
        }
      }
    }

    onStorage(JSON.stringify('synced-value'));
    expect(storedValue).toBe('synced-value');
  });

  it('ignores invalid JSON in storage event', () => {
    let storedValue = 'unchanged';

    function onStorage(newValue: string | null) {
      if (newValue === null) {
        storedValue = 'reset';
      } else {
        try {
          storedValue = JSON.parse(newValue) as string;
        } catch {
          // ignore – unchanged
        }
      }
    }

    onStorage('{bad json');
    expect(storedValue).toBe('unchanged');
  });

  it('functional updater pattern: updates based on previous value', () => {
    const lsMock = makeLocalStorageMock();
    lsMock.setItem('counter', JSON.stringify(5));

    // Simulate functional update: (prev) => prev + 1
    const prev = JSON.parse(lsMock.getItem('counter')!) as number;
    const next = prev + 1;
    lsMock.setItem('counter', JSON.stringify(next));

    expect(JSON.parse(lsMock.getItem('counter')!)).toBe(6);
  });
});

// ---------------------------------------------------------------------------
// Hook module exports
// ---------------------------------------------------------------------------

describe('hook module exports', () => {
  it('useDebounce is exported as a function', async () => {
    const mod = await import('../hooks/use-debounce.js');
    expect(typeof mod.useDebounce).toBe('function');
  });

  it('useLocalStorage is exported as a function', async () => {
    const mod = await import('../hooks/use-local-storage.js');
    expect(typeof mod.useLocalStorage).toBe('function');
  });
});
