/**
 * @stardust/metrics - counter.test.ts
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { Counter } from '../collectors/counter.js';

describe('Counter', () => {
  let counter: Counter;

  beforeEach(() => {
    counter = new Counter({ name: 'test_counter', help: 'A test counter' });
  });

  describe('constructor', () => {
    it('creates a counter with correct descriptor', () => {
      expect(counter.descriptor.name).toBe('test_counter');
      expect(counter.descriptor.help).toBe('A test counter');
      expect(counter.descriptor.type).toBe('counter');
    });

    it('accepts label names', () => {
      const c = new Counter({ name: 'c', help: 'h', labels: ['method', 'status'] });
      expect(c.descriptor.labels).toEqual(['method', 'status']);
    });
  });

  describe('inc', () => {
    it('increments by 1 by default', () => {
      counter.inc();
      expect(counter.get()).toBe(1);
    });

    it('increments by a custom amount', () => {
      counter.inc({}, 5);
      expect(counter.get()).toBe(5);
    });

    it('accumulates multiple increments', () => {
      counter.inc({}, 3);
      counter.inc({}, 7);
      expect(counter.get()).toBe(10);
    });

    it('throws when incrementing by negative amount', () => {
      expect(() => counter.inc({}, -1)).toThrow(RangeError);
    });

    it('allows incrementing by 0', () => {
      counter.inc({}, 0);
      expect(counter.get()).toBe(0);
    });

    it('increments with labels', () => {
      counter.inc({ method: 'GET', status: '200' }, 1);
      counter.inc({ method: 'GET', status: '200' }, 2);
      expect(counter.get({ method: 'GET', status: '200' })).toBe(3);
    });

    it('tracks different label combinations separately', () => {
      counter.inc({ status: '200' }, 5);
      counter.inc({ status: '404' }, 2);
      expect(counter.get({ status: '200' })).toBe(5);
      expect(counter.get({ status: '404' })).toBe(2);
    });
  });

  describe('get', () => {
    it('returns 0 for unset label combination', () => {
      expect(counter.get({ status: '500' })).toBe(0);
    });

    it('returns 0 for default (no labels) when not set', () => {
      expect(counter.get()).toBe(0);
    });
  });

  describe('collect', () => {
    it('returns empty sample with 0 when not incremented', () => {
      const result = counter.collect();
      expect(result.descriptor).toBe(counter.descriptor);
      expect(result.samples).toHaveLength(1);
      expect(result.samples[0]!.value).toBe(0);
    });

    it('returns all label combinations as samples', () => {
      counter.inc({ method: 'GET' }, 3);
      counter.inc({ method: 'POST' }, 7);
      const result = counter.collect();
      expect(result.samples).toHaveLength(2);
      const values = result.samples.map((s) => s.value).sort((a, b) => a - b);
      expect(values).toEqual([3, 7]);
    });

    it('includes labels in samples', () => {
      counter.inc({ method: 'GET' }, 1);
      const result = counter.collect();
      const sample = result.samples.find((s) => s.labels['method'] === 'GET');
      expect(sample).toBeDefined();
    });
  });

  describe('reset', () => {
    it('resets all values to 0', () => {
      counter.inc({}, 5);
      counter.inc({ status: '200' }, 3);
      counter.reset();
      expect(counter.get()).toBe(0);
      expect(counter.get({ status: '200' })).toBe(0);
    });
  });
});
