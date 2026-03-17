/**
 * @stardust/mail - Log Transport
 *
 * Logs email metadata via @stardust/logging instead of actually sending.
 * Useful for development environments or audit trails.
 */

import { Logger, createLogger } from '@stardust/logging';
import type { RawMessage, SendResult } from '../types.js';
import { BaseTransport } from './transport.js';
import { formatAddress } from '../message.js';

// ---------------------------------------------------------------------------
// LogTransportOptions
// ---------------------------------------------------------------------------

export interface LogTransportOptions {
  /** Logger instance to use. Creates a default one if not supplied. */
  logger?: Logger;
  /** Whether to log full message body (text/html). Default: false. */
  logBody?: boolean;
}

// ---------------------------------------------------------------------------
// LogTransport
// ---------------------------------------------------------------------------

export class LogTransport extends BaseTransport {
  readonly name = 'log';

  private readonly _logger: Logger;
  private readonly _logBody: boolean;

  constructor(options: LogTransportOptions = {}) {
    super();
    this._logger =
      options.logger ??
      createLogger({ name: 'mail:log-transport', level: 'debug' });
    this._logBody = options.logBody ?? false;
  }

  async send(message: RawMessage): Promise<SendResult> {
    const messageId = this.generateMessageId('log.transport');

    const toAddresses = message.to.map(formatAddress).join(', ');
    const ccAddresses = message.cc.map(formatAddress).join(', ');
    const bccAddresses = message.bcc.map(formatAddress).join(', ');
    const fromAddress = message.from ? formatAddress(message.from) : '<not set>';

    const logData: Record<string, unknown> = {
      messageId,
      from: fromAddress,
      to: toAddresses,
      subject: message.subject,
      priority: message.priority,
      attachments: message.attachments.length,
      inlineAttachments: message.inlineAttachments.length,
      headers: Object.keys(message.headers).length > 0 ? message.headers : undefined,
    };

    if (ccAddresses) logData['cc'] = ccAddresses;
    if (bccAddresses) logData['bcc'] = bccAddresses;

    if (this._logBody) {
      if (message.text) logData['textBody'] = message.text;
      if (message.html) logData['htmlBody'] = message.html;
    }

    this._logger.info('Email logged (not sent)', logData);

    const recipients = [
      ...message.to,
      ...message.cc,
      ...message.bcc,
    ].map((a) => a.address);

    return {
      messageId,
      accepted: recipients,
      rejected: [],
      response: 'Logged',
    };
  }

  async verify(): Promise<boolean> {
    this._logger.debug('LogTransport verify called — always healthy');
    return true;
  }
}
