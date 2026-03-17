/**
 * @stardust/metrics - HTTP Middleware
 *
 * Provides:
 * - metricsEndpoint(): serves /metrics in Prometheus format
 * - healthEndpoint(): serves /health as JSON
 * - requestMetrics(): auto-collects request duration/count
 */

import { MetricsRegistry } from './registry.js';
import { HealthChecker } from './health.js';
import { PrometheusExporter } from './exporters/prometheus.js';
import type {
  MetricsMiddlewareOptions,
  HealthMiddlewareOptions,
  RequestMetricsOptions,
  HttpRequest,
  HttpResponse,
} from './types.js';

export type NextFunction = (err?: unknown) => void;
export type MetricsMiddlewareFn = (
  req: HttpRequest,
  res: HttpResponse,
  next: NextFunction,
) => void | Promise<void>;

// ---------------------------------------------------------------------------
// metricsEndpoint
// ---------------------------------------------------------------------------

/**
 * Serve collected metrics at a given path (default: /metrics).
 */
export function metricsEndpoint(options: MetricsMiddlewareOptions = {}): MetricsMiddlewareFn {
  const path = options.path ?? '/metrics';
  const registry = options.registry ?? new MetricsRegistry();
  const exporter = new PrometheusExporter();

  return function metricsMiddleware(req, res, next) {
    if (req.url !== path) {
      next();
      return;
    }

    const output = registry.serialize(exporter);
    res.setHeader('Content-Type', exporter.contentType);
    if (typeof res.writeHead === 'function') {
      res.writeHead(200);
    }
    res.end(output);
  };
}

// ---------------------------------------------------------------------------
// healthEndpoint
// ---------------------------------------------------------------------------

/**
 * Serve health check results at a given path (default: /health).
 */
export function healthEndpoint(options: HealthMiddlewareOptions = {}): MetricsMiddlewareFn {
  const path = options.path ?? '/health';
  const checker = options.checker ?? new HealthChecker();

  return async function healthMiddleware(req, res, next) {
    if (req.url !== path) {
      next();
      return;
    }

    const report = await checker.check();
    const statusCode =
      report.status === 'healthy' ? 200 : report.status === 'degraded' ? 200 : 503;

    res.setHeader('Content-Type', 'application/json');
    if (typeof res.writeHead === 'function') {
      res.writeHead(statusCode);
    }
    res.end(JSON.stringify(report));
  };
}

// ---------------------------------------------------------------------------
// requestMetrics
// ---------------------------------------------------------------------------

/**
 * Automatically collect HTTP request duration and count.
 * Records:
 *   - http_requests_total (counter) with labels: method, path, status
 *   - http_request_duration_ms (histogram) with labels: method, path
 */
export function requestMetrics(options: RequestMetricsOptions = {}): MetricsMiddlewareFn {
  const registry = options.registry ?? new MetricsRegistry();
  const prefix = options.prefix ?? 'http';
  const excludePaths = options.excludePaths ?? ['/metrics', '/health'];

  const requestsTotal = registry.counter({
    name: `${prefix}_requests_total`,
    help: 'Total HTTP requests',
    labels: ['method', 'path', 'status'],
  });

  const requestDuration = registry.histogram({
    name: `${prefix}_request_duration_ms`,
    help: 'HTTP request duration in milliseconds',
    labels: ['method', 'path'],
    buckets: [1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000],
  });

  return function requestMetricsMiddleware(req, res, next) {
    const url = req.url ?? '/';
    const method = req.method ?? 'GET';

    // Skip excluded paths
    if (excludePaths.some((p) => url.startsWith(p))) {
      next();
      return;
    }

    const start = performance.now();
    const path = url.split('?')[0] ?? url;

    // Hook into response finish
    if (typeof res.on === 'function') {
      res.on('finish', () => {
        const duration = performance.now() - start;
        const status = String(res.statusCode ?? 200);

        requestsTotal.inc({ method, path, status });
        requestDuration.observe({ method, path }, duration);
      });
    }

    next();
  };
}
