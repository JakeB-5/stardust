/**
 * @stardust/ai - MessageBuilder
 *
 * Fluent API for constructing AI message arrays.
 * Supports text, multimodal (image), and tool messages.
 */

import type { AIMessage, ContentPart, MessageRole } from './types.js';

// ---------------------------------------------------------------------------
// MessageBuilder
// ---------------------------------------------------------------------------

/**
 * Fluent builder for constructing conversation message arrays.
 *
 * @example
 * ```ts
 * const messages = new MessageBuilder()
 *   .system('You are a helpful assistant.')
 *   .user('What is the capital of France?')
 *   .assistant('The capital of France is Paris.')
 *   .user('Tell me more.')
 *   .build();
 * ```
 */
export class MessageBuilder {
  private readonly _messages: AIMessage[] = [];

  /**
   * Add a system message.
   */
  system(content: string): this {
    this._messages.push({ role: 'system', content });
    return this;
  }

  /**
   * Add a user message (text).
   */
  user(content: string): this {
    this._messages.push({ role: 'user', content });
    return this;
  }

  /**
   * Add an assistant message (text).
   */
  assistant(content: string): this {
    this._messages.push({ role: 'assistant', content });
    return this;
  }

  /**
   * Add a tool result message.
   *
   * @param content    - The tool result as a string.
   * @param toolCallId - The ID of the tool call this result responds to.
   */
  tool(content: string, toolCallId: string): this {
    this._messages.push({ role: 'tool', content, toolCallId });
    return this;
  }

  /**
   * Add a user message containing an image from a URL.
   *
   * @param url    - Publicly accessible image URL.
   * @param detail - OpenAI image detail level.
   * @param text   - Optional accompanying text prompt.
   */
  image(url: string, detail: 'low' | 'high' | 'auto' = 'auto', text?: string): this {
    const parts: ContentPart[] = [];
    if (text) parts.push({ type: 'text', text });
    parts.push({ type: 'image', url, detail });
    this._messages.push({ role: 'user', content: parts });
    return this;
  }

  /**
   * Add a user message containing a base64-encoded image.
   *
   * @param data      - Raw base64 data (without the data URI prefix).
   * @param mediaType - MIME type of the image.
   * @param text      - Optional accompanying text prompt.
   */
  imageBase64(
    data: string,
    mediaType: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp' = 'image/jpeg',
    text?: string,
  ): this {
    const url = `data:${mediaType};base64,${data}`;
    const parts: ContentPart[] = [];
    if (text) parts.push({ type: 'text', text });
    parts.push({ type: 'image', url, mediaType });
    this._messages.push({ role: 'user', content: parts });
    return this;
  }

  /**
   * Add a named message (useful for multi-user conversations).
   */
  named(role: MessageRole, content: string, name: string): this {
    this._messages.push({ role, content, name });
    return this;
  }

  /**
   * Add a raw AIMessage directly.
   */
  add(message: AIMessage): this {
    this._messages.push(message);
    return this;
  }

  /**
   * Add multiple raw AIMessages.
   */
  addAll(messages: AIMessage[]): this {
    this._messages.push(...messages);
    return this;
  }

  /**
   * Return a copy of the message array.
   */
  build(): AIMessage[] {
    return [...this._messages];
  }

  /**
   * Return the number of messages currently in the builder.
   */
  get length(): number {
    return this._messages.length;
  }

  /**
   * Clear all messages.
   */
  clear(): this {
    this._messages.length = 0;
    return this;
  }

  /**
   * Create a new MessageBuilder pre-populated with a system prompt.
   */
  static withSystem(content: string): MessageBuilder {
    return new MessageBuilder().system(content);
  }
}

// ---------------------------------------------------------------------------
// Template formatting
// ---------------------------------------------------------------------------

/**
 * Format a template string by substituting `{{variable}}` placeholders.
 *
 * @param template - String containing `{{key}}` placeholders.
 * @param vars     - Object whose keys match the placeholder names.
 * @returns The formatted string with all placeholders replaced.
 *
 * @example
 * ```ts
 * formatTemplate('Hello, {{name}}! You are {{age}} years old.', {
 *   name: 'Alice',
 *   age: 30,
 * });
 * // => 'Hello, Alice! You are 30 years old.'
 * ```
 */
export function formatTemplate(template: string, vars: Record<string, unknown>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
    const val = vars[key];
    if (val === undefined || val === null) {
      return `{{${key}}}`;
    }
    return String(val);
  });
}

/**
 * Format all messages in an array using template variable substitution.
 *
 * @param messages - Array of messages potentially containing `{{key}}` placeholders.
 * @param vars     - Variable substitutions to apply.
 * @returns A new array of messages with placeholders replaced.
 */
export function formatMessages(messages: AIMessage[], vars: Record<string, unknown>): AIMessage[] {
  return messages.map((msg): AIMessage => {
    if (typeof msg.content === 'string') {
      return { ...msg, content: formatTemplate(msg.content, vars) };
    }

    const formattedParts = msg.content.map((part) => {
      if (part.type === 'text') {
        return { ...part, text: formatTemplate(part.text, vars) };
      }
      return part;
    });

    return { ...msg, content: formattedParts };
  });
}

/**
 * Convert a conversation history to a plain text representation.
 * Useful for debugging or logging.
 *
 * @param messages - Array of messages to format.
 * @returns Multi-line string representation.
 */
export function messagesToText(messages: AIMessage[]): string {
  return messages
    .map((msg) => {
      const role = msg.role.toUpperCase();
      const content = typeof msg.content === 'string'
        ? msg.content
        : msg.content
            .filter((p) => p.type === 'text')
            .map((p) => (p as { text: string }).text)
            .join(' ');
      return `[${role}]: ${content}`;
    })
    .join('\n');
}

/**
 * Trim a conversation to fit within a token budget.
 * Preserves the system message (if any) and the most recent messages.
 *
 * @param messages       - Full conversation history.
 * @param maxTokens      - Approximate token budget.
 * @param tokensPerChar  - Tokens per character estimate (default: 0.25).
 * @returns Trimmed messages that fit within the budget.
 */
export function trimMessages(
  messages: AIMessage[],
  maxTokens: number,
  tokensPerChar = 0.25,
): AIMessage[] {
  const system = messages.filter((m) => m.role === 'system');
  const rest = messages.filter((m) => m.role !== 'system');

  const estimate = (msg: AIMessage): number => {
    const text = typeof msg.content === 'string'
      ? msg.content
      : msg.content.map((p) => (p.type === 'text' ? p.text : '')).join('');
    return Math.ceil(text.length * tokensPerChar) + 4; // 4 overhead tokens per message
  };

  let budget = maxTokens;

  // Reserve space for system messages
  for (const msg of system) {
    budget -= estimate(msg);
  }

  // Take messages from most recent, working backwards
  const selected: AIMessage[] = [];
  for (let i = rest.length - 1; i >= 0 && budget > 0; i--) {
    const msg = rest[i]!;
    const tokens = estimate(msg);
    if (tokens <= budget) {
      selected.unshift(msg);
      budget -= tokens;
    }
  }

  return [...system, ...selected];
}
