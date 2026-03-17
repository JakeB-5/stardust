/**
 * Tests for Anthropic Provider format
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { MockAnthropicProvider, ANTHROPIC_MODELS } from '../providers/anthropic.js';
import type { AIMessage, ToolCall } from '../types.js';

describe('MockAnthropicProvider', () => {
  let provider: MockAnthropicProvider;

  beforeEach(() => {
    provider = new MockAnthropicProvider({
      content: 'Mock Anthropic response',
      model: 'claude-haiku-4-20250414',
    });
  });

  it('has the correct provider name', () => {
    expect(provider.name).toBe('anthropic');
  });

  it('returns a response with the configured content', async () => {
    const response = await provider.chat([{ role: 'user', content: 'hello' }]);
    expect(response.content).toBe('Mock Anthropic response');
  });

  it('returns the configured model', async () => {
    const response = await provider.chat([{ role: 'user', content: 'hello' }]);
    expect(response.model).toBe('claude-haiku-4-20250414');
  });

  it('returns usage with input and output tokens', async () => {
    const response = await provider.chat([{ role: 'user', content: 'hello' }]);
    expect(response.usage.promptTokens).toBeGreaterThan(0);
    expect(response.usage.completionTokens).toBeGreaterThan(0);
    expect(response.usage.totalTokens).toBe(
      response.usage.promptTokens + response.usage.completionTokens,
    );
  });

  it('returns stop as default finish reason', async () => {
    const response = await provider.chat([{ role: 'user', content: 'hello' }]);
    expect(response.finishReason).toBe('stop');
  });

  it('tracks calls correctly', async () => {
    const messages: AIMessage[] = [{ role: 'user', content: 'test' }];
    await provider.chat(messages);
    expect(provider.calls).toHaveLength(1);
    expect(provider.calls[0]?.messages).toEqual(messages);
  });

  it('configure() updates the response', async () => {
    provider.configure({ content: 'New content' });
    const response = await provider.chat([{ role: 'user', content: 'hello' }]);
    expect(response.content).toBe('New content');
  });

  it('throws configured error', async () => {
    provider.configure({ error: new Error('Anthropic error') });
    await expect(
      provider.chat([{ role: 'user', content: 'hello' }]),
    ).rejects.toThrow('Anthropic error');
  });

  it('respects delayMs option', async () => {
    provider.configure({ delayMs: 50 });
    const start = Date.now();
    await provider.chat([{ role: 'user', content: 'hello' }]);
    expect(Date.now() - start).toBeGreaterThanOrEqual(40);
  });

  it('returns tool calls when configured', async () => {
    const toolCalls: ToolCall[] = [{
      id: 'toolu_01',
      name: 'search_web',
      arguments: '{"query":"Claude AI"}',
    }];
    provider.configure({ toolCalls, finishReason: 'tool_calls' });
    const response = await provider.chat([{ role: 'user', content: 'search?' }]);
    expect(response.toolCalls).toHaveLength(1);
    expect(response.toolCalls![0]!.id).toBe('toolu_01');
    expect(response.finishReason).toBe('tool_calls');
  });

  it('streams content character by character', async () => {
    const chunks: string[] = [];
    for await (const chunk of provider.stream([{ role: 'user', content: 'hi' }])) {
      if (chunk.delta) chunks.push(chunk.delta);
    }
    expect(chunks.join('')).toBe('Mock Anthropic response');
  });

  it('last stream chunk has finishReason', async () => {
    const chunks = [];
    for await (const chunk of provider.stream([{ role: 'user', content: 'hi' }])) {
      chunks.push(chunk);
    }
    const last = chunks[chunks.length - 1]!;
    expect(last.finishReason).toBe('stop');
  });

  it('stream emits usage on last chunk', async () => {
    const chunks = [];
    for await (const chunk of provider.stream([{ role: 'user', content: 'hi' }])) {
      chunks.push(chunk);
    }
    const last = chunks[chunks.length - 1]!;
    expect(last.usage).toBeDefined();
    expect(last.usage!.totalTokens).toBeGreaterThan(0);
  });

  it('embed() throws not-supported error', async () => {
    await expect(provider.embed(['test'])).rejects.toThrow(
      'Anthropic does not provide a native embeddings API',
    );
  });

  it('multiple calls accumulate in calls array', async () => {
    await provider.chat([{ role: 'user', content: 'first' }]);
    await provider.chat([{ role: 'user', content: 'second' }]);
    expect(provider.calls).toHaveLength(2);
  });
});

describe('ANTHROPIC_MODELS', () => {
  it('contains claude-sonnet-4-20250514', () => {
    expect(ANTHROPIC_MODELS['claude-sonnet-4-20250514']).toBeDefined();
  });

  it('all models have 200k context window', () => {
    for (const model of Object.values(ANTHROPIC_MODELS)) {
      expect(model.contextWindow).toBe(200_000);
    }
  });

  it('haiku is cheaper than sonnet', () => {
    const haiku = ANTHROPIC_MODELS['claude-haiku-4-20250414']!;
    const sonnet = ANTHROPIC_MODELS['claude-sonnet-4-20250514']!;
    expect(haiku.inputCostPer1k).toBeLessThan(sonnet.inputCostPer1k);
  });

  it('all models have provider set to anthropic', () => {
    for (const model of Object.values(ANTHROPIC_MODELS)) {
      expect(model.provider).toBe('anthropic');
    }
  });
});
