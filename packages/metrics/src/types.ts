/**
 * @stardust/metrics - Types and Interfaces
 */

// ---------------------------------------------------------------------------
// Metric types
// ---------------------------------------------------------------------------

export type MetricType = 'counter' | 'gauge' | 'histogram' | 'summary';

export interface MetricLabel {
  [key: string]: string;
}

export interface MetricDescriptor {
  name: string;
  help: string;
  type: MetricType;
  labels?: string[];
}

export interface MetricSample {
  name: string;
  labels: MetricLabel;
  value: number;
  timestamp?: number;
}

export interface CollectedMetric {
  descriptor: MetricDescriptor;
  samples: MetricSample[];
}

// ---------------------------------------------------------------------------
// Collector interface
// ---------------------------------------------------------------------------

export interface MetricCollector {
  readonly descriptor: MetricDescriptor;
  collect(): CollectedMetric;
  reset(): void;
}

// ---------------------------------------------------------------------------
// Counter
// ---------------------------------------------------------------------------

export interface CounterOptions {
  name: string;
  help: string;
  labels?: string[];
}

// ---------------------------------------------------------------------------
// Gauge
// ---------------------------------------------------------------------------

export interface GaugeOptions {
  name: string;
  help: string;
  labels?: string[];
}

// ---------------------------------------------------------------------------
// Histogram
// ---------------------------------------------------------------------------

export interface HistogramOptions {
  name: string;
  help: string;
  buckets?: number[];
  labels?: string[];
}

export interface HistogramSnapshot {
  count: number;
  sum: number;
  buckets: Map<number, number>;
  labels: MetricLabel;
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

export interface SummaryOptions {
  name: string;
  help: string;
  percentiles?: number[];
  maxAge?: number;
  ageBuckets?: number;
  labels?: string[];
}

export interface SummarySnapshot {
  count: number;
  sum: number;
  percentiles: Map<number, number>;
  labels: MetricLabel;
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

export interface RegistryOptions {
  prefix?: string;
  defaultLabels?: MetricLabel;
}

// ---------------------------------------------------------------------------
// Health check
// ---------------------------------------------------------------------------

export type HealthStatus = 'healthy' | 'degraded' | 'unhealthy';

export interface HealthCheckResult {
  status: HealthStatus;
  message?: string;
  details?: Record<string, unknown>;
  duration?: number;
}

export interface HealthCheckFn {
  (): Promise<HealthCheckResult> | HealthCheckResult;
}

export interface HealthCheckEntry {
  name: string;
  fn: HealthCheckFn;
  timeout?: number;
  critical?: boolean;
}

export interface HealthReport {
  status: HealthStatus;
  timestamp: number;
  duration: number;
  checks: Record<string, HealthCheckResult & { name: string }>;
}

// ---------------------------------------------------------------------------
// Exporter
// ---------------------------------------------------------------------------

export interface MetricExporter {
  export(metrics: CollectedMetric[]): string;
  contentType: string;
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

export interface MetricsMiddlewareOptions {
  path?: string;
  registry?: import('./registry.js').MetricsRegistry;
  contentType?: string;
}

export interface HealthMiddlewareOptions {
  path?: string;
  checker?: import('./health.js').HealthChecker;
}

export interface RequestMetricsOptions {
  registry?: import('./registry.js').MetricsRegistry;
  prefix?: string;
  excludePaths?: string[];
}

export interface HttpRequest {
  method?: string;
  url?: string;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}

export interface HttpResponse {
  statusCode?: number;
  setHeader(name: string, value: string | number): void;
  writeHead?(statusCode: number, headers?: Record<string, string | number>): void;
  end(body?: string): void;
  headersSent?: boolean;
  on?(event: string, listener: (...args: unknown[]) => void): void;
}
