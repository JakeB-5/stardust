/**
 * @stardust/metrics - health.test.ts
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { HealthChecker } from '../health.js';

describe('HealthChecker', () => {
  let checker: HealthChecker;

  beforeEach(() => {
    checker = new HealthChecker();
  });

  describe('register', () => {
    it('registers a health check', () => {
      checker.register('db', async () => ({ status: 'healthy' }));
      expect(checker.size).toBe(1);
    });

    it('registers multiple health checks', () => {
      checker.register('db', async () => ({ status: 'healthy' }));
      checker.register('redis', async () => ({ status: 'healthy' }));
      checker.register('disk', async () => ({ status: 'healthy' }));
      expect(checker.size).toBe(3);
    });

    it('throws when registering duplicate name', () => {
      checker.register('db', async () => ({ status: 'healthy' }));
      expect(() => checker.register('db', async () => ({ status: 'healthy' }))).toThrow(
        "Health check 'db' is already registered",
      );
    });

    it('records check name in checkNames', () => {
      checker.register('db', async () => ({ status: 'healthy' }));
      checker.register('cache', async () => ({ status: 'healthy' }));
      expect(checker.checkNames).toContain('db');
      expect(checker.checkNames).toContain('cache');
    });
  });

  describe('unregister', () => {
    it('removes a registered check and returns true', () => {
      checker.register('db', async () => ({ status: 'healthy' }));
      const removed = checker.unregister('db');
      expect(removed).toBe(true);
      expect(checker.size).toBe(0);
    });

    it('returns false when check does not exist', () => {
      const removed = checker.unregister('nonexistent');
      expect(removed).toBe(false);
    });

    it('allows re-registration after unregister', () => {
      checker.register('db', async () => ({ status: 'healthy' }));
      checker.unregister('db');
      expect(() => checker.register('db', async () => ({ status: 'degraded' }))).not.toThrow();
    });
  });

  describe('size and checkNames', () => {
    it('size is 0 when no checks registered', () => {
      expect(checker.size).toBe(0);
    });

    it('checkNames is empty when no checks registered', () => {
      expect(checker.checkNames).toEqual([]);
    });

    it('size decrements after unregister', () => {
      checker.register('a', async () => ({ status: 'healthy' }));
      checker.register('b', async () => ({ status: 'healthy' }));
      checker.unregister('a');
      expect(checker.size).toBe(1);
    });
  });

  describe('check - no registered checks', () => {
    it('returns healthy status with empty checks', async () => {
      const report = await checker.check();
      expect(report.status).toBe('healthy');
      expect(report.checks).toEqual({});
    });

    it('report has timestamp and duration', async () => {
      const before = Date.now();
      const report = await checker.check();
      const after = Date.now();
      expect(report.timestamp).toBeGreaterThanOrEqual(before);
      expect(report.timestamp).toBeLessThanOrEqual(after);
      expect(report.duration).toBeGreaterThanOrEqual(0);
    });
  });

  describe('check - all healthy', () => {
    it('returns healthy when all checks pass', async () => {
      checker.register('db', async () => ({ status: 'healthy' }));
      checker.register('cache', async () => ({ status: 'healthy' }));
      const report = await checker.check();
      expect(report.status).toBe('healthy');
    });

    it('includes all check results in report', async () => {
      checker.register('db', async () => ({ status: 'healthy', message: 'connected' }));
      const report = await checker.check();
      expect(report.checks['db']).toBeDefined();
      expect(report.checks['db']!.status).toBe('healthy');
      expect(report.checks['db']!.message).toBe('connected');
    });

    it('each check result includes name field', async () => {
      checker.register('mydb', async () => ({ status: 'healthy' }));
      const report = await checker.check();
      expect(report.checks['mydb']!.name).toBe('mydb');
    });

    it('each check result includes duration field', async () => {
      checker.register('db', async () => ({ status: 'healthy' }));
      const report = await checker.check();
      expect(typeof report.checks['db']!.duration).toBe('number');
      expect(report.checks['db']!.duration).toBeGreaterThanOrEqual(0);
    });
  });

  describe('check - unhealthy aggregation', () => {
    it('returns unhealthy when a critical check fails', async () => {
      checker.register('db', async () => ({ status: 'unhealthy', message: 'connection refused' }), {
        critical: true,
      });
      const report = await checker.check();
      expect(report.status).toBe('unhealthy');
    });

    it('returns degraded when a non-critical check fails', async () => {
      checker.register('analytics', async () => ({ status: 'unhealthy', message: 'down' }), {
        critical: false,
      });
      const report = await checker.check();
      expect(report.status).toBe('degraded');
    });

    it('unhealthy critical overrides degraded non-critical', async () => {
      checker.register('db', async () => ({ status: 'unhealthy' }), { critical: true });
      checker.register('analytics', async () => ({ status: 'degraded' }), { critical: false });
      const report = await checker.check();
      expect(report.status).toBe('unhealthy');
    });

    it('all unhealthy non-critical → degraded', async () => {
      checker.register('a', async () => ({ status: 'unhealthy' }), { critical: false });
      checker.register('b', async () => ({ status: 'unhealthy' }), { critical: false });
      const report = await checker.check();
      expect(report.status).toBe('degraded');
    });

    it('healthy + critical unhealthy → unhealthy overall', async () => {
      checker.register('web', async () => ({ status: 'healthy' }));
      checker.register('db', async () => ({ status: 'unhealthy' }), { critical: true });
      const report = await checker.check();
      expect(report.status).toBe('unhealthy');
    });
  });

  describe('check - degraded aggregation', () => {
    it('returns degraded when a critical check is degraded', async () => {
      checker.register('db', async () => ({ status: 'degraded', message: 'slow' }), {
        critical: true,
      });
      const report = await checker.check();
      expect(report.status).toBe('degraded');
    });

    it('returns degraded when a non-critical check is degraded', async () => {
      checker.register('cache', async () => ({ status: 'degraded' }), { critical: false });
      const report = await checker.check();
      expect(report.status).toBe('degraded');
    });

    it('healthy + degraded → degraded overall', async () => {
      checker.register('web', async () => ({ status: 'healthy' }));
      checker.register('cache', async () => ({ status: 'degraded' }));
      const report = await checker.check();
      expect(report.status).toBe('degraded');
    });
  });

  describe('check - error handling', () => {
    it('treats thrown error as unhealthy', async () => {
      checker.register('db', async () => {
        throw new Error('DB crashed');
      });
      const report = await checker.check();
      expect(report.status).toBe('unhealthy');
      expect(report.checks['db']!.status).toBe('unhealthy');
      expect(report.checks['db']!.message).toContain('DB crashed');
    });

    it('treats non-Error throws as unhealthy', async () => {
      checker.register('db', async () => {
        throw 'string error';
      });
      const report = await checker.check();
      expect(report.checks['db']!.status).toBe('unhealthy');
    });

    it('one failing check does not prevent other checks from running', async () => {
      checker.register('broken', async () => {
        throw new Error('broken');
      });
      checker.register('ok', async () => ({ status: 'healthy' }));
      const report = await checker.check();
      expect(report.checks['broken']).toBeDefined();
      expect(report.checks['ok']).toBeDefined();
      expect(report.checks['ok']!.status).toBe('healthy');
    });
  });

  describe('check - timeout', () => {
    it('returns unhealthy when check exceeds timeout', async () => {
      checker.register(
        'slow',
        () =>
          new Promise<{ status: 'healthy' }>((resolve) =>
            setTimeout(() => resolve({ status: 'healthy' }), 200),
          ),
        { timeout: 50 },
      );
      const report = await checker.check();
      expect(report.checks['slow']!.status).toBe('unhealthy');
      expect(report.checks['slow']!.message).toContain('timed out');
    }, 1000);

    it('fast check completes before timeout', async () => {
      checker.register('fast', async () => ({ status: 'healthy' }), { timeout: 5000 });
      const report = await checker.check();
      expect(report.checks['fast']!.status).toBe('healthy');
    });
  });

  describe('check - synchronous checks', () => {
    it('supports synchronous check functions', async () => {
      checker.register('sync', () => ({ status: 'healthy', message: 'ok' }));
      const report = await checker.check();
      expect(report.checks['sync']!.status).toBe('healthy');
    });

    it('supports synchronous unhealthy check', async () => {
      checker.register('sync', () => ({ status: 'unhealthy', message: 'broken' }));
      const report = await checker.check();
      expect(report.status).toBe('unhealthy');
    });
  });

  describe('check - default critical flag', () => {
    it('defaults critical to true when not specified', async () => {
      checker.register('db', async () => ({ status: 'unhealthy' }));
      const report = await checker.check();
      // Default critical=true means unhealthy → overall unhealthy
      expect(report.status).toBe('unhealthy');
    });
  });

  describe('check - parallel execution', () => {
    it('runs multiple checks concurrently', async () => {
      let count = 0;
      const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

      checker.register('a', async () => {
        await delay(20);
        count++;
        return { status: 'healthy' };
      });
      checker.register('b', async () => {
        await delay(20);
        count++;
        return { status: 'healthy' };
      });

      const start = Date.now();
      await checker.check();
      const elapsed = Date.now() - start;

      // If sequential would take ~40ms; parallel should complete in ~30ms or less
      expect(elapsed).toBeLessThan(80);
      expect(count).toBe(2);
    });
  });
});
