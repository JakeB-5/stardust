/**
 * Tests for request logging middleware
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { createRequestLogger } from '../middleware.js';
import { Logger } from '../logger.js';
import { MemoryTransport } from '../transports/memory.js';
import type { IncomingRequest, OutgoingResponse } from '../middleware.js';

function makeReq(overrides: Partial<IncomingRequest> = {}): IncomingRequest {
  return {
    method: 'GET',
    url: '/api/users',
    headers: { 'content-type': 'application/json', host: 'localhost' },
    ...overrides,
  };
}

function makeRes(statusCode = 200): OutgoingResponse {
  return { statusCode };
}

function makeLoggerWithMemory() {
  const transport = new MemoryTransport();
  const logger = new Logger({ name: 'http', level: 'debug', transports: [transport] });
  return { logger, transport };
}

describe('createRequestLogger', () => {
  it('logs a basic GET request at info level', () => {
    const { logger, transport } = makeLoggerWithMemory();
    const rl = createRequestLogger({ logger });
    const finish = rl.onRequest(makeReq());
    finish(makeRes(200));

    expect(transport.length).toBe(1);
    expect(transport.findByLevel('info')).toHaveLength(1);
  });

  it('log entry contains method and url', () => {
    const { logger, transport } = makeLoggerWithMemory();
    const rl = createRequestLogger({ logger });
    const finish = rl.onRequest(makeReq({ method: 'POST', url: '/api/items' }));
    finish(makeRes(201));

    const entry = transport.getEntries()[0]!;
    expect(entry.data?.['method']).toBe('POST');
    expect(entry.data?.['url']).toBe('/api/items');
  });

  it('log entry contains statusCode', () => {
    const { logger, transport } = makeLoggerWithMemory();
    const rl = createRequestLogger({ logger });
    const finish = rl.onRequest(makeReq());
    finish(makeRes(404));

    const entry = transport.getEntries()[0]!;
    expect(entry.data?.['statusCode']).toBe(404);
  });

  it('log entry contains duration in ms', () => {
    const { logger, transport } = makeLoggerWithMemory();
    const rl = createRequestLogger({ logger });
    const finish = rl.onRequest(makeReq());
    finish(makeRes(200));

    const entry = transport.getEntries()[0]!;
    expect(typeof entry.data?.['duration']).toBe('number');
    expect(entry.data?.['duration'] as number).toBeGreaterThanOrEqual(0);
  });

  it('uses warn level for 4xx status codes', () => {
    const { logger, transport } = makeLoggerWithMemory();
    const rl = createRequestLogger({ logger });
    const finish = rl.onRequest(makeReq());
    finish(makeRes(400));

    expect(transport.findByLevel('warn')).toHaveLength(1);
    expect(transport.findByLevel('info')).toHaveLength(0);
  });

  it('uses error level for 5xx status codes', () => {
    const { logger, transport } = makeLoggerWithMemory();
    const rl = createRequestLogger({ logger });
    const finish = rl.onRequest(makeReq());
    finish(makeRes(500));

    expect(transport.findByLevel('error')).toHaveLength(1);
    expect(transport.findByLevel('info')).toHaveLength(0);
  });

  it('logs included headers when specified', () => {
    const { logger, transport } = makeLoggerWithMemory();
    const rl = createRequestLogger({ logger, includeHeaders: ['content-type', 'host'] });
    const finish = rl.onRequest(makeReq({
      headers: { 'content-type': 'application/json', host: 'localhost' },
    }));
    finish(makeRes(200));

    const entry = transport.getEntries()[0]!;
    expect(entry.data?.['headers']).toBeDefined();
    expect((entry.data?.['headers'] as Record<string, string>)['content-type']).toBe('application/json');
  });

  it('does not log sensitive authorization header even if requested', () => {
    const { logger, transport } = makeLoggerWithMemory();
    const rl = createRequestLogger({ logger, includeHeaders: ['authorization'] });
    const finish = rl.onRequest(makeReq({
      headers: { authorization: 'Bearer secret-token' },
    }));
    finish(makeRes(200));

    const entry = transport.getEntries()[0]!;
    // Authorization should be filtered
    const headers = entry.data?.['headers'] as Record<string, string> | undefined;
    expect(headers?.['authorization']).toBeUndefined();
  });

  it('logs request body when logBody is true', () => {
    const { logger, transport } = makeLoggerWithMemory();
    const rl = createRequestLogger({ logger, logBody: true });
    const req = makeReq({ body: { username: 'alice', action: 'login' } });
    const finish = rl.onRequest(req);
    finish(makeRes(200));

    const entry = transport.getEntries()[0]!;
    expect(entry.data?.['body']).toBeDefined();
  });

  it('does not log body by default', () => {
    const { logger, transport } = makeLoggerWithMemory();
    const rl = createRequestLogger({ logger });
    const req = makeReq({ body: { username: 'alice' } });
    const finish = rl.onRequest(req);
    finish(makeRes(200));

    const entry = transport.getEntries()[0]!;
    expect(entry.data?.['body']).toBeUndefined();
  });

  it('redacts sensitive fields in body', () => {
    const { logger, transport } = makeLoggerWithMemory();
    const rl = createRequestLogger({ logger, logBody: true });
    const req = makeReq({ body: { username: 'alice', password: 'secret123' } });
    const finish = rl.onRequest(req);
    finish(makeRes(200));

    const entry = transport.getEntries()[0]!;
    const body = entry.data?.['body'] as Record<string, unknown>;
    expect(body?.['password']).toBe('[REDACTED]');
    expect(body?.['username']).toBe('alice');
  });

  it('uses custom message template', () => {
    const { logger, transport } = makeLoggerWithMemory();
    const rl = createRequestLogger({
      logger,
      messageTemplate: 'HTTP {method} {url} => {statusCode}',
    });
    const finish = rl.onRequest(makeReq({ method: 'DELETE', url: '/api/items/1' }));
    finish(makeRes(204));

    const entry = transport.getEntries()[0]!;
    expect(entry.message).toBe('HTTP DELETE /api/items/1 => 204');
  });

  it('includes content-length from response when available', () => {
    const { logger, transport } = makeLoggerWithMemory();
    const rl = createRequestLogger({ logger });
    const res: OutgoingResponse = {
      statusCode: 200,
      getHeader: (name) => name === 'content-length' ? '1234' : undefined,
    };
    const finish = rl.onRequest(makeReq());
    finish(res);

    const entry = transport.getEntries()[0]!;
    expect(entry.data?.['contentLength']).toBe(1234);
  });
});
