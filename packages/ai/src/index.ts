/**
 * @stardust/ai
 *
 * AI provider abstraction for OpenAI, Anthropic, and local models.
 * Re-exports all public APIs.
 */

// Core types
export * from './types.js';

// Client
export {
  AIClient,
  loggingMiddleware,
  cachingMiddleware,
  systemMessageMiddleware,
  tokenBudgetMiddleware,
} from './client.js';
export type {
  AIClientEvents,
  AIMiddleware,
  MiddlewareContext,
} from './client.js';

// Provider interface
export type { AIProvider } from './providers/provider.js';

// OpenAI provider
export {
  OpenAIProvider,
  MockOpenAIProvider,
  OPENAI_MODELS,
} from './providers/openai.js';
export type {
  OpenAIProviderOptions,
  MockOpenAIOptions,
} from './providers/openai.js';

// Anthropic provider
export {
  AnthropicProvider,
  MockAnthropicProvider,
  ANTHROPIC_MODELS,
} from './providers/anthropic.js';
export type {
  AnthropicProviderOptions,
  MockAnthropicOptions,
} from './providers/anthropic.js';

// Mock provider
export { MockProvider } from './providers/mock.js';
export type {
  MockProviderOptions,
  MockResponsePattern,
  CallRecord,
} from './providers/mock.js';

// Message builder
export {
  MessageBuilder,
  formatTemplate,
  formatMessages,
  messagesToText,
  trimMessages,
} from './messages.js';

// Streaming utilities
export {
  SSEParser,
  parseSSELine,
  streamToAsyncIterator,
  collectStream,
  createStreamFromText,
  createMockSSEStream,
} from './streaming.js';
export type { SSEEvent } from './streaming.js';

// Tools
export {
  ToolRegistry,
  createTool,
  runToolLoop,
} from './tools.js';
export type {
  ToolHandler,
  ToolConfig,
  RegisteredTool,
  ToolResult,
  ToolLoopClient,
} from './tools.js';

// Embeddings
export {
  dotProduct,
  norm,
  normalize,
  cosineSimilarity,
  euclideanDistance,
  manhattanDistance,
  findMostSimilar,
  EmbeddingIndex,
} from './embeddings.js';
export type {
  SimilarityResult,
  IndexEntry,
  EmbeddingIndexOptions,
} from './embeddings.js';

// Cost & usage
export {
  MODEL_PRICING,
  estimateTokens,
  estimateMessageTokens,
  calculateCost,
  UsageTracker,
} from './cost.js';
export type {
  UsageRecord,
  UsageSummary,
} from './cost.js';

// Retry
export {
  withRetry,
  createRetryPolicy,
  isRateLimitError,
  isTransientError,
  isNetworkError,
  extractRetryAfterMs,
  DEFAULT_RETRY_POLICY,
  AGGRESSIVE_RETRY_POLICY,
  NO_RETRY_POLICY,
} from './retry.js';
export type {
  AIRetryPolicy,
  AIRetryPolicyOptions,
  RetryContext,
} from './retry.js';
