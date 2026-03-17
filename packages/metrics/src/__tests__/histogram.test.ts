/**
 * @stardust/metrics - histogram.test.ts
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { Histogram, DEFAULT_BUCKETS } from '../collectors/histogram.js';

describe('Histogram', () => {
  let histogram: Histogram;

  beforeEach(() => {
    histogram = new Histogram({
      name: 'request_duration',
      help: 'HTTP request duration in ms',
      buckets: [10, 50, 100, 500, 1000],
    });
  });

  describe('constructor', () => {
    it('creates histogram with correct descriptor', () => {
      expect(histogram.descriptor.name).toBe('request_duration');
      expect(histogram.descriptor.type).toBe('histogram');
    });

    it('uses DEFAULT_BUCKETS when none provided', () => {
      const h = new Histogram({ name: 'h', help: 'h' });
      expect(h).toBeDefined();
    });

    it('sorts buckets in ascending order', () => {
      const h = new Histogram({
        name: 'h',
        help: 'h',
        buckets: [500, 10, 100],
      });
      const snap = h.snapshot();
      const bucketKeys = Array.from(snap.buckets.keys());
      expect(bucketKeys).toEqual([10, 100, 500]);
    });
  });

  describe('observe', () => {
    it('records an observation', () => {
      histogram.observe({}, 42);
      const snap = histogram.snapshot();
      expect(snap.count).toBe(1);
      expect(snap.sum).toBe(42);
    });

    it('records multiple observations', () => {
      histogram.observe({}, 10);
      histogram.observe({}, 20);
      histogram.observe({}, 30);
      const snap = histogram.snapshot();
      expect(snap.count).toBe(3);
      expect(snap.sum).toBe(60);
    });

    it('counts observations in correct buckets', () => {
      histogram.observe({}, 5);   // <= 10
      histogram.observe({}, 25);  // <= 50
      histogram.observe({}, 75);  // <= 100
      const snap = histogram.snapshot();
      // Bucket 10: count of values <= 10 = 1
      expect(snap.buckets.get(10)).toBe(1);
      // Bucket 50: count of values <= 50 = 2
      expect(snap.buckets.get(50)).toBe(2);
      // Bucket 100: count of values <= 100 = 3
      expect(snap.buckets.get(100)).toBe(3);
    });

    it('tracks different label combinations independently', () => {
      histogram.observe({ route: '/a' }, 100);
      histogram.observe({ route: '/b' }, 200);
      const snapA = histogram.snapshot({ route: '/a' });
      const snapB = histogram.snapshot({ route: '/b' });
      expect(snapA.count).toBe(1);
      expect(snapB.count).toBe(1);
      expect(snapA.sum).toBe(100);
      expect(snapB.sum).toBe(200);
    });
  });

  describe('snapshot', () => {
    it('returns zero snapshot for unseen labels', () => {
      const snap = histogram.snapshot({ route: '/missing' });
      expect(snap.count).toBe(0);
      expect(snap.sum).toBe(0);
    });

    it('returns snapshot with correct labels', () => {
      histogram.observe({ method: 'GET' }, 50);
      const snap = histogram.snapshot({ method: 'GET' });
      expect(snap.labels).toEqual({ method: 'GET' });
    });
  });

  describe('time', () => {
    it('records synchronous function duration', () => {
      histogram.time({}, () => {
        // Simulated work
        let x = 0;
        for (let i = 0; i < 1000; i++) x += i;
        return x;
      });
      const snap = histogram.snapshot();
      expect(snap.count).toBe(1);
      expect(snap.sum).toBeGreaterThanOrEqual(0);
    });

    it('returns the result of the function', () => {
      const result = histogram.time({}, () => 42);
      expect(result).toBe(42);
    });
  });

  describe('timeAsync', () => {
    it('records async function duration', async () => {
      await histogram.timeAsync({}, async () => {
        await new Promise((r) => setTimeout(r, 1));
      });
      const snap = histogram.snapshot();
      expect(snap.count).toBe(1);
      expect(snap.sum).toBeGreaterThan(0);
    });

    it('returns resolved value from async function', async () => {
      const result = await histogram.timeAsync({}, async () => 'done');
      expect(result).toBe('done');
    });
  });

  describe('collect', () => {
    it('emits bucket, count, and sum samples', () => {
      histogram.observe({}, 25);
      const result = histogram.collect();
      const sampleNames = result.samples.map((s) => s.name);
      expect(sampleNames.some((n) => n.endsWith('_bucket'))).toBe(true);
      expect(sampleNames.some((n) => n.endsWith('_count'))).toBe(true);
      expect(sampleNames.some((n) => n.endsWith('_sum'))).toBe(true);
    });

    it('includes +Inf bucket', () => {
      histogram.observe({}, 999999);
      const result = histogram.collect();
      const infBucket = result.samples.find((s) => s.labels['le'] === '+Inf');
      expect(infBucket).toBeDefined();
      expect(infBucket!.value).toBe(1);
    });

    it('bucket counts are cumulative', () => {
      histogram.observe({}, 5);   // fits in bucket 10
      histogram.observe({}, 25);  // fits in bucket 50
      const result = histogram.collect();
      const bucket10 = result.samples.find((s) => s.labels['le'] === '10');
      const bucket50 = result.samples.find((s) => s.labels['le'] === '50');
      expect(bucket10!.value).toBe(1);
      expect(bucket50!.value).toBe(2);
    });

    it('emits zero samples when no observations', () => {
      const result = histogram.collect();
      const countSample = result.samples.find((s) => s.name.endsWith('_count'));
      expect(countSample!.value).toBe(0);
    });
  });

  describe('reset', () => {
    it('clears all observations', () => {
      histogram.observe({}, 50);
      histogram.observe({ m: 'GET' }, 100);
      histogram.reset();
      expect(histogram.snapshot().count).toBe(0);
    });
  });

  describe('DEFAULT_BUCKETS', () => {
    it('exports the default bucket array', () => {
      expect(Array.isArray(DEFAULT_BUCKETS)).toBe(true);
      expect(DEFAULT_BUCKETS.length).toBeGreaterThan(0);
      // Should be sorted
      for (let i = 1; i < DEFAULT_BUCKETS.length; i++) {
        expect(DEFAULT_BUCKETS[i]!).toBeGreaterThan(DEFAULT_BUCKETS[i - 1]!);
      }
    });
  });
});
