/**
 * @stardust/metrics - MetricsRegistry
 *
 * Central registry for all metrics collectors. Provides registration,
 * collection, and serialization of metrics.
 */

import type {
  MetricCollector,
  CollectedMetric,
  MetricLabel,
  RegistryOptions,
} from './types.js';
import { Counter } from './collectors/counter.js';
import { Gauge } from './collectors/gauge.js';
import { Histogram } from './collectors/histogram.js';
import { Summary } from './collectors/summary.js';
import type { CounterOptions, GaugeOptions, HistogramOptions, SummaryOptions } from './types.js';

export class MetricsRegistry {
  private readonly collectors = new Map<string, MetricCollector>();
  private readonly prefix: string;
  private readonly defaultLabels: MetricLabel;

  constructor(options: RegistryOptions = {}) {
    this.prefix = options.prefix ?? '';
    this.defaultLabels = options.defaultLabels ?? {};
  }

  private prefixedName(name: string): string {
    return this.prefix ? `${this.prefix}_${name}` : name;
  }

  /**
   * Register a metric collector.
   * Throws if a metric with the same name is already registered.
   */
  register(collector: MetricCollector): void {
    const name = collector.descriptor.name;
    if (this.collectors.has(name)) {
      throw new Error(`Metric '${name}' is already registered`);
    }
    this.collectors.set(name, collector);
  }

  /**
   * Unregister a metric by name.
   */
  unregister(name: string): boolean {
    return this.collectors.delete(name);
  }

  /**
   * Get a registered metric by name.
   */
  get(name: string): MetricCollector | undefined {
    return this.collectors.get(name);
  }

  /**
   * Check if a metric is registered.
   */
  has(name: string): boolean {
    return this.collectors.has(name);
  }

  /**
   * Create and register a Counter.
   */
  counter(options: CounterOptions): Counter {
    const c = new Counter({ ...options, name: this.prefixedName(options.name) });
    this.register(c);
    return c;
  }

  /**
   * Create and register a Gauge.
   */
  gauge(options: GaugeOptions): Gauge {
    const g = new Gauge({ ...options, name: this.prefixedName(options.name) });
    this.register(g);
    return g;
  }

  /**
   * Create and register a Histogram.
   */
  histogram(options: HistogramOptions): Histogram {
    const h = new Histogram({ ...options, name: this.prefixedName(options.name) });
    this.register(h);
    return h;
  }

  /**
   * Create and register a Summary.
   */
  summary(options: SummaryOptions): Summary {
    const s = new Summary({ ...options, name: this.prefixedName(options.name) });
    this.register(s);
    return s;
  }

  /**
   * Collect all metrics from registered collectors.
   * Applies default labels to all samples.
   */
  collect(): CollectedMetric[] {
    const results: CollectedMetric[] = [];

    for (const collector of this.collectors.values()) {
      const collected = collector.collect();

      if (Object.keys(this.defaultLabels).length > 0) {
        const withDefaults: CollectedMetric = {
          descriptor: collected.descriptor,
          samples: collected.samples.map((s) => ({
            ...s,
            labels: { ...this.defaultLabels, ...s.labels },
          })),
        };
        results.push(withDefaults);
      } else {
        results.push(collected);
      }
    }

    return results;
  }

  /**
   * Reset all registered metrics.
   */
  resetAll(): void {
    for (const collector of this.collectors.values()) {
      collector.reset();
    }
  }

  /**
   * Clear all registered metrics.
   */
  clear(): void {
    this.collectors.clear();
  }

  /**
   * Number of registered metrics.
   */
  get size(): number {
    return this.collectors.size;
  }

  /**
   * Names of all registered metrics.
   */
  get names(): string[] {
    return Array.from(this.collectors.keys());
  }

  /**
   * Serialize all metrics to a string using the given exporter.
   */
  serialize(exporter: import('./types.js').MetricExporter): string {
    return exporter.export(this.collect());
  }
}
