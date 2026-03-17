/**
 * @stardust/metrics - HealthChecker
 *
 * Register health checks and aggregate their results into a health report.
 * Status aggregation:
 *   - All healthy → healthy
 *   - Any critical unhealthy → unhealthy
 *   - Any non-critical unhealthy or any degraded → degraded
 */

import type {
  HealthStatus,
  HealthCheckResult,
  HealthCheckFn,
  HealthCheckEntry,
  HealthReport,
} from './types.js';

export class HealthChecker {
  private readonly checks = new Map<string, HealthCheckEntry>();

  /**
   * Register a health check.
   *
   * @param name    Unique check name
   * @param fn      Async or sync function returning a HealthCheckResult
   * @param options Additional options (timeout, critical)
   */
  register(
    name: string,
    fn: HealthCheckFn,
    options: { timeout?: number; critical?: boolean } = {},
  ): void {
    if (this.checks.has(name)) {
      throw new Error(`Health check '${name}' is already registered`);
    }
    this.checks.set(name, {
      name,
      fn,
      timeout: options.timeout ?? 5000,
      critical: options.critical ?? true,
    });
  }

  /**
   * Unregister a health check.
   */
  unregister(name: string): boolean {
    return this.checks.delete(name);
  }

  /**
   * Run a single check with timeout protection.
   */
  private async runCheck(entry: HealthCheckEntry): Promise<HealthCheckResult> {
    const start = Date.now();

    const timeout = new Promise<HealthCheckResult>((_, reject) =>
      setTimeout(() => reject(new Error(`Health check '${entry.name}' timed out`)), entry.timeout ?? 5000),
    );

    try {
      const result = await Promise.race([Promise.resolve(entry.fn()), timeout]);
      return { ...result, duration: Date.now() - start };
    } catch (err) {
      return {
        status: 'unhealthy',
        message: err instanceof Error ? err.message : String(err),
        duration: Date.now() - start,
      };
    }
  }

  /**
   * Aggregate individual check statuses into an overall status.
   */
  private aggregate(
    results: Array<{ result: HealthCheckResult; critical: boolean }>,
  ): HealthStatus {
    if (results.length === 0) return 'healthy';

    let hasUnhealthyCritical = false;
    let hasDegraded = false;
    let hasUnhealthyNonCritical = false;

    for (const { result, critical } of results) {
      if (result.status === 'unhealthy') {
        if (critical) {
          hasUnhealthyCritical = true;
        } else {
          hasUnhealthyNonCritical = true;
        }
      } else if (result.status === 'degraded') {
        hasDegraded = true;
      }
    }

    if (hasUnhealthyCritical) return 'unhealthy';
    if (hasDegraded || hasUnhealthyNonCritical) return 'degraded';
    return 'healthy';
  }

  /**
   * Run all registered health checks and return an aggregated report.
   */
  async check(): Promise<HealthReport> {
    const start = Date.now();
    const checkResults: Record<string, HealthCheckResult & { name: string }> = {};
    const aggregationInput: Array<{ result: HealthCheckResult; critical: boolean }> = [];

    await Promise.all(
      Array.from(this.checks.values()).map(async (entry) => {
        const result = await this.runCheck(entry);
        checkResults[entry.name] = { ...result, name: entry.name };
        aggregationInput.push({ result, critical: entry.critical ?? true });
      }),
    );

    return {
      status: this.aggregate(aggregationInput),
      timestamp: Date.now(),
      duration: Date.now() - start,
      checks: checkResults,
    };
  }

  /**
   * Number of registered checks.
   */
  get size(): number {
    return this.checks.size;
  }

  /**
   * Names of all registered checks.
   */
  get checkNames(): string[] {
    return Array.from(this.checks.keys());
  }
}
