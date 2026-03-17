/**
 * Tests for AIClient
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AIClient } from '../client.js';
import { MockProvider } from '../providers/mock.js';
import type { AIMessage } from '../types.js';

describe('AIClient', () => {
  let provider: MockProvider;
  let client: AIClient;

  beforeEach(() => {
    provider = new MockProvider({ defaultContent: 'Hello from mock!' });
    client = new AIClient(provider);
  });

  // -------------------------------------------------------------------------
  // constructor
  // -------------------------------------------------------------------------

  it('exposes the underlying provider', () => {
    expect(client.provider).toBe(provider);
  });

  it('creates a usage tracker', () => {
    expect(client.usage).toBeDefined();
    expect(client.usage.count).toBe(0);
  });

  // -------------------------------------------------------------------------
  // chat
  // -------------------------------------------------------------------------

  it('returns a response for a simple user message', async () => {
    const messages: AIMessage[] = [{ role: 'user', content: 'Hi' }];
    const response = await client.chat(messages);
    expect(response.content).toBe('Hello from mock!');
    expect(response.id).toBeDefined();
    expect(response.finishReason).toBe('stop');
  });

  it('merges defaultModel into options', async () => {
    const clientWithModel = new AIClient(provider, { defaultModel: 'test-model' });
    await clientWithModel.chat([{ role: 'user', content: 'test' }]);
    expect(provider.calls[0]?.options?.model).toBe('test-model');
  });

  it('respects per-request model override', async () => {
    const clientWithModel = new AIClient(provider, { defaultModel: 'default-model' });
    await clientWithModel.chat(
      [{ role: 'user', content: 'test' }],
      { model: 'override-model' },
    );
    expect(provider.calls[0]?.options?.model).toBe('override-model');
  });

  it('tracks usage after each request', async () => {
    await client.chat([{ role: 'user', content: 'Hi' }]);
    expect(client.usage.count).toBe(1);
  });

  it('emits request event', async () => {
    const handler = vi.fn();
    client.on('request', handler);
    await client.chat([{ role: 'user', content: 'test' }]);
    expect(handler).toHaveBeenCalledOnce();
    expect(handler.mock.calls[0]![0].messages).toHaveLength(1);
  });

  it('emits response event with duration', async () => {
    const handler = vi.fn();
    client.on('response', handler);
    await client.chat([{ role: 'user', content: 'test' }]);
    expect(handler).toHaveBeenCalledOnce();
    expect(handler.mock.calls[0]![0].durationMs).toBeGreaterThanOrEqual(0);
  });

  it('emits error event and rethrows on provider error', async () => {
    const error = new Error('Provider failed');
    provider.configure({ error });

    const errorHandler = vi.fn();
    client.on('error', errorHandler);

    await expect(client.chat([{ role: 'user', content: 'fail' }])).rejects.toThrow(
      'Provider failed',
    );
    expect(errorHandler).toHaveBeenCalledOnce();
  });

  // -------------------------------------------------------------------------
  // complete
  // -------------------------------------------------------------------------

  it('complete() wraps a prompt in a user message', async () => {
    const result = await client.complete('What is 2+2?');
    expect(result).toBe('Hello from mock!');
    expect(provider.calls[0]?.messages[0]?.role).toBe('user');
    expect(provider.calls[0]?.messages[0]?.content).toBe('What is 2+2?');
  });

  // -------------------------------------------------------------------------
  // embed
  // -------------------------------------------------------------------------

  it('embed() returns embedding results', async () => {
    const results = await client.embed(['hello', 'world']);
    expect(results).toHaveLength(2);
    expect(results[0]?.embedding).toBeDefined();
    expect(results[0]?.index).toBe(0);
  });

  // -------------------------------------------------------------------------
  // stream
  // -------------------------------------------------------------------------

  it('stream() yields chunks', async () => {
    const chunks: string[] = [];
    for await (const chunk of client.stream([{ role: 'user', content: 'hi' }])) {
      chunks.push(chunk.delta);
    }
    expect(chunks.join('')).toContain('Hello');
  });

  it('stream() emits stream:chunk events', async () => {
    const handler = vi.fn();
    client.on('stream:chunk', handler);
    for await (const _ of client.stream([{ role: 'user', content: 'hi' }])) {
      // consume
    }
    expect(handler).toHaveBeenCalled();
  });

  it('stream() emits stream:end event', async () => {
    const handler = vi.fn();
    client.on('stream:end', handler);
    for await (const _ of client.stream([{ role: 'user', content: 'hi' }])) {
      // consume
    }
    expect(handler).toHaveBeenCalledOnce();
  });

  // -------------------------------------------------------------------------
  // streamAndCollect
  // -------------------------------------------------------------------------

  it('streamAndCollect() returns a full AIResponse', async () => {
    const response = await client.streamAndCollect([{ role: 'user', content: 'hi' }]);
    expect(response.content).toBe('Hello from mock!');
  });

  // -------------------------------------------------------------------------
  // Middleware
  // -------------------------------------------------------------------------

  it('use() registers middleware', async () => {
    const calls: string[] = [];
    client.use(async (ctx, next) => {
      calls.push('before');
      const result = await next();
      calls.push('after');
      return result;
    });

    await client.chat([{ role: 'user', content: 'test' }]);
    expect(calls).toEqual(['before', 'after']);
  });

  it('middleware can modify messages', async () => {
    client.use(async (ctx, next) => {
      ctx.messages = [{ role: 'system', content: 'Injected!' }, ...ctx.messages];
      return next();
    });

    await client.chat([{ role: 'user', content: 'test' }]);
    expect(provider.calls[0]?.messages[0]?.role).toBe('system');
  });

  it('multiple middleware are composed in order', async () => {
    const order: number[] = [];
    client.use(async (_ctx, next) => { order.push(1); return next(); });
    client.use(async (_ctx, next) => { order.push(2); return next(); });
    client.use(async (_ctx, next) => { order.push(3); return next(); });

    await client.chat([{ role: 'user', content: 'test' }]);
    expect(order).toEqual([1, 2, 3]);
  });

  // -------------------------------------------------------------------------
  // on/off
  // -------------------------------------------------------------------------

  it('off() removes event handler', async () => {
    const handler = vi.fn();
    client.on('response', handler);
    client.off('response', handler);
    await client.chat([{ role: 'user', content: 'test' }]);
    expect(handler).not.toHaveBeenCalled();
  });

  it('once() fires only on first event', async () => {
    const handler = vi.fn();
    client.once('response', handler);
    await client.chat([{ role: 'user', content: 'test' }]);
    await client.chat([{ role: 'user', content: 'test again' }]);
    expect(handler).toHaveBeenCalledOnce();
  });
});
