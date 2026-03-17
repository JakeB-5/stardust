/**
 * @stardust/metrics - Histogram Collector
 *
 * Samples observations and counts them in configurable buckets.
 * Suitable for measuring request durations, response sizes, etc.
 * Provides count, sum, and per-bucket counts for percentile estimation.
 */

import type {
  MetricCollector,
  MetricDescriptor,
  CollectedMetric,
  MetricLabel,
  HistogramOptions,
  HistogramSnapshot,
} from '../types.js';

// Default buckets in milliseconds (suitable for HTTP latencies)
export const DEFAULT_BUCKETS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];

interface BucketData {
  count: number;
  sum: number;
  buckets: Map<number, number>;
}

export class Histogram implements MetricCollector {
  readonly descriptor: MetricDescriptor;
  private readonly buckets: number[];
  private readonly data = new Map<string, BucketData>();

  constructor(options: HistogramOptions) {
    this.descriptor = {
      name: options.name,
      help: options.help,
      type: 'histogram',
      labels: options.labels ?? [],
    };
    this.buckets = [...(options.buckets ?? DEFAULT_BUCKETS)].sort((a, b) => a - b);
  }

  private labelKey(labels: MetricLabel): string {
    if (Object.keys(labels).length === 0) return '__default__';
    return Object.entries(labels)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}="${v}"`)
      .join(',');
  }

  private parseKey(key: string): MetricLabel {
    if (key === '__default__') return {};
    const labels: MetricLabel = {};
    const pairs = key.match(/(\w+)="([^"]*)"/g) ?? [];
    for (const pair of pairs) {
      const m = pair.match(/^(\w+)="([^"]*)"$/);
      if (m?.[1] && m[2] !== undefined) {
        labels[m[1]] = m[2];
      }
    }
    return labels;
  }

  private getOrCreate(key: string): BucketData {
    let data = this.data.get(key);
    if (!data) {
      const buckets = new Map<number, number>();
      for (const b of this.buckets) {
        buckets.set(b, 0);
      }
      data = { count: 0, sum: 0, buckets };
      this.data.set(key, data);
    }
    return data;
  }

  /** Record an observation */
  observe(labels: MetricLabel = {}, value: number): void {
    const key = this.labelKey(labels);
    const data = this.getOrCreate(key);

    data.count += 1;
    data.sum += value;

    for (const [bucket] of data.buckets) {
      if (value <= bucket) {
        data.buckets.set(bucket, (data.buckets.get(bucket) ?? 0) + 1);
      }
    }
  }

  /** Get snapshot for given labels */
  snapshot(labels: MetricLabel = {}): HistogramSnapshot {
    const key = this.labelKey(labels);
    const data = this.data.get(key);
    if (!data) {
      return {
        count: 0,
        sum: 0,
        buckets: new Map(this.buckets.map((b) => [b, 0])),
        labels,
      };
    }
    return {
      count: data.count,
      sum: data.sum,
      buckets: new Map(data.buckets),
      labels,
    };
  }

  /**
   * Time a synchronous operation and record it.
   */
  time<T>(labels: MetricLabel, fn: () => T): T {
    const start = performance.now();
    try {
      return fn();
    } finally {
      this.observe(labels, performance.now() - start);
    }
  }

  /**
   * Time an async operation and record it.
   */
  async timeAsync<T>(labels: MetricLabel, fn: () => Promise<T>): Promise<T> {
    const start = performance.now();
    try {
      return await fn();
    } finally {
      this.observe(labels, performance.now() - start);
    }
  }

  collect(): CollectedMetric {
    const samples: import('../types.js').MetricSample[] = [];

    if (this.data.size === 0) {
      // Emit zero samples for all buckets
      for (const b of this.buckets) {
        samples.push({
          name: `${this.descriptor.name}_bucket`,
          labels: { le: String(b) },
          value: 0,
        });
      }
      samples.push({ name: `${this.descriptor.name}_bucket`, labels: { le: '+Inf' }, value: 0 });
      samples.push({ name: `${this.descriptor.name}_count`, labels: {}, value: 0 });
      samples.push({ name: `${this.descriptor.name}_sum`, labels: {}, value: 0 });
      return { descriptor: this.descriptor, samples };
    }

    for (const [key, data] of this.data) {
      const baseLabels = this.parseKey(key);

      // Cumulative bucket counts
      let cumulative = 0;
      for (const b of this.buckets) {
        cumulative += data.buckets.get(b) ?? 0;
        samples.push({
          name: `${this.descriptor.name}_bucket`,
          labels: { ...baseLabels, le: String(b) },
          value: cumulative,
        });
      }
      // +Inf bucket = total count
      samples.push({
        name: `${this.descriptor.name}_bucket`,
        labels: { ...baseLabels, le: '+Inf' },
        value: data.count,
      });

      samples.push({
        name: `${this.descriptor.name}_count`,
        labels: baseLabels,
        value: data.count,
      });
      samples.push({
        name: `${this.descriptor.name}_sum`,
        labels: baseLabels,
        value: data.sum,
      });
    }

    return { descriptor: this.descriptor, samples };
  }

  reset(): void {
    this.data.clear();
  }
}
