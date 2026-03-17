/**
 * @stardust/ai - MockProvider
 *
 * A fully configurable mock AI provider for testing.
 * Supports pattern-based response matching, delay simulation,
 * error simulation, and call tracking.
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
  TokenUsage,
} from '../types.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A configured response pattern. */
export interface MockResponsePattern {
  /**
   * String or regex to match against the last user message content.
   * If omitted, this pattern acts as a catch-all fallback.
   */
  match?: string | RegExp;
  /** Response content. */
  content?: string;
  /** Simulated tool calls. */
  toolCalls?: ToolCall[];
  /** Finish reason. */
  finishReason?: FinishReason;
  /** Custom usage stats. */
  usage?: TokenUsage;
  /** Error to throw. */
  error?: Error;
  /** Artificial delay before response. */
  delayMs?: number;
}

/** Options for constructing a MockProvider. */
export interface MockProviderOptions {
  /** Named patterns for automatic matching. */
  patterns?: MockResponsePattern[];
  /** Default response when no pattern matches. */
  defaultContent?: string;
  /** Default finish reason. */
  defaultFinishReason?: FinishReason;
  /** Global artificial delay in ms. */
  delayMs?: number;
  /** Global error to throw for every call. */
  error?: Error;
  /** Provider name to report. */
  name?: string;
  /** Whether embed() should return random vectors (default: true). */
  embedDimension?: number;
}

/** A recorded call entry for inspection. */
export interface CallRecord {
  type: 'chat' | 'stream' | 'embed';
  messages?: AIMessage[];
  texts?: string[];
  options?: ChatOptions | EmbedOptions;
  timestamp: number;
}

// ---------------------------------------------------------------------------
// MockProvider
// ---------------------------------------------------------------------------

/**
 * General-purpose mock AI provider.
 *
 * @example
 * ```ts
 * const mock = new MockProvider({
 *   patterns: [
 *     { match: /hello/i, content: 'Hi there!' },
 *     { match: 'weather', content: 'It is sunny today.' },
 *   ],
 *   defaultContent: 'I am a mock AI.',
 * });
 * ```
 */
export class MockProvider implements AIProvider {
  readonly name: string;

  private _options: MockProviderOptions;
  private readonly _calls: CallRecord[] = [];

  constructor(options: MockProviderOptions = {}) {
    this._options = options;
    this.name = options.name ?? 'mock';
  }

  // -------------------------------------------------------------------------
  // Introspection
  // -------------------------------------------------------------------------

  /** All recorded calls. */
  get calls(): ReadonlyArray<CallRecord> {
    return this._calls;
  }

  /** Number of chat/stream calls made. */
  get callCount(): number {
    return this._calls.filter((c) => c.type === 'chat' || c.type === 'stream').length;
  }

  /** Reset recorded calls. */
  reset(): void {
    this._calls.length = 0;
  }

  /** Update options at runtime. */
  configure(options: Partial<MockProviderOptions>): void {
    this._options = { ...this._options, ...options };
  }

  /** Add a response pattern. */
  addPattern(pattern: MockResponsePattern): void {
    if (!this._options.patterns) this._options.patterns = [];
    this._options.patterns.push(pattern);
  }

  // -------------------------------------------------------------------------
  // chat
  // -------------------------------------------------------------------------

  async chat(messages: AIMessage[], options?: ChatOptions): Promise<AIResponse> {
    this._calls.push({ type: 'chat', messages, options, timestamp: Date.now() });

    const matched = this._matchPattern(messages);
    const delay = matched?.delayMs ?? this._options.delayMs;
    if (delay) await new Promise((r) => setTimeout(r, delay));

    const error = matched?.error ?? this._options.error;
    if (error) throw error;

    return {
      id: `mock-${this.name}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      model: 'mock-model',
      content: matched?.content ?? this._options.defaultContent ?? 'Mock AI response.',
      toolCalls: matched?.toolCalls,
      usage: matched?.usage ?? { promptTokens: 20, completionTokens: 10, totalTokens: 30 },
      finishReason: matched?.finishReason ?? this._options.defaultFinishReason ?? 'stop',
    };
  }

  // -------------------------------------------------------------------------
  // stream
  // -------------------------------------------------------------------------

  async *stream(messages: AIMessage[], options?: ChatOptions): AsyncIterableIterator<StreamChunk> {
    this._calls.push({ type: 'stream', messages, options, timestamp: Date.now() });

    const matched = this._matchPattern(messages);
    const delay = matched?.delayMs ?? this._options.delayMs;
    if (delay) await new Promise((r) => setTimeout(r, delay));

    const error = matched?.error ?? this._options.error;
    if (error) throw error;

    const content = matched?.content ?? this._options.defaultContent ?? 'Mock AI response.';
    const toolCalls = matched?.toolCalls;
    const finishReason = matched?.finishReason ?? this._options.defaultFinishReason ?? 'stop';
    const usage = matched?.usage ?? { promptTokens: 20, completionTokens: 10, totalTokens: 30 };

    // Stream content word by word
    const tokens = content.split(/(\s+)/);
    for (let i = 0; i < tokens.length; i++) {
      const isLast = i === tokens.length - 1 && !toolCalls;
      yield {
        delta: tokens[i]!,
        finishReason: isLast ? finishReason : undefined,
        usage: isLast ? usage : undefined,
      };
    }

    // Yield tool calls as final chunk if present
    if (toolCalls && toolCalls.length > 0) {
      for (let i = 0; i < toolCalls.length; i++) {
        const isLast = i === toolCalls.length - 1;
        yield {
          delta: '',
          toolCall: toolCalls[i],
          finishReason: isLast ? finishReason : undefined,
          usage: isLast ? usage : undefined,
        };
      }
    }
  }

  // -------------------------------------------------------------------------
  // embed
  // -------------------------------------------------------------------------

  async embed(texts: string[], options?: EmbedOptions): Promise<EmbeddingResult[]> {
    this._calls.push({ type: 'embed', texts, options, timestamp: Date.now() });

    const error = this._options.error;
    if (error) throw error;

    const dim = this._options.embedDimension ?? 1536;
    return texts.map((text, index) => ({
      embedding: Array.from({ length: dim }, (_, i) => {
        // Deterministic but text-dependent values for testing
        const seed = text.charCodeAt(i % text.length) / 255;
        return seed * 2 - 1;
      }),
      index,
      text,
    }));
  }

  // -------------------------------------------------------------------------
  // Internal helpers
  // -------------------------------------------------------------------------

  private _matchPattern(messages: AIMessage[]): MockResponsePattern | undefined {
    const patterns = this._options.patterns;
    if (!patterns || patterns.length === 0) return undefined;

    // Get the last user message text
    const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user');
    const lastContent = lastUserMessage
      ? (typeof lastUserMessage.content === 'string'
          ? lastUserMessage.content
          : lastUserMessage.content
              .filter((p) => p.type === 'text')
              .map((p) => (p as { type: 'text'; text: string }).text)
              .join(' '))
      : '';

    // Find first matching pattern
    for (const pattern of patterns) {
      if (!pattern.match) {
        // Catch-all
        return pattern;
      }

      if (typeof pattern.match === 'string') {
        if (lastContent.includes(pattern.match)) return pattern;
      } else {
        if (pattern.match.test(lastContent)) return pattern;
      }
    }

    return undefined;
  }
}
