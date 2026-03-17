/**
 * Tests for ToolRegistry and runToolLoop
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ToolRegistry, createTool, runToolLoop } from '../tools.js';
import type { ToolCall, AIMessage, ChatOptions } from '../types.js';
import type { AIResponse } from '../types.js';

// ---------------------------------------------------------------------------
// ToolRegistry
// ---------------------------------------------------------------------------

describe('ToolRegistry', () => {
  let registry: ToolRegistry;

  beforeEach(() => {
    registry = new ToolRegistry();
  });

  it('starts empty', () => {
    expect(registry.size).toBe(0);
  });

  it('register() adds a tool', () => {
    registry.register('add', {
      description: 'Add two numbers',
      parameters: { type: 'object', properties: { a: { type: 'number' }, b: { type: 'number' } } },
    }, ({ a, b }: { a: number; b: number }) => a + b);

    expect(registry.size).toBe(1);
    expect(registry.has('add')).toBe(true);
  });

  it('unregister() removes a tool', () => {
    registry.register('test', { description: 'Test', parameters: {} }, () => 'ok');
    expect(registry.unregister('test')).toBe(true);
    expect(registry.has('test')).toBe(false);
  });

  it('unregister() returns false for unknown tool', () => {
    expect(registry.unregister('nonexistent')).toBe(false);
  });

  it('getDefinitions() returns ToolDefinition array', () => {
    registry.register('greet', {
      description: 'Say hello',
      parameters: { type: 'object', properties: { name: { type: 'string' } } },
    }, ({ name }: { name: string }) => `Hello, ${name}!`);

    const defs = registry.getDefinitions();
    expect(defs).toHaveLength(1);
    expect(defs[0]).toMatchObject({
      name: 'greet',
      description: 'Say hello',
    });
  });

  it('getNames() returns all registered names', () => {
    registry.register('a', { description: '', parameters: {} }, () => null);
    registry.register('b', { description: '', parameters: {} }, () => null);
    expect(registry.getNames()).toEqual(expect.arrayContaining(['a', 'b']));
  });

  // -------------------------------------------------------------------------
  // execute
  // -------------------------------------------------------------------------

  it('execute() calls the handler and returns output', async () => {
    registry.register('double', {
      description: 'Double a number',
      parameters: { type: 'object', properties: { n: { type: 'number' } } },
    }, ({ n }: { n: number }) => n * 2);

    const call: ToolCall = { id: 'call_1', name: 'double', arguments: '{"n":5}' };
    const result = await registry.execute(call);

    expect(result.success).toBe(true);
    expect(result.output).toBe('10');
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('execute() returns error result for unknown tool', async () => {
    const call: ToolCall = { id: 'call_1', name: 'unknown', arguments: '{}' };
    const result = await registry.execute(call);
    expect(result.success).toBe(false);
    expect(result.error).toContain('not found');
  });

  it('execute() returns error result for invalid JSON', async () => {
    registry.register('noop', { description: '', parameters: {} }, () => null);
    const call: ToolCall = { id: 'call_1', name: 'noop', arguments: 'not-json' };
    const result = await registry.execute(call);
    expect(result.success).toBe(false);
    expect(result.error).toContain('Invalid JSON');
  });

  it('execute() handles async handlers', async () => {
    registry.register('fetch_data', {
      description: 'Fetch data',
      parameters: {},
    }, async () => {
      await new Promise((r) => setTimeout(r, 10));
      return { data: 'fetched' };
    });

    const result = await registry.execute({ id: 'c1', name: 'fetch_data', arguments: '{}' });
    expect(result.success).toBe(true);
    expect(JSON.parse(result.output)).toEqual({ data: 'fetched' });
  });

  it('execute() catches handler errors', async () => {
    registry.register('failing', {
      description: 'Fails',
      parameters: {},
    }, () => { throw new Error('Oops'); });

    const result = await registry.execute({ id: 'c1', name: 'failing', arguments: '{}' });
    expect(result.success).toBe(false);
    expect(result.error).toBe('Oops');
  });

  // -------------------------------------------------------------------------
  // executeAll
  // -------------------------------------------------------------------------

  it('executeAll() runs multiple tools in parallel', async () => {
    registry.register('upper', { description: '', parameters: {} },
      ({ s }: { s: string }) => s.toUpperCase());
    registry.register('lower', { description: '', parameters: {} },
      ({ s }: { s: string }) => s.toLowerCase());

    const results = await registry.executeAll([
      { id: 'c1', name: 'upper', arguments: '{"s":"hello"}' },
      { id: 'c2', name: 'lower', arguments: '{"s":"WORLD"}' },
    ]);

    expect(results).toHaveLength(2);
    expect(results[0]!.output).toBe('"HELLO"');
    expect(results[1]!.output).toBe('"world"');
  });

  // -------------------------------------------------------------------------
  // executeToMessages
  // -------------------------------------------------------------------------

  it('executeToMessages() returns tool result messages', async () => {
    registry.register('ping', { description: '', parameters: {} }, () => 'pong');
    const messages = await registry.executeToMessages([
      { id: 'call_1', name: 'ping', arguments: '{}' },
    ]);
    expect(messages).toHaveLength(1);
    expect(messages[0]!.role).toBe('tool');
    expect(messages[0]!.toolCallId).toBe('call_1');
    expect(messages[0]!.content).toBe('"pong"');
  });
});

// ---------------------------------------------------------------------------
// createTool
// ---------------------------------------------------------------------------

describe('createTool', () => {
  it('returns a ToolConfig', () => {
    const config = createTool({
      name: 'my_tool',
      description: 'Does something',
      parameters: { type: 'object', properties: {} },
    });
    expect(config.name).toBe('my_tool');
    expect(config.description).toBe('Does something');
  });
});

// ---------------------------------------------------------------------------
// runToolLoop
// ---------------------------------------------------------------------------

describe('runToolLoop', () => {
  it('returns immediately when no tool calls', async () => {
    const mockClient = {
      chat: vi.fn(async (_messages: AIMessage[], _options?: ChatOptions): Promise<AIResponse> => ({
        id: 'r1',
        model: 'gpt-4o',
        content: 'No tools needed.',
        usage: { promptTokens: 5, completionTokens: 5, totalTokens: 10 },
        finishReason: 'stop',
      })),
    };

    const registry = new ToolRegistry();
    const { content, iterations } = await runToolLoop(
      mockClient,
      [{ role: 'user', content: 'hello' }],
      registry,
    );

    expect(content).toBe('No tools needed.');
    expect(iterations).toBe(1);
    expect(mockClient.chat).toHaveBeenCalledOnce();
  });

  it('executes tool calls and continues', async () => {
    let callCount = 0;
    const mockClient = {
      chat: vi.fn(async (): Promise<AIResponse> => {
        callCount++;
        if (callCount === 1) {
          return {
            id: 'r1', model: 'gpt-4o', content: '',
            toolCalls: [{ id: 'tc_1', name: 'add', arguments: '{"a":2,"b":3}' }],
            usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
            finishReason: 'tool_calls',
          };
        }
        return {
          id: 'r2', model: 'gpt-4o', content: 'The answer is 5.',
          usage: { promptTokens: 20, completionTokens: 8, totalTokens: 28 },
          finishReason: 'stop',
        };
      }),
    };

    const registry = new ToolRegistry();
    registry.register('add', {
      description: 'Add two numbers',
      parameters: {},
    }, ({ a, b }: { a: number; b: number }) => a + b);

    const { content, iterations, messages } = await runToolLoop(
      mockClient,
      [{ role: 'user', content: 'What is 2+3?' }],
      registry,
    );

    expect(content).toBe('The answer is 5.');
    expect(iterations).toBe(2);
    expect(mockClient.chat).toHaveBeenCalledTimes(2);
    // Messages should include user, assistant (with tool call), tool result, assistant (final)
    expect(messages.some((m) => m.role === 'tool')).toBe(true);
  });

  it('respects maxIterations', async () => {
    const mockClient = {
      chat: vi.fn(async (): Promise<AIResponse> => ({
        id: 'r1', model: 'gpt-4o', content: '',
        toolCalls: [{ id: 'tc_1', name: 'loop', arguments: '{}' }],
        usage: { promptTokens: 5, completionTokens: 5, totalTokens: 10 },
        finishReason: 'tool_calls',
      })),
    };

    const registry = new ToolRegistry();
    registry.register('loop', { description: '', parameters: {} }, () => 'looping');

    const { iterations } = await runToolLoop(
      mockClient,
      [{ role: 'user', content: 'loop' }],
      registry,
      {},
      3,
    );

    expect(iterations).toBe(3);
    expect(mockClient.chat).toHaveBeenCalledTimes(3);
  });
});
