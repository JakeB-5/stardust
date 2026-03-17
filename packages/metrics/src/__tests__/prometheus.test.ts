/**
 * @stardust/metrics - prometheus.test.ts
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { PrometheusExporter } from '../exporters/prometheus.js';
import { Counter } from '../collectors/counter.js';
import { Gauge } from '../collectors/gauge.js';
import { Histogram } from '../collectors/histogram.js';
import type { CollectedMetric } from '../types.js';

describe('PrometheusExporter', () => {
  let exporter: PrometheusExporter;

  beforeEach(() => {
    exporter = new PrometheusExporter();
  });

  describe('contentType', () => {
    it('has correct content type header', () => {
      expect(exporter.contentType).toBe('text/plain; version=0.0.4; charset=utf-8');
    });
  });

  describe('export', () => {
    it('returns empty string with trailing newline for no metrics', () => {
      const result = exporter.export([]);
      expect(result).toBe('\n');
    });

    it('formats HELP and TYPE lines for a counter', () => {
      const counter = new Counter({ name: 'http_requests_total', help: 'Total HTTP requests' });
      counter.inc({}, 5);
      const result = exporter.export([counter.collect()]);
      expect(result).toContain('# HELP http_requests_total Total HTTP requests');
      expect(result).toContain('# TYPE http_requests_total counter');
    });

    it('formats sample line without labels', () => {
      const counter = new Counter({ name: 'my_counter', help: 'help' });
      counter.inc({}, 42);
      const result = exporter.export([counter.collect()]);
      expect(result).toContain('my_counter 42');
    });

    it('formats sample line with labels', () => {
      const counter = new Counter({ name: 'req', help: 'h', labels: ['method', 'status'] });
      counter.inc({ method: 'GET', status: '200' }, 10);
      const result = exporter.export([counter.collect()]);
      expect(result).toContain('method="GET"');
      expect(result).toContain('status="200"');
      expect(result).toContain(' 10');
    });

    it('formats gauge type correctly', () => {
      const gauge = new Gauge({ name: 'memory_bytes', help: 'Memory usage' });
      gauge.set({}, 1024);
      const result = exporter.export([gauge.collect()]);
      expect(result).toContain('# TYPE memory_bytes gauge');
      expect(result).toContain('memory_bytes 1024');
    });

    it('formats histogram with bucket, count, sum', () => {
      const h = new Histogram({
        name: 'request_duration_ms',
        help: 'Duration',
        buckets: [10, 100, 1000],
      });
      h.observe({}, 50);
      const result = exporter.export([h.collect()]);
      expect(result).toContain('# TYPE request_duration_ms histogram');
      expect(result).toContain('_bucket{le="10"}');
      expect(result).toContain('_bucket{le="100"}');
      expect(result).toContain('_bucket{le="+Inf"}');
      expect(result).toContain('_count');
      expect(result).toContain('_sum');
    });

    it('handles NaN values', () => {
      const metric: CollectedMetric = {
        descriptor: { name: 'nan_metric', help: 'h', type: 'gauge', labels: [] },
        samples: [{ name: 'nan_metric', labels: {}, value: NaN }],
      };
      const result = exporter.export([metric]);
      expect(result).toContain('NaN');
    });

    it('handles Infinity values', () => {
      const metric: CollectedMetric = {
        descriptor: { name: 'inf_metric', help: 'h', type: 'gauge', labels: [] },
        samples: [{ name: 'inf_metric', labels: {}, value: Infinity }],
      };
      const result = exporter.export([metric]);
      expect(result).toContain('+Inf');
    });

    it('escapes backslashes in label values', () => {
      const metric: CollectedMetric = {
        descriptor: { name: 'm', help: 'h', type: 'counter', labels: [] },
        samples: [{ name: 'm', labels: { path: 'a\\b' }, value: 1 }],
      };
      const result = exporter.export([metric]);
      expect(result).toContain('a\\\\b');
    });

    it('escapes newlines in help text', () => {
      const metric: CollectedMetric = {
        descriptor: { name: 'm', help: 'line1\nline2', type: 'counter', labels: [] },
        samples: [{ name: 'm', labels: {}, value: 1 }],
      };
      const result = exporter.export([metric]);
      expect(result).toContain('line1\\nline2');
    });

    it('ends output with trailing newline', () => {
      const counter = new Counter({ name: 'c', help: 'h' });
      const result = exporter.export([counter.collect()]);
      expect(result.endsWith('\n')).toBe(true);
    });

    it('exports multiple metrics', () => {
      const c = new Counter({ name: 'c', help: 'c help' });
      const g = new Gauge({ name: 'g', help: 'g help' });
      c.inc({}, 1);
      g.set({}, 2);
      const result = exporter.export([c.collect(), g.collect()]);
      expect(result).toContain('# HELP c');
      expect(result).toContain('# HELP g');
    });
  });
});

