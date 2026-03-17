/**
 * @stardust/ai - Anthropic Provider
 *
 * Implements AIProvider against the Anthropic Messages API.
 * Handles request construction, response parsing, and SSE streaming.
 */

import type { AIProvider } from './provider.js';
import type {
  AIMessage,
  AIResponse,
  EmbeddingResult,
  StreamChunk,
  ChatOptions,
  EmbedOptions,
  ToolCall,
  FinishReason,
  ModelInfo,
  TokenUsage,
} from '../types.js';

// ---------------------------------------------------------------------------
// Model catalogue
// ---------------------------------------------------------------------------

export const ANTHROPIC_MODELS: Record<string, ModelInfo> = {
  'claude-opus-4-5': {
    id: 'claude-opus-4-5',
    provider: 'anthropic',
    contextWindow: 200_000,
    maxOutput: 32_000,
    inputCostPer1k: 0.015,
    outputCostPer1k: 0.075,
  },
  'claude-sonnet-4-20250514': {
    id: 'claude-sonnet-4-20250514',
    provider: 'anthropic',
    contextWindow: 200_000,
    maxOutput: 64_000,
    inputCostPer1k: 0.003,
    outputCostPer1k: 0.015,
  },
  'claude-haiku-4-20250414': {
    id: 'claude-haiku-4-20250414',
    provider: 'anthropic',
    contextWindow: 200_000,
    maxOutput: 8_096,
    inputCostPer1k: 0.00025,
    outputCostPer1k: 0.00125,
  },
  'claude-3-5-sonnet-20241022': {
    id: 'claude-3-5-sonnet-20241022',
    provider: 'anthropic',
    contextWindow: 200_000,
    maxOutput: 8_096,
    inputCostPer1k: 0.003,
    outputCostPer1k: 0.015,
  },
  'claude-3-haiku-20240307': {
    id: 'claude-3-haiku-20240307',
    provider: 'anthropic',
    contextWindow: 200_000,
    maxOutput: 4_096,
    inputCostPer1k: 0.00025,
    outputCostPer1k: 0.00125,
  },
};

// ---------------------------------------------------------------------------
// Anthropic API payload types (internal)
// ---------------------------------------------------------------------------

interface AnthropicTextBlock {
  type: 'text';
  text: string;
}

interface AnthropicImageSource {
  type: 'base64' | 'url';
  media_type?: string;
  data?: string;
  url?: string;
}

interface AnthropicImageBlock {
  type: 'image';
  source: AnthropicImageSource;
}

interface AnthropicToolUseBlock {
  type: 'tool_use';
  id: string;
  name: string;
  input: unknown;
}

interface AnthropicToolResultBlock {
  type: 'tool_result';
  tool_use_id: string;
  content: string | AnthropicTextBlock[];
}

type AnthropicContentBlock =
  | AnthropicTextBlock
  | AnthropicImageBlock
  | AnthropicToolUseBlock
  | AnthropicToolResultBlock;

interface AnthropicMessage {
  role: 'user' | 'assistant';
  content: string | AnthropicContentBlock[];
}

interface AnthropicTool {
  name: string;
  description?: string;
  input_schema: Record<string, unknown>;
}

interface AnthropicRequest {
  model: string;
  messages: AnthropicMessage[];
  max_tokens: number;
  system?: string;
  temperature?: number;
  top_p?: number;
  stop_sequences?: string[];
  stream?: boolean;
  tools?: AnthropicTool[];
  tool_choice?: { type: string; name?: string };
  [key: string]: unknown;
}

interface AnthropicResponse {
  id: string;
  type: 'message';
  role: 'assistant';
  content: AnthropicContentBlock[];
  model: string;
  stop_reason: string | null;
  stop_sequence: string | null;
  usage: { input_tokens: number; output_tokens: number };
}

// SSE event types
interface AnthropicStreamEvent {
  type: string;
  index?: number;
  delta?: {
    type: string;
    text?: string;
    partial_json?: string;
    stop_reason?: string;
  };
  content_block?: AnthropicContentBlock;
  message?: AnthropicResponse;
  usage?: { input_tokens: number; output_tokens: number };
}

// ---------------------------------------------------------------------------
// Provider options
// ---------------------------------------------------------------------------

export interface AnthropicProviderOptions {
  /** Anthropic API key. Defaults to process.env.ANTHROPIC_API_KEY. */
  apiKey?: string;
  /** Base URL override. */
  baseUrl?: string;
  /** Default model. */
  defaultModel?: string;
  /** Request timeout in ms. */
  timeoutMs?: number;
  /** Anthropic API version header. */
  apiVersion?: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildAnthropicMessages(
  messages: AIMessage[],
  systemOverride?: string,
): { messages: AnthropicMessage[]; system: string | undefined } {
  let system: string | undefined = systemOverride;
  const converted: AnthropicMessage[] = [];

  for (const msg of messages) {
    // Extract system messages
    if (msg.role === 'system') {
      const text = typeof msg.content === 'string' ? msg.content : '';
      system = system ? `${system}\n${text}` : text;
      continue;
    }

    const role = msg.role === 'assistant' ? 'assistant' : 'user';

    // Tool result messages
    if (msg.role === 'tool') {
      const block: AnthropicToolResultBlock = {
        type: 'tool_result',
        tool_use_id: msg.toolCallId ?? '',
        content: typeof msg.content === 'string' ? msg.content : '',
      };
      converted.push({ role: 'user', content: [block] });
      continue;
    }

    // Assistant with tool calls
    if (msg.role === 'assistant' && msg.toolCalls && msg.toolCalls.length > 0) {
      const blocks: AnthropicContentBlock[] = [];
      if (typeof msg.content === 'string' && msg.content) {
        blocks.push({ type: 'text', text: msg.content });
      }
      for (const tc of msg.toolCalls) {
        let parsedInput: unknown = {};
        try {
          parsedInput = JSON.parse(tc.arguments);
        } catch {
          parsedInput = {};
        }
        blocks.push({ type: 'tool_use', id: tc.id, name: tc.name, input: parsedInput });
      }
      converted.push({ role: 'assistant', content: blocks });
      continue;
    }

    // Regular text or multimodal
    if (typeof msg.content === 'string') {
      converted.push({ role, content: msg.content });
    } else {
      const blocks: AnthropicContentBlock[] = msg.content.map((part): AnthropicContentBlock => {
        if (part.type === 'text') {
          return { type: 'text', text: part.text };
        }
        // Image part
        const isBase64 = part.url.startsWith('data:');
        if (isBase64) {
          const match = part.url.match(/^data:([^;]+);base64,(.+)$/);
          return {
            type: 'image',
            source: {
              type: 'base64',
              media_type: match?.[1] ?? 'image/jpeg',
              data: match?.[2] ?? '',
            },
          };
        }
        return {
          type: 'image',
          source: { type: 'url', url: part.url },
        };
      });
      converted.push({ role, content: blocks });
    }
  }

  return { messages: converted, system };
}

function buildAnthropicTools(tools: ChatOptions['tools']): AnthropicTool[] | undefined {
  if (!tools || tools.length === 0) return undefined;
  return tools.map((t): AnthropicTool => ({
    name: t.name,
    description: t.description,
    input_schema: t.parameters as Record<string, unknown>,
  }));
}

function mapStopReason(reason: string | null): FinishReason {
  if (!reason) return null;
  switch (reason) {
    case 'end_turn': return 'stop';
    case 'max_tokens': return 'length';
    case 'tool_use': return 'tool_calls';
    case 'stop_sequence': return 'stop';
    default: return 'stop';
  }
}

function extractTextFromBlocks(blocks: AnthropicContentBlock[]): string {
  return blocks
    .filter((b): b is AnthropicTextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('');
}

function extractToolCallsFromBlocks(blocks: AnthropicContentBlock[]): ToolCall[] | undefined {
  const toolCalls = blocks
    .filter((b): b is AnthropicToolUseBlock => b.type === 'tool_use')
    .map((b): ToolCall => ({
      id: b.id,
      name: b.name,
      arguments: JSON.stringify(b.input),
    }));
  return toolCalls.length > 0 ? toolCalls : undefined;
}

// ---------------------------------------------------------------------------
// Anthropic Provider
// ---------------------------------------------------------------------------

export class AnthropicProvider implements AIProvider {
  readonly name = 'anthropic';

  private readonly _apiKey: string;
  private readonly _baseUrl: string;
  private readonly _defaultModel: string;
  private readonly _timeoutMs: number;
  private readonly _apiVersion: string;

  constructor(options: AnthropicProviderOptions = {}) {
    this._apiKey = options.apiKey ?? process.env['ANTHROPIC_API_KEY'] ?? '';
    this._baseUrl = options.baseUrl ?? 'https://api.anthropic.com/v1';
    this._defaultModel = options.defaultModel ?? 'claude-haiku-4-20250414';
    this._timeoutMs = options.timeoutMs ?? 30_000;
    this._apiVersion = options.apiVersion ?? '2023-06-01';
  }

  // -------------------------------------------------------------------------
  // chat
  // -------------------------------------------------------------------------

  async chat(messages: AIMessage[], options: ChatOptions = {}): Promise<AIResponse> {
    const body = this._buildRequestBody(messages, options, false);
    const raw = await this._fetch<AnthropicResponse>('/messages', body);
    return this._parseResponse(raw);
  }

  // -------------------------------------------------------------------------
  // stream
  // -------------------------------------------------------------------------

  async *stream(messages: AIMessage[], options: ChatOptions = {}): AsyncIterableIterator<StreamChunk> {
    const body = this._buildRequestBody(messages, options, true);
    const response = await this._fetchRaw('/messages', body);
    if (!response.body) throw new Error('No response body for streaming');

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    // Track partial tool call JSON accumulation
    const toolCallPartials: Map<number, { id: string; name: string; arguments: string }> = new Map();

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        let eventType = '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;

          if (trimmed.startsWith('event: ')) {
            eventType = trimmed.slice(7).trim();
            continue;
          }

          if (!trimmed.startsWith('data: ')) continue;
          const jsonStr = trimmed.slice(6);

          let event: AnthropicStreamEvent;
          try {
            event = JSON.parse(jsonStr) as AnthropicStreamEvent;
          } catch {
            continue;
          }

          const chunk: StreamChunk = { delta: '' };

          if (eventType === 'content_block_start' && event.content_block) {
            const idx = event.index ?? 0;
            if (event.content_block.type === 'tool_use') {
              const tc = event.content_block as AnthropicToolUseBlock;
              toolCallPartials.set(idx, { id: tc.id, name: tc.name, arguments: '' });
            }
          } else if (eventType === 'content_block_delta' && event.delta) {
            if (event.delta.type === 'text_delta' && event.delta.text) {
              chunk.delta = event.delta.text;
              yield chunk;
            } else if (event.delta.type === 'input_json_delta' && event.delta.partial_json !== undefined) {
              const idx = event.index ?? 0;
              const accum = toolCallPartials.get(idx);
              if (accum) {
                accum.arguments += event.delta.partial_json;
                yield {
                  delta: '',
                  toolCall: {
                    id: accum.id,
                    name: accum.name,
                    arguments: accum.arguments,
                  },
                };
              }
            }
          } else if (eventType === 'message_delta' && event.delta) {
            if (event.delta.stop_reason) {
              yield {
                delta: '',
                finishReason: mapStopReason(event.delta.stop_reason),
              };
            }
          } else if (eventType === 'message_start' && event.message) {
            // Initial usage info (input tokens)
          } else if (eventType === 'message_stop') {
            // Stream complete
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  // -------------------------------------------------------------------------
  // embed (not natively supported by Anthropic — throw descriptive error)
  // -------------------------------------------------------------------------

  async embed(_texts: string[], _options?: EmbedOptions): Promise<EmbeddingResult[]> {
    throw new Error(
      'Anthropic does not provide a native embeddings API. ' +
      'Use OpenAI or a local embedding model instead.',
    );
  }

  // -------------------------------------------------------------------------
  // Internal helpers
  // -------------------------------------------------------------------------

  private _buildRequestBody(
    messages: AIMessage[],
    options: ChatOptions,
    stream: boolean,
  ): AnthropicRequest {
    const { messages: anthropicMessages, system } = buildAnthropicMessages(
      messages,
      options.system,
    );

    const body: AnthropicRequest = {
      model: options.model ?? this._defaultModel,
      messages: anthropicMessages,
      max_tokens: options.maxTokens ?? 1024,
      stream,
    };

    if (system) body.system = system;
    if (options.temperature !== undefined) body.temperature = options.temperature;
    if (options.topP !== undefined) body.top_p = options.topP;
    if (options.stop) {
      body.stop_sequences = Array.isArray(options.stop) ? options.stop : [options.stop];
    }

    const tools = buildAnthropicTools(options.tools);
    if (tools) {
      body.tools = tools;
      if (options.toolChoice) {
        if (options.toolChoice === 'auto') {
          body.tool_choice = { type: 'auto' };
        } else if (options.toolChoice === 'none') {
          body.tool_choice = { type: 'none' };
        } else if (options.toolChoice === 'required') {
          body.tool_choice = { type: 'any' };
        } else if (typeof options.toolChoice === 'object') {
          body.tool_choice = { type: 'tool', name: options.toolChoice.function.name };
        }
      }
    }

    if (options.extra) {
      Object.assign(body, options.extra);
    }

    return body;
  }

  private _parseResponse(raw: AnthropicResponse): AIResponse {
    return {
      id: raw.id,
      model: raw.model,
      content: extractTextFromBlocks(raw.content),
      toolCalls: extractToolCallsFromBlocks(raw.content),
      usage: {
        promptTokens: raw.usage.input_tokens,
        completionTokens: raw.usage.output_tokens,
        totalTokens: raw.usage.input_tokens + raw.usage.output_tokens,
      },
      finishReason: mapStopReason(raw.stop_reason),
    };
  }

  private _headers(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      'x-api-key': this._apiKey,
      'anthropic-version': this._apiVersion,
    };
  }

  private async _fetch<T>(path: string, body: unknown): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this._timeoutMs);

    try {
      const response = await fetch(`${this._baseUrl}${path}`, {
        method: 'POST',
        headers: this._headers(),
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(`Anthropic API error ${response.status}: ${text}`);
      }

      return response.json() as Promise<T>;
    } finally {
      clearTimeout(timer);
    }
  }

  private async _fetchRaw(path: string, body: unknown): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this._timeoutMs * 5);

    const response = await fetch(`${this._baseUrl}${path}`, {
      method: 'POST',
      headers: this._headers(),
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    clearTimeout(timer);

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Anthropic API error ${response.status}: ${text}`);
    }

    return response;
  }
}

// ---------------------------------------------------------------------------
// MockAnthropicProvider
// ---------------------------------------------------------------------------

export interface MockAnthropicOptions {
  content?: string;
  toolCalls?: ToolCall[];
  finishReason?: FinishReason;
  usage?: TokenUsage;
  model?: string;
  delayMs?: number;
  error?: Error;
}

/**
 * A mock Anthropic provider for use in tests.
 * Returns configurable responses without making HTTP requests.
 */
export class MockAnthropicProvider implements AIProvider {
  readonly name = 'anthropic';

  private _options: MockAnthropicOptions;
  readonly calls: Array<{ messages: AIMessage[]; options?: ChatOptions }> = [];

  constructor(options: MockAnthropicOptions = {}) {
    this._options = options;
  }

  configure(options: MockAnthropicOptions): void {
    this._options = { ...this._options, ...options };
  }

  async chat(messages: AIMessage[], options?: ChatOptions): Promise<AIResponse> {
    this.calls.push({ messages, options });
    if (this._options.delayMs) {
      await new Promise((r) => setTimeout(r, this._options.delayMs));
    }
    if (this._options.error) throw this._options.error;

    return {
      id: `mock-anthropic-${Date.now()}`,
      model: this._options.model ?? 'claude-haiku-4-20250414',
      content: this._options.content ?? 'Mock Anthropic response',
      toolCalls: this._options.toolCalls,
      usage: this._options.usage ?? { promptTokens: 12, completionTokens: 6, totalTokens: 18 },
      finishReason: this._options.finishReason ?? 'stop',
    };
  }

  async *stream(messages: AIMessage[], options?: ChatOptions): AsyncIterableIterator<StreamChunk> {
    this.calls.push({ messages, options });
    if (this._options.delayMs) {
      await new Promise((r) => setTimeout(r, this._options.delayMs));
    }
    if (this._options.error) throw this._options.error;

    const content = this._options.content ?? 'Mock Anthropic response';
    const chars = content.split('');

    for (let i = 0; i < chars.length; i++) {
      const isLast = i === chars.length - 1;
      yield {
        delta: chars[i]!,
        finishReason: isLast ? (this._options.finishReason ?? 'stop') : undefined,
        usage: isLast
          ? (this._options.usage ?? { promptTokens: 12, completionTokens: 6, totalTokens: 18 })
          : undefined,
      };
    }
  }

  async embed(_texts: string[], _options?: EmbedOptions): Promise<EmbeddingResult[]> {
    throw new Error('Anthropic does not provide a native embeddings API.');
  }
}
