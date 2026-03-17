/**
 * @stardust/ai - Streaming Utilities
 *
 * SSE parsing and async iterator helpers for streaming AI responses.
 */

import type { StreamChunk, AIResponse, ToolCall, FinishReason, TokenUsage } from './types.js';

// ---------------------------------------------------------------------------
// SSEParser
// ---------------------------------------------------------------------------

/** A parsed SSE event. */
export interface SSEEvent {
  /** Event type (from the `event:` line). Defaults to 'message'. */
  type: string;
  /** Data payload (from one or more `data:` lines, joined with newlines). */
  data: string;
  /** Event ID (from the `id:` line). */
  id?: string;
  /** Retry interval hint in ms (from the `retry:` line). */
  retry?: number;
}

/**
 * Parses a stream of bytes into Server-Sent Events.
 *
 * Per the HTML spec (https://html.spec.whatwg.org/multipage/server-sent-events.html),
 * each event is separated by a blank line, and fields are `key: value` pairs.
 */
export class SSEParser {
  private _buffer = '';
  private _currentEvent: Partial<SSEEvent> = { type: 'message', data: '' };
  private readonly _handlers: Array<(event: SSEEvent) => void> = [];

  /**
   * Register a handler to be called whenever a complete event is parsed.
   */
  onEvent(handler: (event: SSEEvent) => void): this {
    this._handlers.push(handler);
    return this;
  }

  /**
   * Feed raw bytes/string data into the parser.
   * Emits complete events via registered handlers.
   */
  feed(data: string | Uint8Array): void {
    const text = typeof data === 'string' ? data : new TextDecoder().decode(data);
    this._buffer += text;

    // Split on newlines, keeping the last incomplete line in buffer
    const lines = this._buffer.split('\n');
    this._buffer = lines.pop() ?? '';

    for (const line of lines) {
      this._processLine(line);
    }
  }

  /**
   * Flush any remaining buffered data (call at end of stream).
   */
  flush(): void {
    if (this._buffer) {
      this._processLine(this._buffer);
      this._buffer = '';
    }
    // Dispatch any pending event
    this._dispatchIfReady();
  }

  /** Reset parser state. */
  reset(): void {
    this._buffer = '';
    this._currentEvent = { type: 'message', data: '' };
  }

  // -------------------------------------------------------------------------
  // Internal
  // -------------------------------------------------------------------------

  private _processLine(line: string): void {
    // Blank line = event dispatch boundary
    if (line === '' || line === '\r') {
      this._dispatchIfReady();
      return;
    }

    // Strip trailing carriage return
    const cleaned = line.endsWith('\r') ? line.slice(0, -1) : line;

    // Comment line (starts with ':') — ignore
    if (cleaned.startsWith(':')) return;

    const colonIdx = cleaned.indexOf(':');
    if (colonIdx === -1) {
      // Field with no value
      this._setField(cleaned, '');
      return;
    }

    const field = cleaned.slice(0, colonIdx);
    // Spec: if there is a space after the colon, remove it
    const value = cleaned[colonIdx + 1] === ' '
      ? cleaned.slice(colonIdx + 2)
      : cleaned.slice(colonIdx + 1);

    this._setField(field, value);
  }

  private _setField(field: string, value: string): void {
    switch (field) {
      case 'event':
        this._currentEvent.type = value;
        break;
      case 'data':
        this._currentEvent.data = this._currentEvent.data
          ? `${this._currentEvent.data}\n${value}`
          : value;
        break;
      case 'id':
        this._currentEvent.id = value;
        break;
      case 'retry': {
        const ms = parseInt(value, 10);
        if (!isNaN(ms)) this._currentEvent.retry = ms;
        break;
      }
    }
  }

  private _dispatchIfReady(): void {
    // Only dispatch if there is data
    if (!this._currentEvent.data) {
      this._currentEvent = { type: 'message', data: '' };
      return;
    }

    const event: SSEEvent = {
      type: this._currentEvent.type ?? 'message',
      data: this._currentEvent.data,
      id: this._currentEvent.id,
      retry: this._currentEvent.retry,
    };

    for (const handler of this._handlers) {
      handler(event);
    }

    // Reset for next event
    this._currentEvent = { type: 'message', data: '' };
  }
}

// ---------------------------------------------------------------------------
// parseSSELine
// ---------------------------------------------------------------------------

/**
 * Parse a single SSE line into its field and value components.
 * Returns null for comment or blank lines.
 */
export function parseSSELine(line: string): { field: string; value: string } | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith(':')) return null;

  const idx = trimmed.indexOf(':');
  if (idx === -1) return { field: trimmed, value: '' };

  const field = trimmed.slice(0, idx);
  const value = trimmed[idx + 1] === ' ' ? trimmed.slice(idx + 2) : trimmed.slice(idx + 1);

  return { field, value };
}

// ---------------------------------------------------------------------------
// streamToAsyncIterator
// ---------------------------------------------------------------------------

/**
 * Convert a ReadableStream<Uint8Array> of raw SSE bytes into an
 * AsyncIterableIterator<SSEEvent>.
 *
 * @param stream - The raw byte stream from a fetch response.
 */
export async function* streamToAsyncIterator(
  stream: ReadableStream<Uint8Array>,
): AsyncIterableIterator<SSEEvent> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  function* processBuffer(): Generator<SSEEvent> {
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    let currentEvent: Partial<SSEEvent> = { type: 'message', data: '' };

    for (const line of lines) {
      const cleaned = line.endsWith('\r') ? line.slice(0, -1) : line;

      if (cleaned === '') {
        if (currentEvent.data) {
          yield {
            type: currentEvent.type ?? 'message',
            data: currentEvent.data,
            id: currentEvent.id,
            retry: currentEvent.retry,
          };
        }
        currentEvent = { type: 'message', data: '' };
        continue;
      }

      if (cleaned.startsWith(':')) continue;

      const parsed = parseSSELine(cleaned);
      if (!parsed) continue;

      switch (parsed.field) {
        case 'event': currentEvent.type = parsed.value; break;
        case 'data':
          currentEvent.data = currentEvent.data
            ? `${currentEvent.data}\n${parsed.value}`
            : parsed.value;
          break;
        case 'id': currentEvent.id = parsed.value; break;
        case 'retry': {
          const ms = parseInt(parsed.value, 10);
          if (!isNaN(ms)) currentEvent.retry = ms;
          break;
        }
      }
    }
  }

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      for (const event of processBuffer()) {
        yield event;
      }
    }

    // Flush remaining
    buffer += '\n'; // Ensure final event dispatched
    for (const event of processBuffer()) {
      yield event;
    }
  } finally {
    reader.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// collectStream
// ---------------------------------------------------------------------------

/**
 * Consume an AsyncIterableIterator<StreamChunk> and collect all chunks
 * into a single AIResponse.
 *
 * @param stream  - The chunk iterator to collect.
 * @param modelId - Model identifier to include in the response.
 * @param respId  - Response ID to include.
 */
export async function collectStream(
  stream: AsyncIterableIterator<StreamChunk>,
  modelId = 'unknown',
  respId = `collected-${Date.now()}`,
): Promise<AIResponse> {
  let content = '';
  let finishReason: FinishReason = null;
  let usage: TokenUsage | undefined;
  const toolCallMap = new Map<string, { id: string; name: string; arguments: string }>();

  for await (const chunk of stream) {
    content += chunk.delta;

    if (chunk.toolCall) {
      const key = chunk.toolCall.id ?? chunk.toolCall.name ?? 'unknown';
      const existing = toolCallMap.get(key);
      if (existing) {
        if (chunk.toolCall.arguments) existing.arguments += chunk.toolCall.arguments;
      } else {
        toolCallMap.set(key, {
          id: chunk.toolCall.id ?? '',
          name: chunk.toolCall.name ?? '',
          arguments: chunk.toolCall.arguments ?? '',
        });
      }
    }

    if (chunk.finishReason !== undefined) {
      finishReason = chunk.finishReason ?? null;
    }

    if (chunk.usage) {
      usage = chunk.usage;
    }
  }

  const toolCalls: ToolCall[] = Array.from(toolCallMap.values()).filter(
    (tc): tc is ToolCall => Boolean(tc.id && tc.name),
  );

  return {
    id: respId,
    model: modelId,
    content,
    toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
    usage: usage ?? { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
    finishReason,
  };
}

// ---------------------------------------------------------------------------
// createStreamFromText (test utility)
// ---------------------------------------------------------------------------

/**
 * Create a ReadableStream from a static SSE-formatted string.
 * Useful for testing SSE parsing without a real HTTP connection.
 */
export function createStreamFromText(text: string): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const encoded = encoder.encode(text);

  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoded);
      controller.close();
    },
  });
}

/**
 * Create a mock SSE stream from an array of data payloads.
 *
 * @param payloads    - Array of strings or objects (will be JSON-serialized).
 * @param eventType   - SSE event type field value.
 * @param terminator  - Final line to signal stream end (e.g. '[DONE]').
 */
export function createMockSSEStream(
  payloads: Array<string | object>,
  eventType = 'message',
  terminator?: string,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const lines: string[] = [];

  for (const payload of payloads) {
    const data = typeof payload === 'string' ? payload : JSON.stringify(payload);
    if (eventType !== 'message') lines.push(`event: ${eventType}`);
    lines.push(`data: ${data}`, '');
  }

  if (terminator) {
    lines.push(`data: ${terminator}`, '');
  }

  const text = lines.join('\n');

  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(text));
      controller.close();
    },
  });
}
