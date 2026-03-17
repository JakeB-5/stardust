/**
 * @stardust/mail - Memory Transport
 *
 * Stores sent emails in an in-memory array. Ideal for unit tests.
 */

import type { RawMessage, SendResult } from '../types.js';
import { BaseTransport } from './transport.js';

// ---------------------------------------------------------------------------
// Sent Mail Record
// ---------------------------------------------------------------------------

export interface SentMail {
  id: string;
  timestamp: Date;
  message: RawMessage;
  result: SendResult;
}

// ---------------------------------------------------------------------------
// MemoryTransport
// ---------------------------------------------------------------------------

export class MemoryTransport extends BaseTransport {
  readonly name = 'memory';

  private _sent: SentMail[] = [];

  async send(message: RawMessage): Promise<SendResult> {
    const messageId = this.generateMessageId('memory.test');
    const recipients = [
      ...message.to,
      ...message.cc,
      ...message.bcc,
    ].map((a) => a.address);

    const result: SendResult = {
      messageId,
      accepted: recipients,
      rejected: [],
      response: '250 Message accepted',
    };

    this._sent.push({
      id: messageId,
      timestamp: new Date(),
      message,
      result,
    });

    return result;
  }

  async sendBulk(messages: RawMessage[]): Promise<SendResult[]> {
    const results: SendResult[] = [];
    for (const msg of messages) {
      results.push(await this.send(msg));
    }
    return results;
  }

  // ---------------------------------------------------------------------------
  // Query helpers for tests
  // ---------------------------------------------------------------------------

  /** Returns all sent mail records in order */
  getSentMail(): SentMail[] {
    return [...this._sent];
  }

  /** Returns only the raw messages */
  getMessages(): RawMessage[] {
    return this._sent.map((s) => s.message);
  }

  /** Total number of sent messages */
  get length(): number {
    return this._sent.length;
  }

  /** Clear all stored messages */
  clear(): void {
    this._sent = [];
  }

  /**
   * Find messages sent to a specific address (to/cc/bcc).
   */
  findByTo(address: string): SentMail[] {
    const lower = address.toLowerCase();
    return this._sent.filter((s) =>
      [...s.message.to, ...s.message.cc, ...s.message.bcc].some(
        (a) => a.address.toLowerCase() === lower
      )
    );
  }

  /**
   * Find messages whose subject contains the given substring (case-insensitive).
   */
  findBySubject(substring: string): SentMail[] {
    const lower = substring.toLowerCase();
    return this._sent.filter((s) =>
      s.message.subject.toLowerCase().includes(lower)
    );
  }

  /**
   * Find messages from a specific sender address.
   */
  findByFrom(address: string): SentMail[] {
    const lower = address.toLowerCase();
    return this._sent.filter(
      (s) => s.message.from?.address.toLowerCase() === lower
    );
  }

  /**
   * Return the most recently sent message, or undefined if empty.
   */
  last(): SentMail | undefined {
    return this._sent[this._sent.length - 1];
  }

  /**
   * Return the first message, or undefined if empty.
   */
  first(): SentMail | undefined {
    return this._sent[0];
  }

  async verify(): Promise<boolean> {
    return true;
  }
}
