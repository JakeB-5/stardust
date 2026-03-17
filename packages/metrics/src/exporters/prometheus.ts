/**
 * @stardust/metrics - Prometheus Text Format Exporter
 *
 * Exports metrics in the Prometheus text exposition format (version 0.0.4).
 * https://prometheus.io/docs/instrumenting/exposition_formats/
 */

import type { MetricExporter, CollectedMetric, MetricSample } from '../types.js';

export class PrometheusExporter implements MetricExporter {
  readonly contentType = 'text/plain; version=0.0.4; charset=utf-8';

  export(metrics: CollectedMetric[]): string {
    const lines: string[] = [];

    for (const metric of metrics) {
      const { descriptor, samples } = metric;

      // HELP line
      lines.push(`# HELP ${descriptor.name} ${this.escapeHelp(descriptor.help)}`);
      // TYPE line
      lines.push(`# TYPE ${descriptor.name} ${descriptor.type}`);

      // Samples
      for (const sample of samples) {
        lines.push(this.formatSample(sample));
      }
    }

    // Prometheus format requires trailing newline
    return lines.join('\n') + '\n';
  }

  private formatSample(sample: MetricSample): string {
    const labelStr = this.formatLabels(sample.labels);
    const name = sample.name;
    const value = this.formatValue(sample.value);
    const timestamp = sample.timestamp !== undefined ? ` ${sample.timestamp}` : '';
    return `${name}${labelStr} ${value}${timestamp}`;
  }

  private formatLabels(labels: Record<string, string>): string {
    const entries = Object.entries(labels);
    if (entries.length === 0) return '';
    const pairs = entries.map(([k, v]) => `${k}="${this.escapeLabel(v)}"`);
    return `{${pairs.join(',')}}`;
  }

  private formatValue(value: number): string {
    if (Number.isNaN(value)) return 'NaN';
    if (!Number.isFinite(value)) return value > 0 ? '+Inf' : '-Inf';
    // Avoid scientific notation for common values
    if (Number.isInteger(value)) return String(value);
    return String(value);
  }

  private escapeHelp(text: string): string {
    return text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n');
  }

  private escapeLabel(value: string): string {
    return value
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\n/g, '\\n');
  }
}
