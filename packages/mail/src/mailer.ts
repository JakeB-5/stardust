/**
 * @stardust/mail - Mailer
 *
 * Main entry point for sending emails. Manages transports, defaults,
 * queueing, and event emission.
 */

import { Logger, createLogger } from '@stardust/logging';
import type {
  EmailAddress,
  MailerConfig,
  RawMessage,
  SendResult,
} from './types.js';
import type { Transport } from './transports/transport.js';
import { MailMessage, parseAddress, MailValidationError } from './message.js';
import { MemoryTransport } from './transports/memory.js';

// ---------------------------------------------------------------------------
// MailError
// ---------------------------------------------------------------------------

export class MailError extends Error {
  readonly cause?: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = 'MailError';
    this.cause = cause;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// ---------------------------------------------------------------------------
// Event types
// ---------------------------------------------------------------------------

export type MailEventType = 'sent' | 'failed' | 'queued';

export interface MailEvent {
  type: MailEventType;
  message: RawMessage;
  result?: SendResult;
  error?: Error;
  timestamp: Date;
}

export type MailEventListener = (event: MailEvent) => void;

// ---------------------------------------------------------------------------
// Queue item
// ---------------------------------------------------------------------------

interface QueueItem {
  message: RawMessage;
  resolve: (result: SendResult) => void;
  reject: (err: Error) => void;
}

// ---------------------------------------------------------------------------
// Mailer
// ---------------------------------------------------------------------------

export class Mailer {
  private readonly _transport: Transport;
  private readonly _defaultFrom?: EmailAddress;
  private readonly _queue: boolean;
  private readonly _concurrency: number;
  private readonly _logger: Logger;
  private readonly _listeners = new Map<MailEventType, Set<MailEventListener>>();

  // Queue state
  private _pending: QueueItem[] = [];
  private _running = 0;
  private _draining = false;

  constructor(config: MailerConfig = {}, logger?: Logger) {
    this._transport = config.transport ?? new MemoryTransport();
    this._queue = config.queue ?? false;
    this._concurrency = config.concurrency ?? 5;
    this._logger = logger ?? createLogger({ name: 'mail:mailer', level: 'info' });

    if (config.from) {
      this._defaultFrom =
        typeof config.from === 'string' ? parseAddress(config.from) : config.from;
    }
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  /**
   * Send a single email.
   *
   * @param message - A built MailMessage, or a plain RawMessage.
   * @returns SendResult with accepted/rejected recipients and message ID.
   */
  async send(message: MailMessage | RawMessage): Promise<SendResult> {
    const raw = this._normalise(message);

    if (this._queue) {
      return this._enqueue(raw);
    }

    return this._dispatch(raw);
  }

  /**
   * Send multiple emails.
   * Respects the concurrency limit.
   */
  async sendBulk(messages: (MailMessage | RawMessage)[]): Promise<SendResult[]> {
    const raws = messages.map((m) => this._normalise(m));

    if (this._queue) {
      return Promise.all(raws.map((r) => this._enqueue(r)));
    }

    // Honour concurrency limit
    const results: SendResult[] = new Array(raws.length);
    const concurrency = this._concurrency;
    let index = 0;

    async function worker(): Promise<void> {
      while (index < raws.length) {
        const i = index++;
        const raw = raws[i]!;
        // Will be filled below
        results[i] = await Promise.resolve().then(async () => {
          try {
            return await this._dispatch(raw);
          } catch (err) {
            throw err;
          }
        });
      }
    }

    const workers: Promise<void>[] = [];
    for (let w = 0; w < Math.min(concurrency, raws.length); w++) {
      workers.push(worker.call(this));
    }
    await Promise.all(workers);
    return results;
  }

  /**
   * Flush all queued messages and wait for completion.
   */
  async flush(): Promise<void> {
    if (!this._queue) return;
    this._draining = true;
    this._pump();

    return new Promise((resolve) => {
      const check = () => {
        if (this._pending.length === 0 && this._running === 0) {
          this._draining = false;
          resolve();
        } else {
          setTimeout(check, 10);
        }
      };
      check();
    });
  }

  /**
   * Close the underlying transport.
   */
  async close(): Promise<void> {
    await this._transport.close?.();
  }

  /**
   * Verify the transport is healthy.
   */
  async verify(): Promise<boolean> {
    if (!this._transport.verify) return true;
    return this._transport.verify();
  }

  // ---------------------------------------------------------------------------
  // Events
  // ---------------------------------------------------------------------------

  /**
   * Register a listener for mail events.
   */
  on(event: MailEventType, listener: MailEventListener): this {
    let set = this._listeners.get(event);
    if (!set) {
      set = new Set();
      this._listeners.set(event, set);
    }
    set.add(listener);
    return this;
  }

  /**
   * Remove a registered listener.
   */
  off(event: MailEventType, listener: MailEventListener): this {
    this._listeners.get(event)?.delete(listener);
    return this;
  }

  // ---------------------------------------------------------------------------
  // Message helpers
  // ---------------------------------------------------------------------------

  /**
   * Create a new MailMessage pre-filled with the default From address.
   */
  message(): MailMessage {
    const msg = new MailMessage();
    if (this._defaultFrom) {
      msg.from(this._defaultFrom);
    }
    return msg;
  }

  // ---------------------------------------------------------------------------
  // Accessors
  // ---------------------------------------------------------------------------

  get transport(): Transport {
    return this._transport;
  }

  get defaultFrom(): EmailAddress | undefined {
    return this._defaultFrom;
  }

  get queueLength(): number {
    return this._pending.length;
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  private _normalise(message: MailMessage | RawMessage): RawMessage {
    let raw: RawMessage;

    if (message instanceof MailMessage) {
      // Apply default from if not set
      if (!message.getFrom() && this._defaultFrom) {
        message.from(this._defaultFrom);
      }
      raw = message.build();
    } else {
      raw = message;
      if (!raw.from && this._defaultFrom) {
        raw = { ...raw, from: this._defaultFrom };
      }
    }

    if (!raw.from) {
      throw new MailValidationError(
        'No "from" address specified and no default from configured'
      );
    }

    return raw;
  }

  private async _dispatch(raw: RawMessage): Promise<SendResult> {
    try {
      const result = await this._transport.send(raw);
      this._emit({
        type: 'sent',
        message: raw,
        result,
        timestamp: new Date(),
      });
      this._logger.info('Email sent', {
        messageId: result.messageId,
        to: raw.to.map((a) => a.address).join(', '),
        subject: raw.subject,
        accepted: result.accepted.length,
        rejected: result.rejected.length,
      });
      return result;
    } catch (err) {
      const error = err instanceof Error ? err : new MailError(String(err));
      this._emit({
        type: 'failed',
        message: raw,
        error,
        timestamp: new Date(),
      });
      this._logger.error('Email send failed', {
        to: raw.to.map((a) => a.address).join(', '),
        subject: raw.subject,
        error: error.message,
      });
      throw new MailError(`Failed to send email: ${error.message}`, error);
    }
  }

  private _enqueue(raw: RawMessage): Promise<SendResult> {
    return new Promise<SendResult>((resolve, reject) => {
      this._pending.push({ message: raw, resolve, reject });
      this._emit({
        type: 'queued',
        message: raw,
        timestamp: new Date(),
      });
      this._logger.debug('Email queued', {
        queueLength: this._pending.length,
        subject: raw.subject,
      });
      this._pump();
    });
  }

  private _pump(): void {
    while (this._running < this._concurrency && this._pending.length > 0) {
      const item = this._pending.shift()!;
      this._running++;
      this._dispatch(item.message)
        .then((result) => {
          item.resolve(result);
        })
        .catch((err: Error) => {
          item.reject(err);
        })
        .finally(() => {
          this._running--;
          this._pump();
        });
    }
  }

  private _emit(event: MailEvent): void {
    const listeners = this._listeners.get(event.type);
    if (!listeners) return;
    for (const listener of listeners) {
      try {
        listener(event);
      } catch {
        // Event listeners must not crash the mailer
      }
    }
  }
}
