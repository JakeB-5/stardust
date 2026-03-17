/**
 * @stardust/ai - Core Types
 *
 * Shared type definitions for all AI provider abstractions.
 */

// ---------------------------------------------------------------------------
// Message types
// ---------------------------------------------------------------------------

/** A text content part within a multimodal message. */
export interface TextPart {
  type: 'text';
  text: string;
}

/** An image content part within a multimodal message (URL or base64). */
export interface ImagePart {
  type: 'image';
  /** URL to the image, or a data URI for base64 images. */
  url: string;
  /** Optional alt text / description. */
  detail?: 'low' | 'high' | 'auto';
  /** Media type (required when using base64 data URI). */
  mediaType?: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';
}

/** Union of all content part types. */
export type ContentPart = TextPart | ImagePart;

/** Roles a message participant can have. */
export type MessageRole = 'system' | 'user' | 'assistant' | 'tool';

/**
 * A single message in a conversation.
 */
export interface AIMessage {
  /** Role of the message author. */
  role: MessageRole;
  /** Message content — either a plain string or an array of content parts. */
  content: string | ContentPart[];
  /** Optional display name (useful for multi-user conversations). */
  name?: string;
  /** For role='tool', the tool call ID this is a response to. */
  toolCallId?: string;
  /** Tool calls made in an assistant message. */
  toolCalls?: ToolCall[];
}

// ---------------------------------------------------------------------------
// Tool types
// ---------------------------------------------------------------------------

/** A JSON Schema definition (simplified). */
export interface JSONSchema {
  type?: string | string[];
  properties?: Record<string, JSONSchema>;
  required?: string[];
  items?: JSONSchema;
  enum?: unknown[];
  description?: string;
  default?: unknown;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  additionalProperties?: boolean | JSONSchema;
  [key: string]: unknown;
}

/** Definition of a tool the AI can call. */
export interface ToolDefinition {
  /** Unique tool name (snake_case recommended). */
  name: string;
  /** Human-readable description of what the tool does. */
  description: string;
  /** JSON Schema describing the tool's input parameters. */
  parameters: JSONSchema;
}

/** A tool call issued by the AI. */
export interface ToolCall {
  /** Unique identifier for this tool call. */
  id: string;
  /** Name of the tool to call. */
  name: string;
  /** JSON-encoded argument string. */
  arguments: string;
}

// ---------------------------------------------------------------------------
// Response types
// ---------------------------------------------------------------------------

/** Token usage for a request/response pair. */
export interface TokenUsage {
  /** Tokens consumed by the prompt. */
  promptTokens: number;
  /** Tokens produced in the completion. */
  completionTokens: number;
  /** Total tokens (prompt + completion). */
  totalTokens: number;
}

/** Reason the model stopped generating. */
export type FinishReason =
  | 'stop'
  | 'length'
  | 'tool_calls'
  | 'content_filter'
  | 'error'
  | null;

/** A complete response from the AI. */
export interface AIResponse {
  /** Provider-assigned response ID. */
  id: string;
  /** Model that produced the response. */
  model: string;
  /** The generated text content. */
  content: string;
  /** Any tool calls issued by the model. */
  toolCalls?: ToolCall[];
  /** Token usage statistics. */
  usage: TokenUsage;
  /** Why the model stopped generating. */
  finishReason: FinishReason;
}

/** A single chunk from a streaming response. */
export interface StreamChunk {
  /** Incremental text content. */
  delta: string;
  /** Tool call fragment (may be partial). */
  toolCall?: Partial<ToolCall>;
  /** Set on the final chunk. */
  finishReason?: FinishReason;
  /** Token usage (present on final chunk for some providers). */
  usage?: TokenUsage;
}

// ---------------------------------------------------------------------------
// Embedding types
// ---------------------------------------------------------------------------

/** Result of a single embedding operation. */
export interface EmbeddingResult {
  /** The embedding vector. */
  embedding: number[];
  /** Zero-based index of the input that produced this embedding. */
  index: number;
  /** The input text (echoed back for convenience). */
  text?: string;
}

// ---------------------------------------------------------------------------
// Model metadata
// ---------------------------------------------------------------------------

/** Provider identifier. */
export type ProviderName = 'openai' | 'anthropic' | 'local' | string;

/** Known information about a specific model. */
export interface ModelInfo {
  /** Provider-scoped model identifier (e.g. "gpt-4o"). */
  id: string;
  /** Provider that serves this model. */
  provider: ProviderName;
  /** Maximum total context window (tokens). */
  contextWindow: number;
  /** Maximum output tokens per response. */
  maxOutput: number;
  /** Cost per 1,000 input tokens in USD. */
  inputCostPer1k: number;
  /** Cost per 1,000 output tokens in USD. */
  outputCostPer1k: number;
}

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

/** Options passed to the AIClient constructor. */
export interface AIClientOptions {
  /** Default model to use when none is specified per-request. */
  defaultModel?: string;
  /** Default maximum tokens to generate. */
  defaultMaxTokens?: number;
  /** Default temperature (0–2). */
  defaultTemperature?: number;
  /** Enable request/response logging. */
  logging?: boolean;
  /** Maximum retries on transient errors. */
  maxRetries?: number;
  /** Timeout per request in milliseconds. */
  timeoutMs?: number;
}

/** Per-request options for chat/completion calls. */
export interface ChatOptions {
  /** Override the default model. */
  model?: string;
  /** Maximum tokens to generate. */
  maxTokens?: number;
  /** Sampling temperature (0–2). 0 = deterministic. */
  temperature?: number;
  /** Nucleus sampling threshold. */
  topP?: number;
  /** Frequency penalty (-2 to 2). */
  frequencyPenalty?: number;
  /** Presence penalty (-2 to 2). */
  presencePenalty?: number;
  /** Stop sequences. */
  stop?: string | string[];
  /** Tool definitions to expose to the model. */
  tools?: ToolDefinition[];
  /** How to handle tool calls: 'auto' | 'none' | { type: 'function', function: { name } }. */
  toolChoice?: 'auto' | 'none' | 'required' | { type: 'function'; function: { name: string } };
  /** System message (prepended to messages). */
  system?: string;
  /** Additional provider-specific options. */
  extra?: Record<string, unknown>;
}

/** Per-request options for embedding calls. */
export interface EmbedOptions {
  /** Override the default embedding model. */
  model?: string;
  /** Additional provider-specific options. */
  extra?: Record<string, unknown>;
}
