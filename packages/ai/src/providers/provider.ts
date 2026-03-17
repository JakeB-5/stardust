/**
 * @stardust/ai - AIProvider Interface
 *
 * Base interface that all AI provider implementations must satisfy.
 */

import type { AIMessage, AIResponse, EmbeddingResult, StreamChunk, ChatOptions, EmbedOptions } from '../types.js';

/**
 * Contract that every AI provider must implement.
 *
 * Providers handle the low-level HTTP communication and payload
 * marshalling for a specific AI service (OpenAI, Anthropic, etc.).
 */
export interface AIProvider {
  /** Human-readable provider name (e.g. "openai", "anthropic"). */
  readonly name: string;

  /**
   * Send a chat completion request and return the full response.
   *
   * @param messages - Conversation history.
   * @param options  - Request-level overrides.
   */
  chat(messages: AIMessage[], options?: ChatOptions): Promise<AIResponse>;

  /**
   * Stream a chat completion, yielding chunks as they arrive.
   *
   * @param messages - Conversation history.
   * @param options  - Request-level overrides.
   */
  stream(messages: AIMessage[], options?: ChatOptions): AsyncIterableIterator<StreamChunk>;

  /**
   * Generate embeddings for one or more input texts.
   *
   * @param texts   - Input strings to embed.
   * @param options - Request-level overrides.
   */
  embed(texts: string[], options?: EmbedOptions): Promise<EmbeddingResult[]>;
}
