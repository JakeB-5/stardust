/**
 * @stardust/metrics - Counter Collector
 *
 * A monotonically increasing counter. Values can only be incremented,
 * never decremented or reset to a lower value.
 */

import type {
  MetricCollector,
  MetricDescriptor,
  CollectedMetric,
  MetricLabel,
  CounterOptions,
} from '../types.js';

export class Counter implements MetricCollector {
  readonly descriptor: MetricDescriptor;
  private readonly values = new Map<string, number>();

  constructor(options: CounterOptions) {
    this.descriptor = {
      name: options.name,
      help: options.help,
      type: 'counter',
      labels: options.labels ?? [],
    };
  }

  private labelKey(labels: MetricLabel): string {
    if (Object.keys(labels).length === 0) return '__default__';
    return Object.entries(labels)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}="${v}"`)
      .join(',');
  }

  /** Increment counter by amount (default 1) */
  inc(labels: MetricLabel = {}, amount = 1): void {
    if (amount < 0) {
      throw new RangeError('Counter can only be incremented by non-negative values');
    }
    const key = this.labelKey(labels);
    this.values.set(key, (this.values.get(key) ?? 0) + amount);
  }

  /** Get current value for given labels */
  get(labels: MetricLabel = {}): number {
    const key = this.labelKey(labels);
    return this.values.get(key) ?? 0;
  }

  collect(): CollectedMetric {
    const samples = Array.from(this.values.entries()).map(([key, value]) => ({
      name: this.descriptor.name,
      labels: this.parseKey(key),
      value,
    }));

    if (samples.length === 0) {
      samples.push({ name: this.descriptor.name, labels: {}, value: 0 });
    }

    return { descriptor: this.descriptor, samples };
  }

  reset(): void {
    this.values.clear();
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
}
