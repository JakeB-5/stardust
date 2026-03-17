/**
 * @stardust/metrics - System Metrics
 *
 * Collects Node.js process metrics: CPU usage, memory, event loop lag,
 * and active handles/requests.
 */

import { performance } from 'node:perf_hooks';
import * as process from 'node:process';
import type { MetricsRegistry } from './registry.js';
import type { Gauge } from './collectors/gauge.js';

export interface SystemMetricsOptions {
  prefix?: string;
  collectInterval?: number;
}

export class SystemMetrics {
  private readonly prefix: string;
  private interval: ReturnType<typeof setInterval> | null = null;

  // Gauges
  private cpuUserGauge!: Gauge;
  private cpuSystemGauge!: Gauge;
  private memRssGauge!: Gauge;
  private memHeapTotalGauge!: Gauge;
  private memHeapUsedGauge!: Gauge;
  private memExternalGauge!: Gauge;
  private eventLoopLagGauge!: Gauge;
  private activeHandlesGauge!: Gauge;
  private uptimeGauge!: Gauge;

  // Previous CPU times for delta calculation
  private prevCpuUsage = process.cpuUsage();

  constructor(
    private readonly registry: MetricsRegistry,
    private readonly options: SystemMetricsOptions = {},
  ) {
    this.prefix = options.prefix ?? 'process';
    this.registerMetrics();
  }

  private registerMetrics(): void {
    const p = this.prefix;

    this.cpuUserGauge = this.registry.gauge({
      name: `${p}_cpu_user_seconds_total`,
      help: 'Total user CPU time spent in seconds',
    });

    this.cpuSystemGauge = this.registry.gauge({
      name: `${p}_cpu_system_seconds_total`,
      help: 'Total system CPU time spent in seconds',
    });

    this.memRssGauge = this.registry.gauge({
      name: `${p}_resident_memory_bytes`,
      help: 'Resident memory size in bytes',
    });

    this.memHeapTotalGauge = this.registry.gauge({
      name: `${p}_heap_bytes_total`,
      help: 'Total heap size in bytes',
    });

    this.memHeapUsedGauge = this.registry.gauge({
      name: `${p}_heap_bytes_used`,
      help: 'Heap memory used in bytes',
    });

    this.memExternalGauge = this.registry.gauge({
      name: `${p}_external_memory_bytes`,
      help: 'External memory size in bytes',
    });

    this.eventLoopLagGauge = this.registry.gauge({
      name: `${p}_event_loop_lag_seconds`,
      help: 'Event loop lag in seconds',
    });

    this.activeHandlesGauge = this.registry.gauge({
      name: `${p}_active_handles_total`,
      help: 'Number of active handles',
    });

    this.uptimeGauge = this.registry.gauge({
      name: `${p}_uptime_seconds`,
      help: 'Process uptime in seconds',
    });
  }

  /**
   * Collect a single snapshot of all system metrics.
   */
  collect(): void {
    // CPU
    const cpu = process.cpuUsage(this.prevCpuUsage);
    this.prevCpuUsage = process.cpuUsage();
    this.cpuUserGauge.set({}, cpu.user / 1e6);
    this.cpuSystemGauge.set({}, cpu.system / 1e6);

    // Memory
    const mem = process.memoryUsage();
    this.memRssGauge.set({}, mem.rss);
    this.memHeapTotalGauge.set({}, mem.heapTotal);
    this.memHeapUsedGauge.set({}, mem.heapUsed);
    this.memExternalGauge.set({}, mem.external);

    // Event loop lag (measure how long a setImmediate callback is delayed)
    const start = performance.now();
    setImmediate(() => {
      const lag = performance.now() - start;
      this.eventLoopLagGauge.set({}, lag / 1000);
    });

    // Active handles (Node.js internal)
    const handles = (process as unknown as { _getActiveHandles?: () => unknown[] })._getActiveHandles?.()?.length ?? 0;
    this.activeHandlesGauge.set({}, handles);

    // Uptime
    this.uptimeGauge.set({}, process.uptime());
  }

  /**
   * Start periodic collection.
   */
  start(intervalMs?: number): void {
    const ms = intervalMs ?? this.options.collectInterval ?? 10_000;
    this.collect(); // immediate first collection

    this.interval = setInterval(() => {
      this.collect();
    }, ms);

    if (typeof this.interval === 'object' && this.interval !== null) {
      const iv = this.interval as NodeJS.Timeout;
      if (typeof iv.unref === 'function') iv.unref();
    }
  }

  /**
   * Stop periodic collection.
   */
  stop(): void {
    if (this.interval !== null) {
      clearInterval(this.interval);
      this.interval = null;
    }
  }
}
