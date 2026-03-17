/**
 * Tests for OpenAI Provider request/response format
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { MockOpenAIProvider, OPENAI_MODELS } from '../providers/openai.js';
import type { AIMessage, ToolCall } from '../types.js';

describe('MockOpenAIProvider', () => {
  let provider: MockOpenAIProvider;

  beforeEach(() => {
    provider = new MockOpenAIProvider({
      content: 'Hello, world!',
      model: 'gpt-4o-mini',
    });
  });

  it('has the correct provider name', () => {
    expect(provider.name).toBe('openai');
  });

  it('returns a response with the configured content', async () => {
    const response = await provider.chat([{ role: 'user', content: 'hi' }]);
    expect(response.content).toBe('Hello, world!');
  });

  it('returns the configured model', async () => {
    const response = await provider.chat([{ role: 'user', content: 'hi' }]);
    expect(response.model).toBe('gpt-4o-mini');
  });

  it('returns usage statistics', async () => {
    const response = await provider.chat([{ role: 'user', content: 'hi' }]);
    expect(response.usage).toMatchObject({
      promptTokens: expect.any(Number),
      completionTokens: expect.any(Number),
      totalTokens: expect.any(Number),
    });
  });

  it('returns a finish reason', async () => {
    const response = await provider.chat([{ role: 'user', content: 'hi' }]);
    expect(response.finishReason).toBe('stop');
  });

  it('returns a unique response ID', async () => {
    const r1 = await provider.chat([{ role: 'user', content: 'hi' }]);
    const r2 = await provider.chat([{ role: 'user', content: 'hi' }]);
    expect(r1.id).not.toBe(r2.id);
  });

  it('tracks calls', async () => {
    const messages: AIMessage[] = [{ role: 'user', content: 'hi' }];
    await provider.chat(messages);
    expect(provider.calls).toHaveLength(1);
    expect(provider.calls[0]?.messages).toEqual(messages);
  });

  it('configure() updates options', async () => {
    provider.configure({ content: 'Updated content' });
    const response = await provider.chat([{ role: 'user', content: 'hi' }]);
    expect(response.content).toBe('Updated content');
  });

  it('throws configured error', async () => {
    provider.configure({ error: new Error('API error') });
    await expect(provider.chat([{ role: 'user', content: 'hi' }])).rejects.toThrow('API error');
  });

  it('respects delayMs option', async () => {
    provider.configure({ delayMs: 50 });
    const start = Date.now();
    await provider.chat([{ role: 'user', content: 'hi' }]);
    expect(Date.now() - start).toBeGreaterThanOrEqual(40);
  });

  it('returns tool calls when configured', async () => {
    const toolCalls: ToolCall[] = [{
      id: 'call_123',
      name: 'get_weather',
      arguments: '{"city":"London"}',
    }];
    provider.configure({ toolCalls, finishReason: 'tool_calls' });
    const response = await provider.chat([{ role: 'user', content: 'weather?' }]);
    expect(response.toolCalls).toHaveLength(1);
    expect(response.toolCalls![0]!.name).toBe('get_weather');
    expect(response.finishReason).toBe('tool_calls');
  });

  it('streams content word by word', async () => {
    const chunks: string[] = [];
    for await (const chunk of provider.stream([{ role: 'user', content: 'hi' }])) {
      if (chunk.delta) chunks.push(chunk.delta);
    }
    expect(chunks.join('')).toBe('Hello, world!');
  });

  it('last stream chunk has finishReason', async () => {
    const chunks = [];
    for await (const chunk of provider.stream([{ role: 'user', content: 'hi' }])) {
      chunks.push(chunk);
    }
    const last = chunks[chunks.length - 1]!;
    expect(last.finishReason).toBe('stop');
  });

  it('last stream chunk has usage', async () => {
    const chunks = [];
    for await (const chunk of provider.stream([{ role: 'user', content: 'hi' }])) {
      chunks.push(chunk);
    }
    const last = chunks[chunks.length - 1]!;
    expect(last.usage).toBeDefined();
  });

  it('embed() returns random vectors of length 1536', async () => {
    const results = await provider.embed(['hello', 'world']);
    expect(results).toHaveLength(2);
    expect(results[0]?.embedding).toHaveLength(1536);
    expect(results[1]?.index).toBe(1);
  });
});

describe('OPENAI_MODELS', () => {
  it('contains gpt-4o', () => {
    expect(OPENAI_MODELS['gpt-4o']).toBeDefined();
  });

  it('gpt-4o has correct context window', () => {
    expect(OPENAI_MODELS['gpt-4o']!.contextWindow).toBe(128_000);
  });

  it('gpt-4o-mini has lower cost than gpt-4o', () => {
    const mini = OPENAI_MODELS['gpt-4o-mini']!;
    const full = OPENAI_MODELS['gpt-4o']!;
    expect(mini.inputCostPer1k).toBeLessThan(full.inputCostPer1k);
  });

  it('embedding models have outputCostPer1k of 0', () => {
    expect(OPENAI_MODELS['text-embedding-3-small']!.outputCostPer1k).toBe(0);
    expect(OPENAI_MODELS['text-embedding-3-large']!.outputCostPer1k).toBe(0);
  });
});
