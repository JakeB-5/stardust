/**
 * @stardust/ai - AIClient
 *
 * Main entry point for interacting with AI providers.
 * Wraps a provider with middleware, event emission, retry logic,
 * and token usage tracking.
 */

import type { AIProvider } from './providers/provider.js';
import type {
  AIMessage,
  AIResponse,
  ChatOptions,
  EmbedOptions,
  EmbeddingResult,
  StreamChunk,
  AIClientOptions,
  TokenUsage,
} from './types.js';
import { TypedEventEmitter } from '@stardust/events';
import { createLogger } from '@stardust/logging';
import { withRetry } from './retry.js';
import { UsageTracker } from './cost.js';
import { collectStream } from './streaming.js';

// ---------------------------------------------------------------------------
// Event map
// ---------------------------------------------------------------------------

/** Events emitted by AIClient. */
export interface AIClientEvents {
  /** Fired before sending a chat/completion request. */
  'request': {
    id: string;
    messages: AIMessage[];
    options?: ChatOptions;
  };
  /** Fired when a response is received. */
  'response': {
    id: string;
    response: AIResponse;
    durationMs: number;
  };
  /** Fired when a streaming chunk arrives. */
  'stream:chunk': {
    id: string;
    chunk: StreamChunk;
  };
  /** Fired when streaming completes. */
  'stream:end': {
    id: string;
    response: AIResponse;
    durationMs: number;
  };
  /** Fired on any error. */
  'error': {
    id: string;
    error: unknown;
  };
  /** Fired when a request is retried. */
  'retry': {
    id: string;
    attempt: number;
    delayMs: number;
    error: unknown;
  };
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

/** Context available to middleware functions. */
export interface MiddlewareContext {
  /** Unique request ID. */
  id: string;
  /** Messages for this request. */
  messages: AIMessage[];
  /** Request options. */
  options?: ChatOptions;
  /** Provider being used. */
  providerName: string;
}

/** A middleware function that can transform requests or intercept responses. */
export type AIMiddleware = (
  ctx: MiddlewareContext,
  next: () => Promise<AIResponse>,
) => Promise<AIResponse>;

// ---------------------------------------------------------------------------
// AIClient
// ---------------------------------------------------------------------------

let _requestCounter = 0;

function generateRequestId(): string {
  _requestCounter++;
  return `req_${Date.now()}_${_requestCounter.toString(36)}`;
}

/**
 * Main AI client. Wraps a provider with middleware, events, retries,
 * and usage tracking.
 *
 * @example
 * ```ts
 * const client = new AIClient(new OpenAIProvider({ apiKey: '...' }), {
 *   defaultModel: 'gpt-4o-mini',
 *   maxRetries: 3,
 *   logging: true,
 * });
 *
 * const response = await client.chat([
 *   { role: 'user', content: 'Hello!' }
 * ]);
 * console.log(response.content);
 * ```
 */
export class AIClient {
  private readonly _provider: AIProvider;
  private readonly _options: Required<AIClientOptions>;
  private readonly _emitter: TypedEventEmitter<AIClientEvents>;
  private readonly _middleware: AIMiddleware[] = [];
  private readonly _usageTracker: UsageTracker;
  private readonly _logger = createLogger({ name: '@stardust/ai' });

  constructor(provider: AIProvider, options: AIClientOptions = {}) {
    this._provider = provider;
    this._options = {
      defaultModel: options.defaultModel ?? '',
      defaultMaxTokens: options.defaultMaxTokens ?? 1024,
      defaultTemperature: options.defaultTemperature ?? 1,
      logging: options.logging ?? false,
      maxRetries: options.maxRetries ?? 2,
      timeoutMs: options.timeoutMs ?? 30_000,
    };
    this._emitter = new TypedEventEmitter<AIClientEvents>();
    this._emitter.setMaxListeners(50);
    this._usageTracker = new UsageTracker();
  }

  // -------------------------------------------------------------------------
  // Event emitter delegation
  // -------------------------------------------------------------------------

  on<K extends keyof AIClientEvents & string>(
    event: K,
    handler: (data: AIClientEvents[K]) => void,
  ): this {
    this._emitter.on(event, handler);
    return this;
  }

  off<K extends keyof AIClientEvents & string>(
    event: K,
    handler: (data: AIClientEvents[K]) => void,
  ): this {
    this._emitter.off(event, handler);
    return this;
  }

  once<K extends keyof AIClientEvents & string>(
    event: K,
    handler: (data: AIClientEvents[K]) => void,
  ): this {
    this._emitter.once(event, handler);
    return this;
  }

  // -------------------------------------------------------------------------
  // Middleware
  // -------------------------------------------------------------------------

  /**
   * Add a middleware function. Middleware is applied in registration order.
   */
  use(middleware: AIMiddleware): this {
    this._middleware.push(middleware);
    return this;
  }

  // -------------------------------------------------------------------------
  // chat
  // -------------------------------------------------------------------------

  /**
   * Send a chat completion request.
   *
   * @param messages - Conversation history.
   * @param options  - Per-request overrides.
   */
  async chat(messages: AIMessage[], options?: ChatOptions): Promise<AIResponse> {
    const id = generateRequestId();
    const resolvedOptions = this._resolveOptions(options);
    const start = Date.now();

    if (this._options.logging) {
      this._logger.info('AI chat request', {
        id,
        provider: this._provider.name,
        model: resolvedOptions.model ?? 'default',
        messageCount: messages.length,
      });
    }

    this._emitter.emit('request', { id, messages, options: resolvedOptions });

    try {
      const response = await this._runWithMiddleware(id, messages, resolvedOptions, () =>
        withRetry(
          () => this._provider.chat(messages, resolvedOptions),
          {
            maxAttempts: this._options.maxRetries + 1,
            onRetry: (ctx) => {
              this._emitter.emit('retry', {
                id,
                attempt: ctx.attempt,
                delayMs: ctx.delayMs,
                error: ctx.error,
              });
            },
          },
        ),
      );

      const durationMs = Date.now() - start;

      this._trackUsage(response.model, response.usage);

      if (this._options.logging) {
        this._logger.info('AI chat response', {
          id,
          model: response.model,
          promptTokens: response.usage.promptTokens,
          completionTokens: response.usage.completionTokens,
          durationMs,
        });
      }

      this._emitter.emit('response', { id, response, durationMs });
      return response;
    } catch (error) {
      this._emitter.emit('error', { id, error });
      if (this._options.logging) {
        this._logger.error('AI chat error', {
          id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      throw error;
    }
  }

  // -------------------------------------------------------------------------
  // complete
  // -------------------------------------------------------------------------

  /**
   * Simple text completion — wraps chat() with a single user message.
   *
   * @param prompt  - Text prompt.
   * @param options - Per-request overrides.
   * @returns The generated text content.
   */
  async complete(prompt: string, options?: ChatOptions): Promise<string> {
    const response = await this.chat([{ role: 'user', content: prompt }], options);
    return response.content;
  }

  // -------------------------------------------------------------------------
  // embed
  // -------------------------------------------------------------------------

  /**
   * Generate embeddings for one or more texts.
   *
   * @param texts   - Input strings.
   * @param options - Per-request overrides.
   */
  async embed(texts: string[], options?: EmbedOptions): Promise<EmbeddingResult[]> {
    const id = generateRequestId();
    const start = Date.now();

    if (this._options.logging) {
      this._logger.info('AI embed request', { id, count: texts.length });
    }

    try {
      const results = await withRetry(
        () => this._provider.embed(texts, options),
        { maxAttempts: this._options.maxRetries + 1 },
      );

      const durationMs = Date.now() - start;

      if (this._options.logging) {
        this._logger.info('AI embed response', {
          id,
          count: results.length,
          durationMs,
        });
      }

      return results;
    } catch (error) {
      this._emitter.emit('error', { id, error });
      throw error;
    }
  }

  // -------------------------------------------------------------------------
  // stream
  // -------------------------------------------------------------------------

  /**
   * Stream a chat completion, yielding chunks as they arrive.
   *
   * @param messages - Conversation history.
   * @param options  - Per-request overrides.
   * @returns An AsyncIterableIterator of StreamChunks.
   */
  async *stream(
    messages: AIMessage[],
    options?: ChatOptions,
  ): AsyncIterableIterator<StreamChunk> {
    const id = generateRequestId();
    const resolvedOptions = this._resolveOptions(options);
    const start = Date.now();

    if (this._options.logging) {
      this._logger.info('AI stream request', {
        id,
        provider: this._provider.name,
        model: resolvedOptions.model ?? 'default',
        messageCount: messages.length,
      });
    }

    this._emitter.emit('request', { id, messages, options: resolvedOptions });

    try {
      const providerStream = this._provider.stream(messages, resolvedOptions);
      let fullContent = '';
      let lastChunk: StreamChunk | undefined;

      for await (const chunk of providerStream) {
        fullContent += chunk.delta;
        lastChunk = chunk;

        this._emitter.emit('stream:chunk', { id, chunk });
        yield chunk;
      }

      const durationMs = Date.now() - start;
      const finalResponse: AIResponse = {
        id,
        model: resolvedOptions.model ?? 'unknown',
        content: fullContent,
        usage: lastChunk?.usage ?? { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
        finishReason: lastChunk?.finishReason ?? 'stop',
      };

      if (lastChunk?.usage) {
        this._trackUsage(finalResponse.model, lastChunk.usage);
      }

      if (this._options.logging) {
        this._logger.info('AI stream complete', { id, durationMs });
      }

      this._emitter.emit('stream:end', { id, response: finalResponse, durationMs });
    } catch (error) {
      this._emitter.emit('error', { id, error });
      throw error;
    }
  }

  // -------------------------------------------------------------------------
  // streamAndCollect
  // -------------------------------------------------------------------------

  /**
   * Stream a response and collect all chunks into a single AIResponse.
   *
   * @param messages - Conversation history.
   * @param options  - Per-request overrides.
   */
  async streamAndCollect(messages: AIMessage[], options?: ChatOptions): Promise<AIResponse> {
    const id = generateRequestId();
    const model = options?.model ?? this._options.defaultModel ?? 'unknown';
    const chunkIterator = this.stream(messages, options);
    return collectStream(chunkIterator, model, id);
  }

  // -------------------------------------------------------------------------
  // Usage tracking
  // -------------------------------------------------------------------------

  /**
   * Access the usage tracker for cumulative statistics.
   */
  get usage(): UsageTracker {
    return this._usageTracker;
  }

  /**
   * Access the underlying provider.
   */
  get provider(): AIProvider {
    return this._provider;
  }

  // -------------------------------------------------------------------------
  // Internal helpers
  // -------------------------------------------------------------------------

  private _resolveOptions(options?: ChatOptions): ChatOptions {
    const resolved: ChatOptions = { ...options };

    if (!resolved.model && this._options.defaultModel) {
      resolved.model = this._options.defaultModel;
    }

    if (resolved.maxTokens === undefined && this._options.defaultMaxTokens) {
      resolved.maxTokens = this._options.defaultMaxTokens;
    }

    if (resolved.temperature === undefined && this._options.defaultTemperature !== 1) {
      resolved.temperature = this._options.defaultTemperature;
    }

    return resolved;
  }

  private async _runWithMiddleware(
    id: string,
    messages: AIMessage[],
    options: ChatOptions,
    core: () => Promise<AIResponse>,
  ): Promise<AIResponse> {
    if (this._middleware.length === 0) {
      return core();
    }

    const ctx: MiddlewareContext = {
      id,
      messages,
      options,
      providerName: this._provider.name,
    };

    let index = 0;

    const next = (): Promise<AIResponse> => {
      if (index >= this._middleware.length) {
        return core();
      }
      const mw = this._middleware[index++]!;
      return mw(ctx, next);
    };

    return next();
  }

  private _trackUsage(model: string, usage: TokenUsage): void {
    this._usageTracker.track(model, usage);
  }
}

// ---------------------------------------------------------------------------
// Built-in middleware factories
// ---------------------------------------------------------------------------

/**
 * Middleware that logs request and response details to the console.
 */
export function loggingMiddleware(): AIMiddleware {
  return async (ctx, next) => {
    const start = Date.now();
    console.log(`[AI] ${ctx.id} → ${ctx.providerName} (${ctx.options?.model ?? 'default'})`);
    try {
      const response = await next();
      console.log(
        `[AI] ${ctx.id} ← ${response.usage.totalTokens} tokens ${Date.now() - start}ms`,
      );
      return response;
    } catch (err) {
      console.error(`[AI] ${ctx.id} ✗ error: ${err instanceof Error ? err.message : String(err)}`);
      throw err;
    }
  };
}

/**
 * Middleware that caches responses in memory keyed by message fingerprint.
 *
 * @param ttlMs - Cache TTL in milliseconds. Default: 5 minutes.
 */
export function cachingMiddleware(ttlMs = 5 * 60 * 1000): AIMiddleware {
  const cache = new Map<string, { response: AIResponse; expiresAt: number }>();

  return async (ctx, next) => {
    const key = JSON.stringify({ messages: ctx.messages, options: ctx.options });
    const cached = cache.get(key);

    if (cached && cached.expiresAt > Date.now()) {
      return cached.response;
    }

    const response = await next();
    cache.set(key, { response, expiresAt: Date.now() + ttlMs });
    return response;
  };
}

/**
 * Middleware that injects a system message into every request.
 *
 * @param content - System message content.
 */
export function systemMessageMiddleware(content: string): AIMiddleware {
  return async (ctx, next) => {
    const hasSystem = ctx.messages.some((m) => m.role === 'system');
    if (!hasSystem) {
      ctx.messages = [{ role: 'system', content }, ...ctx.messages];
    }
    return next();
  };
}

/**
 * Middleware that enforces a maximum token budget by trimming old messages.
 *
 * @param maxTokens - Maximum prompt token budget.
 */
export function tokenBudgetMiddleware(maxTokens: number): AIMiddleware {
  return async (ctx, next) => {
    const system = ctx.messages.filter((m) => m.role === 'system');
    const nonSystem = ctx.messages.filter((m) => m.role !== 'system');

    // Simple trim: keep last N messages that fit
    let budget = maxTokens;
    const kept: AIMessage[] = [];

    for (const msg of system) {
      const text = typeof msg.content === 'string' ? msg.content : '';
      budget -= Math.ceil(text.length / 4) + 4;
    }

    for (let i = nonSystem.length - 1; i >= 0 && budget > 0; i--) {
      const msg = nonSystem[i]!;
      const text = typeof msg.content === 'string' ? msg.content : '';
      const tokens = Math.ceil(text.length / 4) + 4;
      if (tokens <= budget) {
        kept.unshift(msg);
        budget -= tokens;
      }
    }

    ctx.messages = [...system, ...kept];
    return next();
  };
}
