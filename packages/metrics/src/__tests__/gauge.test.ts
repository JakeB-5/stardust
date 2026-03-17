/**
 * @stardust/metrics - gauge.test.ts
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Gauge } from '../collectors/gauge.js';

describe('Gauge', () => {
  let gauge: Gauge;

  beforeEach(() => {
    gauge = new Gauge({ name: 'test_gauge', help: 'A test gauge' });
  });

  describe('constructor', () => {
    it('creates a gauge with correct descriptor', () => {
      expect(gauge.descriptor.name).toBe('test_gauge');
      expect(gauge.descriptor.help).toBe('A test gauge');
      expect(gauge.descriptor.type).toBe('gauge');
    });

    it('accepts label names', () => {
      const g = new Gauge({ name: 'g', help: 'h', labels: ['instance'] });
      expect(g.descriptor.labels).toEqual(['instance']);
    });
  });

  describe('set', () => {
    it('sets an absolute value', () => {
      gauge.set({}, 42);
      expect(gauge.get()).toBe(42);
    });

    it('overwrites previous value', () => {
      gauge.set({}, 10);
      gauge.set({}, 20);
      expect(gauge.get()).toBe(20);
    });

    it('sets value with labels', () => {
      gauge.set({ instance: 'web-1' }, 100);
      expect(gauge.get({ instance: 'web-1' })).toBe(100);
    });

    it('sets negative values', () => {
      gauge.set({}, -5);
      expect(gauge.get()).toBe(-5);
    });
  });

  describe('inc', () => {
    it('increments by 1 by default', () => {
      gauge.inc();
      expect(gauge.get()).toBe(1);
    });

    it('increments by custom amount', () => {
      gauge.set({}, 10);
      gauge.inc({}, 5);
      expect(gauge.get()).toBe(15);
    });

    it('increments from zero when not yet set', () => {
      gauge.inc({}, 3);
      expect(gauge.get()).toBe(3);
    });
  });

  describe('dec', () => {
    it('decrements by 1 by default', () => {
      gauge.set({}, 10);
      gauge.dec();
      expect(gauge.get()).toBe(9);
    });

    it('decrements by custom amount', () => {
      gauge.set({}, 20);
      gauge.dec({}, 7);
      expect(gauge.get()).toBe(13);
    });

    it('can go negative', () => {
      gauge.dec({}, 5);
      expect(gauge.get()).toBe(-5);
    });
  });

  describe('get', () => {
    it('returns 0 for unset key', () => {
      expect(gauge.get()).toBe(0);
    });

    it('tracks different label combinations separately', () => {
      gauge.set({ instance: 'a' }, 10);
      gauge.set({ instance: 'b' }, 20);
      expect(gauge.get({ instance: 'a' })).toBe(10);
      expect(gauge.get({ instance: 'b' })).toBe(20);
    });
  });

  describe('setToCurrentTime', () => {
    it('sets value to current Unix time in seconds', () => {
      const now = Date.now() / 1000;
      gauge.setToCurrentTime();
      const value = gauge.get();
      expect(value).toBeGreaterThanOrEqual(now - 1);
      expect(value).toBeLessThanOrEqual(now + 1);
    });
  });

  describe('collect', () => {
    it('returns empty sample with 0 when not set', () => {
      const result = gauge.collect();
      expect(result.samples).toHaveLength(1);
      expect(result.samples[0]!.value).toBe(0);
    });

    it('returns all label combinations', () => {
      gauge.set({ host: 'h1' }, 10);
      gauge.set({ host: 'h2' }, 20);
      const result = gauge.collect();
      expect(result.samples).toHaveLength(2);
    });

    it('includes correct labels in each sample', () => {
      gauge.set({ host: 'h1' }, 10);
      const result = gauge.collect();
      expect(result.samples[0]!.labels['host']).toBe('h1');
      expect(result.samples[0]!.value).toBe(10);
    });

    it('descriptor matches the gauge descriptor', () => {
      const result = gauge.collect();
      expect(result.descriptor).toBe(gauge.descriptor);
    });
  });

  describe('reset', () => {
    it('clears all values', () => {
      gauge.set({}, 100);
      gauge.set({ x: '1' }, 200);
      gauge.reset();
      expect(gauge.get()).toBe(0);
      expect(gauge.get({ x: '1' })).toBe(0);
    });
  });
});
