/**
 * api-starter - Health Check Routes
 *
 * Provides liveness and readiness probe endpoints for orchestration systems.
 */

import type { HttpServer } from '@stardust/http';

const startTime = Date.now();

export function healthRoutes(server: HttpServer): void {
  // GET /health - simple liveness probe
  server.get('/health', async (ctx) => {
    ctx.json({
      status: 'ok',
      uptime: Math.floor((Date.now() - startTime) / 1000),
      timestamp: new Date().toISOString(),
    });
  });

  // GET /health/ready - readiness probe (checks dependencies)
  server.get('/health/ready', async (ctx) => {
    const checks: Record<string, { status: string; latencyMs?: number }> = {};

    // In a real app we'd check DB, cache, etc.
    // Here we simulate lightweight checks
    const dbStart = Date.now();
    checks.database = { status: 'ok', latencyMs: Date.now() - dbStart };

    const cacheStart = Date.now();
    checks.cache = { status: 'ok', latencyMs: Date.now() - cacheStart };

    const allOk = Object.values(checks).every((c) => c.status === 'ok');

    ctx.status(allOk ? 200 : 503).json({
      status: allOk ? 'ready' : 'degraded',
      checks,
      uptime: Math.floor((Date.now() - startTime) / 1000),
      timestamp: new Date().toISOString(),
    });
  });

  // GET /health/live - liveness probe
  server.get('/health/live', async (ctx) => {
    ctx.json({ status: 'alive', timestamp: new Date().toISOString() });
  });
}
