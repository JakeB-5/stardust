/**
 * @stardust/mail - Message Builder
 *
 * Fluent API for constructing email messages.
 */

import type {
  EmailAddress,
  Attachment,
  InlineAttachment,
  MessagePriority,
  RawMessage,
} from './types.js';

// ---------------------------------------------------------------------------
// Address utilities
// ---------------------------------------------------------------------------

/**
 * Parse an address string like "Alice <alice@example.com>" or "alice@example.com"
 * into an EmailAddress object.
 */
export function parseAddress(input: string | EmailAddress): EmailAddress {
  if (typeof input !== 'string') return input;

  const trimmed = input.trim();

  // Format: "Display Name <email@example.com>"
  const angleMatch = trimmed.match(/^(.+?)\s*<([^>]+)>\s*$/);
  if (angleMatch) {
    const name = angleMatch[1]!.trim().replace(/^["']|["']$/g, '');
    const address = angleMatch[2]!.trim().toLowerCase();
    return { name, address };
  }

  // Plain email address
  return { address: trimmed.toLowerCase() };
}

/**
 * Format an EmailAddress back to a string representation.
 */
export function formatAddress(addr: EmailAddress): string {
  if (addr.name) {
    const safeName = addr.name.includes(',') ? `"${addr.name}"` : addr.name;
    return `${safeName} <${addr.address}>`;
  }
  return addr.address;
}

/**
 * Validate that a string is a plausible email address.
 * Uses a permissive but reasonable regex.
 */
export function isValidEmail(email: string): boolean {
  // RFC 5322-inspired but simplified
  const pattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return pattern.test(email.trim());
}

/**
 * Validate an EmailAddress or throw a MailValidationError.
 */
function assertValidEmail(addr: EmailAddress): void {
  if (!isValidEmail(addr.address)) {
    throw new MailValidationError(`Invalid email address: "${addr.address}"`);
  }
}

// ---------------------------------------------------------------------------
// MailValidationError
// ---------------------------------------------------------------------------

export class MailValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MailValidationError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// ---------------------------------------------------------------------------
// MailMessage
// ---------------------------------------------------------------------------

/**
 * Fluent builder for email messages.
 *
 * @example
 * ```ts
 * const msg = new MailMessage()
 *   .from('sender@example.com')
 *   .to('recipient@example.com')
 *   .subject('Hello!')
 *   .text('Plain text body')
 *   .html('<p>HTML body</p>');
 * ```
 */
export class MailMessage {
  private _from?: EmailAddress;
  private _to: EmailAddress[] = [];
  private _cc: EmailAddress[] = [];
  private _bcc: EmailAddress[] = [];
  private _replyTo?: EmailAddress;
  private _subject = '';
  private _text?: string;
  private _html?: string;
  private _attachments: Attachment[] = [];
  private _inlineAttachments: InlineAttachment[] = [];
  private _headers: Record<string, string> = {};
  private _priority: MessagePriority = 'normal';

  // ---------------------------------------------------------------------------
  // Sender
  // ---------------------------------------------------------------------------

  /**
   * Set the From address. Accepts a string ("Name <email>") or EmailAddress.
   */
  from(address: string | EmailAddress): this {
    const parsed = parseAddress(address);
    assertValidEmail(parsed);
    this._from = parsed;
    return this;
  }

  // ---------------------------------------------------------------------------
  // Recipients
  // ---------------------------------------------------------------------------

  /**
   * Add one or more To recipients.
   */
  to(address: string | EmailAddress | (string | EmailAddress)[]): this {
    const addresses = Array.isArray(address) ? address : [address];
    for (const a of addresses) {
      const parsed = parseAddress(a);
      assertValidEmail(parsed);
      this._to.push(parsed);
    }
    return this;
  }

  /**
   * Add one or more CC recipients.
   */
  cc(address: string | EmailAddress | (string | EmailAddress)[]): this {
    const addresses = Array.isArray(address) ? address : [address];
    for (const a of addresses) {
      const parsed = parseAddress(a);
      assertValidEmail(parsed);
      this._cc.push(parsed);
    }
    return this;
  }

  /**
   * Add one or more BCC recipients.
   */
  bcc(address: string | EmailAddress | (string | EmailAddress)[]): this {
    const addresses = Array.isArray(address) ? address : [address];
    for (const a of addresses) {
      const parsed = parseAddress(a);
      assertValidEmail(parsed);
      this._bcc.push(parsed);
    }
    return this;
  }

  /**
   * Set the Reply-To address.
   */
  replyTo(address: string | EmailAddress): this {
    const parsed = parseAddress(address);
    assertValidEmail(parsed);
    this._replyTo = parsed;
    return this;
  }

  // ---------------------------------------------------------------------------
  // Content
  // ---------------------------------------------------------------------------

  /**
   * Set the subject line.
   */
  subject(text: string): this {
    this._subject = text;
    return this;
  }

  /**
   * Set the plain text body.
   */
  text(body: string): this {
    this._text = body;
    return this;
  }

  /**
   * Set the HTML body.
   */
  html(body: string): this {
    this._html = body;
    return this;
  }

  // ---------------------------------------------------------------------------
  // Attachments
  // ---------------------------------------------------------------------------

  /**
   * Attach a file to the message.
   *
   * @example
   * ```ts
   * msg.attach({ filename: 'report.pdf', content: pdfBuffer, contentType: 'application/pdf' });
   * ```
   */
  attach(file: Attachment): this {
    this._attachments.push(file);
    return this;
  }

  /**
   * Embed an inline attachment (e.g. an image referenced via cid: in HTML).
   *
   * @example
   * ```ts
   * msg
   *   .embed({ filename: 'logo.png', content: imgBuffer, cid: 'logo' })
   *   .html('<img src="cid:logo" />');
   * ```
   */
  embed(file: Omit<InlineAttachment, 'cid'>, cid: string): this {
    this._inlineAttachments.push({ ...file, cid });
    return this;
  }

  // ---------------------------------------------------------------------------
  // Headers & Priority
  // ---------------------------------------------------------------------------

  /**
   * Set a custom MIME header.
   */
  header(name: string, value: string): this {
    this._headers[name] = value;
    return this;
  }

  /**
   * Set multiple custom headers at once.
   */
  headers(headers: Record<string, string>): this {
    Object.assign(this._headers, headers);
    return this;
  }

  /**
   * Set message priority.
   */
  priority(level: MessagePriority): this {
    this._priority = level;
    return this;
  }

  // ---------------------------------------------------------------------------
  // Build / Validate
  // ---------------------------------------------------------------------------

  /**
   * Build and validate the message, returning a RawMessage.
   * Throws MailValidationError if required fields are missing.
   */
  build(): RawMessage {
    this._validate();

    return {
      from: this._from,
      to: [...this._to],
      cc: [...this._cc],
      bcc: [...this._bcc],
      replyTo: this._replyTo,
      subject: this._subject,
      text: this._text,
      html: this._html,
      attachments: [...this._attachments],
      inlineAttachments: [...this._inlineAttachments],
      headers: { ...this._headers },
      priority: this._priority,
    };
  }

  private _validate(): void {
    if (this._to.length === 0) {
      throw new MailValidationError('At least one "to" recipient is required');
    }

    if (!this._subject) {
      throw new MailValidationError('Subject is required');
    }

    if (!this._text && !this._html) {
      throw new MailValidationError('Either text or html body is required');
    }
  }

  // ---------------------------------------------------------------------------
  // Accessors (read-only snapshots)
  // ---------------------------------------------------------------------------

  getFrom(): EmailAddress | undefined { return this._from; }
  getTo(): EmailAddress[] { return [...this._to]; }
  getCc(): EmailAddress[] { return [...this._cc]; }
  getBcc(): EmailAddress[] { return [...this._bcc]; }
  getReplyTo(): EmailAddress | undefined { return this._replyTo; }
  getSubject(): string { return this._subject; }
  getText(): string | undefined { return this._text; }
  getHtml(): string | undefined { return this._html; }
  getAttachments(): Attachment[] { return [...this._attachments]; }
  getInlineAttachments(): InlineAttachment[] { return [...this._inlineAttachments]; }
  getHeaders(): Record<string, string> { return { ...this._headers }; }
  getPriority(): MessagePriority { return this._priority; }

  // ---------------------------------------------------------------------------
  // Static factory helpers
  // ---------------------------------------------------------------------------

  /** Clone from an existing RawMessage */
  static fromRaw(raw: RawMessage): MailMessage {
    const msg = new MailMessage();
    if (raw.from) msg._from = raw.from;
    msg._to = [...raw.to];
    msg._cc = [...raw.cc];
    msg._bcc = [...raw.bcc];
    if (raw.replyTo) msg._replyTo = raw.replyTo;
    msg._subject = raw.subject;
    msg._text = raw.text;
    msg._html = raw.html;
    msg._attachments = [...raw.attachments];
    msg._inlineAttachments = [...raw.inlineAttachments];
    msg._headers = { ...raw.headers };
    msg._priority = raw.priority;
    return msg;
  }
}
