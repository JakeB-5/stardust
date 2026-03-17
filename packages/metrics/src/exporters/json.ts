/**
 * @stardust/metrics - JSON Format Exporter
 *
 * Exports metrics as a JSON array, useful for REST API endpoints
 * and dashboards that consume JSON.
 */

import type { MetricExporter, CollectedMetric } from '../types.js';

export interface JsonMetric {
  name: string;
  help: string;
  type: string;
  samples: Array<{
    name: string;
    labels: Record<string, string>;
    value: number;
    timestamp?: number;
  }>;
}

export class JsonExporter implements MetricExporter {
  readonly contentType = 'application/json; charset=utf-8';

  constructor(private readonly pretty = false) {}

  export(metrics: CollectedMetric[]): string {
    const output: JsonMetric[] = metrics.map((metric) => ({
      name: metric.descriptor.name,
      help: metric.descriptor.help,
      type: metric.descriptor.type,
      samples: metric.samples.map((s) => ({
        name: s.name,
        labels: s.labels,
        value: s.value,
        ...(s.timestamp !== undefined ? { timestamp: s.timestamp } : {}),
      })),
    }));

    return this.pretty ? JSON.stringify(output, null, 2) : JSON.stringify(output);
  }
}
