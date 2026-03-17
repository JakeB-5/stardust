/**
 * @stardust/metrics - Gauge Collector
 *
 * A metric that can go up and down. Suitable for values like
 * memory usage, active connections, queue depth, etc.
 */

import type {
  MetricCollector,
  MetricDescriptor,
  CollectedMetric,
  MetricLabel,
  GaugeOptions,
} from '../types.js';

export class Gauge implements MetricCollector {
  readonly descriptor: MetricDescriptor;
  private readonly values = new Map<string, number>();

  constructor(options: GaugeOptions) {
    this.descriptor = {
      name: options.name,
      help: options.help,
      type: 'gauge',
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

  /** Set gauge to an absolute value */
  set(labels: MetricLabel = {}, value: number): void {
    const key = this.labelKey(labels);
    this.values.set(key, value);
  }

  /** Increment gauge by amount (default 1) */
  inc(labels: MetricLabel = {}, amount = 1): void {
    const key = this.labelKey(labels);
    this.values.set(key, (this.values.get(key) ?? 0) + amount);
  }

  /** Decrement gauge by amount (default 1) */
  dec(labels: MetricLabel = {}, amount = 1): void {
    const key = this.labelKey(labels);
    this.values.set(key, (this.values.get(key) ?? 0) - amount);
  }

  /** Get current value for given labels */
  get(labels: MetricLabel = {}): number {
    const key = this.labelKey(labels);
    return this.values.get(key) ?? 0;
  }

  /**
   * Time a synchronous function and set the gauge to elapsed ms.
   */
  setToCurrentTime(labels: MetricLabel = {}): void {
    this.set(labels, Date.now() / 1000);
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
}
