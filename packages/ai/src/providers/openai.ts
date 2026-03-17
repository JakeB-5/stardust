/**
 * @stardust/ai - OpenAI Provider
 *
 * Implements AIProvider against the OpenAI Chat Completions API.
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

export const OPENAI_MODELS: Record<string, ModelInfo> = {
  'gpt-4o': {
    id: 'gpt-4o',
    provider: 'openai',
    contextWindow: 128_000,
    maxOutput: 16_384,
    inputCostPer1k: 0.005,
    outputCostPer1k: 0.015,
  },
  'gpt-4o-mini': {
    id: 'gpt-4o-mini',
    provider: 'openai',
    contextWindow: 128_000,
    maxOutput: 16_384,
    inputCostPer1k: 0.00015,
    outputCostPer1k: 0.0006,
  },
  'gpt-4-turbo': {
    id: 'gpt-4-turbo',
    provider: 'openai',
    contextWindow: 128_000,
    maxOutput: 4_096,
    inputCostPer1k: 0.01,
    outputCostPer1k: 0.03,
  },
  'gpt-3.5-turbo': {
    id: 'gpt-3.5-turbo',
    provider: 'openai',
    contextWindow: 16_385,
    maxOutput: 4_096,
    inputCostPer1k: 0.0005,
    outputCostPer1k: 0.0015,
  },
  'text-embedding-3-small': {
    id: 'text-embedding-3-small',
    provider: 'openai',
    contextWindow: 8_191,
    maxOutput: 0,
    inputCostPer1k: 0.00002,
    outputCostPer1k: 0,
  },
  'text-embedding-3-large': {
    id: 'text-embedding-3-large',
    provider: 'openai',
    contextWindow: 8_191,
    maxOutput: 0,
    inputCostPer1k: 0.00013,
    outputCostPer1k: 0,
  },
};

// ---------------------------------------------------------------------------
// OpenAI API payload types (internal)
// ---------------------------------------------------------------------------

interface OpenAIContentPart {
  type: 'text' | 'image_url';
  text?: string;
  image_url?: { url: string; detail?: string };
}

interface OpenAIMessage {
  role: string;
  content: string | OpenAIContentPart[];
  name?: string;
  tool_call_id?: string;
  tool_calls?: OpenAIToolCall[];
}

interface OpenAIToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

interface OpenAIFunction {
  name: string;
  description?: string;
  parameters: Record<string, unknown>;
}

interface OpenAITool {
  type: 'function';
  function: OpenAIFunction;
}

interface OpenAIRequest {
  model: string;
  messages: OpenAIMessage[];
  max_tokens?: number;
  temperature?: number;
  top_p?: number;
  frequency_penalty?: number;
  presence_penalty?: number;
  stop?: string | string[];
  stream?: boolean;
  tools?: OpenAITool[];
  tool_choice?: unknown;
  [key: string]: unknown;
}

interface OpenAIChoice {
  index: number;
  message: {
    role: string;
    content: string | null;
    tool_calls?: OpenAIToolCall[];
  };
  finish_reason: string | null;
}

interface OpenAIResponse {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: OpenAIChoice[];
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

interface OpenAIStreamDelta {
  content?: string;
  tool_calls?: Array<{
    index: number;
    id?: string;
    type?: string;
    function?: { name?: string; arguments?: string };
  }>;
}

interface OpenAIStreamChoice {
  index: number;
  delta: OpenAIStreamDelta;
  finish_reason: string | null;
}

interface OpenAIStreamChunk {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: OpenAIStreamChoice[];
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

interface OpenAIEmbeddingResponse {
  object: string;
  data: Array<{ object: string; embedding: number[]; index: number }>;
  model: string;
  usage: { prompt_tokens: number; total_tokens: number };
}

// ---------------------------------------------------------------------------
// OpenAI Provider options
// ---------------------------------------------------------------------------

export interface OpenAIProviderOptions {
  /** OpenAI API key. Defaults to process.env.OPENAI_API_KEY. */
  apiKey?: string;
  /** Base URL override (useful for Azure or proxies). */
  baseUrl?: string;
  /** Default model to use. */
  defaultModel?: string;
  /** Default embedding model. */
  defaultEmbeddingModel?: string;
  /** Request timeout in ms. */
  timeoutMs?: number;
  /** Organization ID. */
  organization?: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function mapRole(role: string): string {
  return role; // OpenAI uses the same role names
}

function buildMessages(messages: AIMessage[]): OpenAIMessage[] {
  return messages.map((msg): OpenAIMessage => {
    const base: OpenAIMessage = { role: mapRole(msg.role) };

    if (msg.name) base.name = msg.name;
    if (msg.toolCallId) base.tool_call_id = msg.toolCallId;

    if (typeof msg.content === 'string') {
      base.content = msg.content;
    } else {
      base.content = msg.content.map((part): OpenAIContentPart => {
        if (part.type === 'text') {
          return { type: 'text', text: part.text };
        }
        return {
          type: 'image_url',
          image_url: { url: part.url, detail: part.detail },
        };
      });
    }

    if (msg.toolCalls) {
      base.tool_calls = msg.toolCalls.map((tc): OpenAIToolCall => ({
        id: tc.id,
        type: 'function',
        function: { name: tc.name, arguments: tc.arguments },
      }));
    }

    return base;
  });
}

function buildTools(tools: ChatOptions['tools']): OpenAITool[] | undefined {
  if (!tools || tools.length === 0) return undefined;
  return tools.map((t): OpenAITool => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters as Record<string, unknown>,
    },
  }));
}

function mapFinishReason(reason: string | null): FinishReason {
  if (!reason) return null;
  switch (reason) {
    case 'stop': return 'stop';
    case 'length': return 'length';
    case 'tool_calls': return 'tool_calls';
    case 'content_filter': return 'content_filter';
    default: return 'stop';
  }
}

function parseToolCalls(raw: OpenAIToolCall[] | undefined): ToolCall[] | undefined {
  if (!raw || raw.length === 0) return undefined;
  return raw.map((tc): ToolCall => ({
    id: tc.id,
    name: tc.function.name,
    arguments: tc.function.arguments,
  }));
}

// ---------------------------------------------------------------------------
// OpenAI Provider
// ---------------------------------------------------------------------------

export class OpenAIProvider implements AIProvider {
  readonly name = 'openai';

  private readonly _apiKey: string;
  private readonly _baseUrl: string;
  private readonly _defaultModel: string;
  private readonly _defaultEmbeddingModel: string;
  private readonly _timeoutMs: number;
  private readonly _organization?: string;

  constructor(options: OpenAIProviderOptions = {}) {
    this._apiKey = options.apiKey ?? process.env['OPENAI_API_KEY'] ?? '';
    this._baseUrl = options.baseUrl ?? 'https://api.openai.com/v1';
    this._defaultModel = options.defaultModel ?? 'gpt-4o-mini';
    this._defaultEmbeddingModel = options.defaultEmbeddingModel ?? 'text-embedding-3-small';
    this._timeoutMs = options.timeoutMs ?? 30_000;
    this._organization = options.organization;
  }

  // -------------------------------------------------------------------------
  // chat
  // -------------------------------------------------------------------------

  async chat(messages: AIMessage[], options: ChatOptions = {}): Promise<AIResponse> {
    const body = this._buildChatBody(messages, options, false);
    const raw = await this._fetch<OpenAIResponse>('/chat/completions', body);
    return this._parseResponse(raw);
  }

  // -------------------------------------------------------------------------
  // stream
  // -------------------------------------------------------------------------

  async *stream(messages: AIMessage[], options: ChatOptions = {}): AsyncIterableIterator<StreamChunk> {
    const body = this._buildChatBody(messages, options, true);

    const response = await this._fetchRaw('/chat/completions', body);
    if (!response.body) throw new Error('No response body for streaming');

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    // Track partial tool call accumulation across chunks
    const toolCallAccum: Map<number, { id: string; name: string; arguments: string }> = new Map();

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || trimmed === 'data: [DONE]') continue;
          if (!trimmed.startsWith('data: ')) continue;

          const jsonStr = trimmed.slice(6);
          let chunk: OpenAIStreamChunk;
          try {
            chunk = JSON.parse(jsonStr) as OpenAIStreamChunk;
          } catch {
            continue;
          }

          const choice = chunk.choices[0];
          if (!choice) continue;

          const result: StreamChunk = { delta: '' };

          if (choice.delta.content) {
            result.delta = choice.delta.content;
          }

          if (choice.delta.tool_calls) {
            for (const tcDelta of choice.delta.tool_calls) {
              const idx = tcDelta.index;
              if (!toolCallAccum.has(idx)) {
                toolCallAccum.set(idx, { id: tcDelta.id ?? '', name: '', arguments: '' });
              }
              const accum = toolCallAccum.get(idx)!;
              if (tcDelta.id) accum.id = tcDelta.id;
              if (tcDelta.function?.name) accum.name += tcDelta.function.name;
              if (tcDelta.function?.arguments) accum.arguments += tcDelta.function.arguments;

              result.toolCall = {
                id: accum.id,
                name: accum.name,
                arguments: accum.arguments,
              };
            }
          }

          if (choice.finish_reason) {
            result.finishReason = mapFinishReason(choice.finish_reason);
          }

          if (chunk.usage) {
            result.usage = {
              promptTokens: chunk.usage.prompt_tokens,
              completionTokens: chunk.usage.completion_tokens,
              totalTokens: chunk.usage.total_tokens,
            };
          }

          yield result;
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  // -------------------------------------------------------------------------
  // embed
  // -------------------------------------------------------------------------

  async embed(texts: string[], options: EmbedOptions = {}): Promise<EmbeddingResult[]> {
    const body = {
      model: options.model ?? this._defaultEmbeddingModel,
      input: texts,
      ...(options.extra ?? {}),
    };

    const raw = await this._fetch<OpenAIEmbeddingResponse>('/embeddings', body);
    return raw.data.map((item, i): EmbeddingResult => ({
      embedding: item.embedding,
      index: item.index,
      text: texts[i],
    }));
  }

  // -------------------------------------------------------------------------
  // Internal helpers
  // -------------------------------------------------------------------------

  private _buildChatBody(
    messages: AIMessage[],
    options: ChatOptions,
    stream: boolean,
  ): OpenAIRequest {
    const body: OpenAIRequest = {
      model: options.model ?? this._defaultModel,
      messages: buildMessages(messages),
      stream,
    };

    if (options.maxTokens !== undefined) body.max_tokens = options.maxTokens;
    if (options.temperature !== undefined) body.temperature = options.temperature;
    if (options.topP !== undefined) body.top_p = options.topP;
    if (options.frequencyPenalty !== undefined) body.frequency_penalty = options.frequencyPenalty;
    if (options.presencePenalty !== undefined) body.presence_penalty = options.presencePenalty;
    if (options.stop !== undefined) body.stop = options.stop;

    const tools = buildTools(options.tools);
    if (tools) {
      body.tools = tools;
      if (options.toolChoice !== undefined) {
        body.tool_choice = options.toolChoice;
      }
    }

    if (options.extra) {
      Object.assign(body, options.extra);
    }

    return body;
  }

  private _parseResponse(raw: OpenAIResponse): AIResponse {
    const choice = raw.choices[0];
    if (!choice) throw new Error('No choices in OpenAI response');

    return {
      id: raw.id,
      model: raw.model,
      content: choice.message.content ?? '',
      toolCalls: parseToolCalls(choice.message.tool_calls),
      usage: {
        promptTokens: raw.usage.prompt_tokens,
        completionTokens: raw.usage.completion_tokens,
        totalTokens: raw.usage.total_tokens,
      },
      finishReason: mapFinishReason(choice.finish_reason),
    };
  }

  private _headers(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${this._apiKey}`,
    };
    if (this._organization) {
      headers['OpenAI-Organization'] = this._organization;
    }
    return headers;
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
        throw new Error(`OpenAI API error ${response.status}: ${text}`);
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
      throw new Error(`OpenAI API error ${response.status}: ${text}`);
    }

    return response;
  }
}

// ---------------------------------------------------------------------------
// MockOpenAIProvider
// ---------------------------------------------------------------------------

export interface MockOpenAIOptions {
  /** Response content to return. */
  content?: string;
  /** Simulated tool calls. */
  toolCalls?: ToolCall[];
  /** Simulated finish reason. */
  finishReason?: FinishReason;
  /** Simulated usage stats. */
  usage?: TokenUsage;
  /** Model name to echo back. */
  model?: string;
  /** Artificial delay in ms. */
  delayMs?: number;
  /** Error to throw instead of returning a response. */
  error?: Error;
}

/**
 * A mock OpenAI provider for use in tests.
 * Returns configurable responses without making HTTP requests.
 */
export class MockOpenAIProvider implements AIProvider {
  readonly name = 'openai';

  private _options: MockOpenAIOptions;
  readonly calls: Array<{ messages: AIMessage[]; options?: ChatOptions }> = [];

  constructor(options: MockOpenAIOptions = {}) {
    this._options = options;
  }

  /** Update the mock options at any time. */
  configure(options: MockOpenAIOptions): void {
    this._options = { ...this._options, ...options };
  }

  async chat(messages: AIMessage[], options?: ChatOptions): Promise<AIResponse> {
    this.calls.push({ messages, options });
    if (this._options.delayMs) {
      await new Promise((r) => setTimeout(r, this._options.delayMs));
    }
    if (this._options.error) throw this._options.error;

    return {
      id: `mock-${Date.now()}`,
      model: this._options.model ?? 'gpt-4o-mini',
      content: this._options.content ?? 'Mock response',
      toolCalls: this._options.toolCalls,
      usage: this._options.usage ?? { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
      finishReason: this._options.finishReason ?? 'stop',
    };
  }

  async *stream(messages: AIMessage[], options?: ChatOptions): AsyncIterableIterator<StreamChunk> {
    this.calls.push({ messages, options });
    if (this._options.delayMs) {
      await new Promise((r) => setTimeout(r, this._options.delayMs));
    }
    if (this._options.error) throw this._options.error;

    const content = this._options.content ?? 'Mock response';
    const words = content.split(' ');

    for (let i = 0; i < words.length; i++) {
      const isLast = i === words.length - 1;
      yield {
        delta: i === 0 ? words[i]! : ` ${words[i]}`,
        finishReason: isLast ? (this._options.finishReason ?? 'stop') : undefined,
        usage: isLast
          ? (this._options.usage ?? { promptTokens: 10, completionTokens: 5, totalTokens: 15 })
          : undefined,
      };
    }
  }

  async embed(texts: string[], _options?: EmbedOptions): Promise<EmbeddingResult[]> {
    return texts.map((text, index) => ({
      embedding: Array.from({ length: 1536 }, () => Math.random()),
      index,
      text,
    }));
  }
}
