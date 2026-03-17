/**
 * @stardust/ai - Tool Registry and Execution
 *
 * Manages tool definitions, handler registration, and automatic
 * tool-call loop execution.
 */

import type { ToolDefinition, ToolCall, AIMessage, ChatOptions } from './types.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Typed handler function for a registered tool. */
export type ToolHandler<TInput = unknown, TOutput = unknown> = (
  input: TInput,
) => TOutput | Promise<TOutput>;

/** Configuration for creating a tool. */
export interface ToolConfig<TInput = unknown> {
  /** Tool name (snake_case recommended, must be unique). */
  name: string;
  /** Human-readable description of what the tool does. */
  description: string;
  /** JSON Schema for the tool's input parameters. */
  parameters: ToolDefinition['parameters'];
  /** Optional default values for parameters. */
  defaults?: Partial<TInput>;
}

/** A complete registered tool entry. */
export interface RegisteredTool<TInput = unknown, TOutput = unknown> {
  config: ToolConfig<TInput>;
  handler: ToolHandler<TInput, TOutput>;
}

/** Result of executing a tool call. */
export interface ToolResult {
  /** The tool call that triggered this execution. */
  toolCall: ToolCall;
  /** Serialized output from the handler. */
  output: string;
  /** Whether the execution succeeded. */
  success: boolean;
  /** Error message if execution failed. */
  error?: string;
  /** Duration of execution in ms. */
  durationMs: number;
}

/** Client interface needed for the tool loop (subset of AIClient). */
export interface ToolLoopClient {
  chat(messages: AIMessage[], options?: ChatOptions): Promise<{
    content: string;
    toolCalls?: ToolCall[];
    finishReason: string | null;
  }>;
}

// ---------------------------------------------------------------------------
// ToolRegistry
// ---------------------------------------------------------------------------

/**
 * Registry for AI tool definitions and their handler functions.
 *
 * @example
 * ```ts
 * const registry = new ToolRegistry();
 *
 * registry.register('get_weather', {
 *   name: 'get_weather',
 *   description: 'Get current weather for a city.',
 *   parameters: {
 *     type: 'object',
 *     properties: {
 *       city: { type: 'string', description: 'City name' },
 *     },
 *     required: ['city'],
 *   },
 * }, async ({ city }) => {
 *   return { temperature: 22, condition: 'sunny', city };
 * });
 * ```
 */
export class ToolRegistry {
  private readonly _tools = new Map<string, RegisteredTool>();

  // -------------------------------------------------------------------------
  // Registration
  // -------------------------------------------------------------------------

  /**
   * Register a tool with its handler.
   *
   * @param name    - Unique tool name.
   * @param config  - Tool configuration (description + parameters schema).
   * @param handler - Async function to execute when the tool is called.
   */
  register<TInput = unknown, TOutput = unknown>(
    name: string,
    config: Omit<ToolConfig<TInput>, 'name'>,
    handler: ToolHandler<TInput, TOutput>,
  ): this {
    this._tools.set(name, {
      config: { name, ...config } as ToolConfig,
      handler: handler as ToolHandler,
    });
    return this;
  }

  /**
   * Register a pre-built tool object.
   */
  registerTool<TInput = unknown, TOutput = unknown>(
    config: ToolConfig<TInput>,
    handler: ToolHandler<TInput, TOutput>,
  ): this {
    this._tools.set(config.name, {
      config: config as ToolConfig,
      handler: handler as ToolHandler,
    });
    return this;
  }

  /**
   * Unregister a tool by name.
   */
  unregister(name: string): boolean {
    return this._tools.delete(name);
  }

  /**
   * Check if a tool is registered.
   */
  has(name: string): boolean {
    return this._tools.has(name);
  }

  // -------------------------------------------------------------------------
  // Introspection
  // -------------------------------------------------------------------------

  /**
   * Get tool definitions suitable for passing to the AI client.
   */
  getDefinitions(): ToolDefinition[] {
    return Array.from(this._tools.values()).map((t): ToolDefinition => ({
      name: t.config.name,
      description: t.config.description,
      parameters: t.config.parameters,
    }));
  }

  /**
   * Get all registered tool names.
   */
  getNames(): string[] {
    return Array.from(this._tools.keys());
  }

  /**
   * Get the count of registered tools.
   */
  get size(): number {
    return this._tools.size;
  }

  // -------------------------------------------------------------------------
  // Execution
  // -------------------------------------------------------------------------

  /**
   * Execute a single tool call.
   *
   * @param toolCall - The tool call from the AI response.
   * @returns A ToolResult with the serialized output or error.
   */
  async execute(toolCall: ToolCall): Promise<ToolResult> {
    const start = Date.now();
    const registered = this._tools.get(toolCall.name);

    if (!registered) {
      return {
        toolCall,
        output: JSON.stringify({ error: `Tool '${toolCall.name}' not found` }),
        success: false,
        error: `Tool '${toolCall.name}' not found`,
        durationMs: Date.now() - start,
      };
    }

    let input: unknown;
    try {
      input = JSON.parse(toolCall.arguments);
    } catch {
      return {
        toolCall,
        output: JSON.stringify({ error: 'Invalid JSON in tool call arguments' }),
        success: false,
        error: 'Invalid JSON in tool call arguments',
        durationMs: Date.now() - start,
      };
    }

    try {
      const result = await registered.handler(input);
      const output = typeof result === 'string' ? result : JSON.stringify(result);
      return {
        toolCall,
        output,
        success: true,
        durationMs: Date.now() - start,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        toolCall,
        output: JSON.stringify({ error: message }),
        success: false,
        error: message,
        durationMs: Date.now() - start,
      };
    }
  }

  /**
   * Execute multiple tool calls in parallel.
   *
   * @param toolCalls - Array of tool calls to execute.
   * @returns Array of ToolResults in the same order.
   */
  async executeAll(toolCalls: ToolCall[]): Promise<ToolResult[]> {
    return Promise.all(toolCalls.map((tc) => this.execute(tc)));
  }

  /**
   * Execute tool calls and convert results into AIMessages for continuation.
   *
   * @param toolCalls - The tool calls to execute.
   * @returns Array of tool result messages to append to the conversation.
   */
  async executeToMessages(toolCalls: ToolCall[]): Promise<AIMessage[]> {
    const results = await this.executeAll(toolCalls);
    return results.map((result): AIMessage => ({
      role: 'tool',
      content: result.output,
      toolCallId: result.toolCall.id,
    }));
  }
}

// ---------------------------------------------------------------------------
// createTool factory
// ---------------------------------------------------------------------------

/**
 * Factory function to create a tool configuration.
 * Does not register the tool — call `registry.registerTool()` to register.
 *
 * @example
 * ```ts
 * const weatherTool = createTool({
 *   name: 'get_weather',
 *   description: 'Get weather for a city',
 *   parameters: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] },
 * });
 * ```
 */
export function createTool<TInput = unknown>(
  config: ToolConfig<TInput>,
): ToolConfig<TInput> {
  return config;
}

// ---------------------------------------------------------------------------
// runToolLoop
// ---------------------------------------------------------------------------

/**
 * Automatically run a tool-calling loop until the AI stops requesting tools
 * or the maximum iteration count is reached.
 *
 * @param client        - AI client with a `chat` method.
 * @param messages      - Initial conversation messages.
 * @param registry      - Registry of available tools.
 * @param options       - Chat options (the `tools` field is populated automatically).
 * @param maxIterations - Maximum number of tool-call rounds (default: 10).
 * @returns Final messages array and the last AI response content.
 *
 * @example
 * ```ts
 * const { messages, content } = await runToolLoop(client, [
 *   { role: 'user', content: 'What is the weather in London?' }
 * ], registry);
 * ```
 */
export async function runToolLoop(
  client: ToolLoopClient,
  messages: AIMessage[],
  registry: ToolRegistry,
  options: ChatOptions = {},
  maxIterations = 10,
): Promise<{ messages: AIMessage[]; content: string; iterations: number }> {
  const conversation = [...messages];
  const definitions = registry.getDefinitions();
  let iterations = 0;
  let lastContent = '';

  while (iterations < maxIterations) {
    iterations++;

    const response = await client.chat(conversation, {
      ...options,
      tools: definitions,
    });

    lastContent = response.content;

    // Build assistant message
    const assistantMsg: AIMessage = {
      role: 'assistant',
      content: response.content,
      toolCalls: response.toolCalls,
    };
    conversation.push(assistantMsg);

    // If no tool calls, we're done
    if (!response.toolCalls || response.toolCalls.length === 0) {
      break;
    }

    // Execute tools and append results
    const toolMessages = await registry.executeToMessages(response.toolCalls);
    conversation.push(...toolMessages);

    // If finish reason isn't tool_calls, stop
    if (response.finishReason !== 'tool_calls') {
      break;
    }
  }

  return { messages: conversation, content: lastContent, iterations };
}
