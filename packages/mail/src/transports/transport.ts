/**
 * @stardust/mail - Transport Interface
 *
 * Defines the contract that all mail transports must implement.
 */

import type { RawMessage, SendResult, TransportConfig } from '../types.js';

// ---------------------------------------------------------------------------
// Transport Interface
// ---------------------------------------------------------------------------

export interface Transport {
  /** Human-readable name for this transport (used in logs) */
  readonly name: string;

  /**
   * Send a single email message.
   * @throws {MailError} on irrecoverable send failure
   */
  send(message: RawMessage): Promise<SendResult>;

  /**
   * Send multiple messages, returning results in the same order.
   * Default implementation calls send() sequentially.
   */
  sendBulk?(messages: RawMessage[]): Promise<SendResult[]>;

  /**
   * Verify that the transport is healthy/connected.
   * Optional — not all transports support this.
   */
  verify?(): Promise<boolean>;

  /**
   * Close/cleanup the transport (connections, timers, etc.)
   */
  close?(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Base Transport
// ---------------------------------------------------------------------------

export abstract class BaseTransport implements Transport {
  abstract readonly name: string;
  protected readonly config: TransportConfig;

  constructor(config: TransportConfig = {}) {
    this.config = {
      maxRetries: config.maxRetries ?? 3,
      retryDelay: config.retryDelay ?? 1000,
    };
  }

  abstract send(message: RawMessage): Promise<SendResult>;

  async sendBulk(messages: RawMessage[]): Promise<SendResult[]> {
    const results: SendResult[] = [];
    for (const msg of messages) {
      results.push(await this.send(msg));
    }
    return results;
  }

  /**
   * Helper: generate a unique message ID in the standard format
   */
  protected generateMessageId(domain = 'stardust.mail'): string {
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).slice(2, 10);
    return `<${timestamp}.${random}@${domain}>`;
  }

  /**
   * Helper: retry a function up to maxRetries times with exponential back-off
   */
  protected async retry<T>(
    fn: () => Promise<T>,
    attempt = 0
  ): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      const maxRetries = this.config.maxRetries ?? 3;
      if (attempt >= maxRetries - 1) throw err;
      const delay = (this.config.retryDelay ?? 1000) * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delay));
      return this.retry(fn, attempt + 1);
    }
  }
}
