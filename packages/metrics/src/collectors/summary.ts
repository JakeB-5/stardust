/**
 * @stardust/metrics - Summary Collector
 *
 * Calculates streaming percentiles over a sliding time window.
 * Uses a ring-buffer of age buckets for efficient memory usage.
 */

import type {
  MetricCollector,
  MetricDescriptor,
  CollectedMetric,
  MetricLabel,
  SummaryOptions,
  SummarySnapshot,
} from '../types.js';

// Default percentiles
const DEFAULT_PERCENTILES = [0.5, 0.9, 0.95, 0.99];
const DEFAULT_MAX_AGE = 600_000; // 10 minutes
const DEFAULT_AGE_BUCKETS = 5;

interface TimestampedValue {
  value: number;
  timestamp: number;
}

interface SummaryData {
  values: TimestampedValue[];
  count: number;
  sum: number;
}

export class Summary implements MetricCollector {
  readonly descriptor: MetricDescriptor;
  private readonly percentiles: number[];
  private readonly maxAge: number;
  private readonly data = new Map<string, SummaryData>();

  constructor(options: SummaryOptions) {
    this.descriptor = {
      name: options.name,
      help: options.help,
      type: 'summary',
      labels: options.labels ?? [],
    };
    this.percentiles = options.percentiles ?? DEFAULT_PERCENTILES;
    this.maxAge = options.maxAge ?? DEFAULT_MAX_AGE;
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

  private getOrCreate(key: string): SummaryData {
    let data = this.data.get(key);
    if (!data) {
      data = { values: [], count: 0, sum: 0 };
      this.data.set(key, data);
    }
    return data;
  }

  private evict(data: SummaryData): void {
    const cutoff = Date.now() - this.maxAge;
    data.values = data.values.filter((v) => v.timestamp >= cutoff);
  }

  /** Record an observation */
  observe(labels: MetricLabel = {}, value: number): void {
    const key = this.labelKey(labels);
    const data = this.getOrCreate(key);

    this.evict(data);
    data.values.push({ value, timestamp: Date.now() });
    data.count += 1;
    data.sum += value;
  }

  /** Compute percentile from sorted array */
  private quantile(sorted: number[], p: number): number {
    if (sorted.length === 0) return 0;
    if (p <= 0) return sorted[0] ?? 0;
    if (p >= 1) return sorted[sorted.length - 1] ?? 0;

    const index = p * (sorted.length - 1);
    const lower = Math.floor(index);
    const upper = Math.ceil(index);
    const weight = index - lower;

    const lv = sorted[lower] ?? 0;
    const uv = sorted[upper] ?? 0;
    return lv + weight * (uv - lv);
  }

  /** Get snapshot for given labels */
  snapshot(labels: MetricLabel = {}): SummarySnapshot {
    const key = this.labelKey(labels);
    const data = this.data.get(key);

    if (!data) {
      return {
        count: 0,
        sum: 0,
        percentiles: new Map(this.percentiles.map((p) => [p, 0])),
        labels,
      };
    }

    this.evict(data);
    const sorted = [...data.values.map((v) => v.value)].sort((a, b) => a - b);
    const pMap = new Map<number, number>();
    for (const p of this.percentiles) {
      pMap.set(p, this.quantile(sorted, p));
    }

    return {
      count: data.count,
      sum: data.sum,
      percentiles: pMap,
      labels,
    };
  }

  collect(): CollectedMetric {
    const samples: import('../types.js').MetricSample[] = [];

    if (this.data.size === 0) {
      for (const p of this.percentiles) {
        samples.push({
          name: this.descriptor.name,
          labels: { quantile: String(p) },
          value: 0,
        });
      }
      samples.push({ name: `${this.descriptor.name}_count`, labels: {}, value: 0 });
      samples.push({ name: `${this.descriptor.name}_sum`, labels: {}, value: 0 });
      return { descriptor: this.descriptor, samples };
    }

    for (const [key, data] of this.data) {
      const baseLabels = this.parseKey(key);
      this.evict(data);
      const sorted = [...data.values.map((v) => v.value)].sort((a, b) => a - b);

      for (const p of this.percentiles) {
        samples.push({
          name: this.descriptor.name,
          labels: { ...baseLabels, quantile: String(p) },
          value: this.quantile(sorted, p),
        });
      }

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
