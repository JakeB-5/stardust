/**
 * @stardust/logging - Stream Transport
 *
 * Writes log entries to any Node.js Writable stream with backpressure handling.
 */

import type { Writable } from 'stream';
import type { LogEntry, TransportOptions } from '../types.js';
import { BaseTransport } from './transport.js';
import { JsonFormatter } from '../formatters/json.js';

export interface StreamTransportOptions extends TransportOptions {
  /** The writable stream to write to. Required. */
  stream: Writable;
  /**
   * Whether to handle backpressure by queuing writes.
   * Defaults to true.
   */
  handleBackpressure?: boolean;
}

export class StreamTransport extends BaseTransport {
  private readonly _stream: Writable;
  private readonly _handleBackpressure: boolean;
  private readonly _queue: string[] = [];
  private _draining = false;
  private readonly _formatter: import('../formatters/formatter.js').Formatter;

  constructor(options: StreamTransportOptions) {
    super(options);
    this._stream = options.stream;
    this._handleBackpressure = options.handleBackpressure ?? true;
    this._formatter = options.formatter ?? new JsonFormatter();

    if (this._handleBackpressure) {
      this._stream.on('drain', () => this._flush());
    }
  }

  log(entry: LogEntry): void {
    if (!this.isLevelEnabled(entry.level)) return;

    const line = this._formatter.format(entry) + '\n';

    if (this._handleBackpressure) {
      if (this._draining) {
        this._queue.push(line);
      } else {
        const ok = this._stream.write(line);
        if (!ok) {
          this._draining = true;
        }
      }
    } else {
      this._stream.write(line);
    }
  }

  private _flush(): void {
    this._draining = false;
    while (this._queue.length > 0) {
      const line = this._queue.shift()!;
      const ok = this._stream.write(line);
      if (!ok) {
        this._draining = true;
        break;
      }
    }
  }

  async flush(): Promise<void> {
    return new Promise((resolve) => {
      if (this._queue.length === 0) {
        resolve();
        return;
      }
      // Drain remaining queue synchronously
      this._flush();
      if (this._queue.length === 0) {
        resolve();
      } else {
        this._stream.once('drain', () => resolve());
      }
    });
  }

  async close(): Promise<void> {
    await this.flush();
    return new Promise((resolve, reject) => {
      this._stream.end((err?: Error | null) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }
}
