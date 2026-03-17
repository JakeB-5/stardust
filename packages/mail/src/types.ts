/**
 * @stardust/mail - Shared Types and Interfaces
 */

// ---------------------------------------------------------------------------
// Address Types
// ---------------------------------------------------------------------------

export interface EmailAddress {
  /** Display name, e.g. "Alice Smith" */
  name?: string;
  /** Email address, e.g. "alice@example.com" */
  address: string;
}

// ---------------------------------------------------------------------------
// Attachment Types
// ---------------------------------------------------------------------------

export interface Attachment {
  /** Original filename shown in the email client */
  filename: string;
  /** Raw content as Buffer or base64-encoded string */
  content: Buffer | string;
  /** MIME content-type, defaults to 'application/octet-stream' */
  contentType?: string;
  /** Transfer encoding: 'base64' | 'quoted-printable' | '7bit' */
  encoding?: string;
}

export interface InlineAttachment extends Attachment {
  /** Content-ID used in src="cid:xxx" references */
  cid: string;
}

// ---------------------------------------------------------------------------
// Message Priority
// ---------------------------------------------------------------------------

export type MessagePriority = 'high' | 'normal' | 'low';

// ---------------------------------------------------------------------------
// Raw Message (internal representation)
// ---------------------------------------------------------------------------

export interface RawMessage {
  from?: EmailAddress;
  to: EmailAddress[];
  cc: EmailAddress[];
  bcc: EmailAddress[];
  replyTo?: EmailAddress;
  subject: string;
  text?: string;
  html?: string;
  attachments: Attachment[];
  inlineAttachments: InlineAttachment[];
  headers: Record<string, string>;
  priority: MessagePriority;
  messageId?: string;
}

// ---------------------------------------------------------------------------
// Send Result
// ---------------------------------------------------------------------------

export interface SendResult {
  messageId: string;
  accepted: string[];
  rejected: string[];
  response?: string;
}

// ---------------------------------------------------------------------------
// Mailer Configuration
// ---------------------------------------------------------------------------

export interface MailerConfig {
  /** Default "From" address used when not set on the message */
  from?: EmailAddress | string;
  /** Transport to use for delivering messages */
  transport?: import('./transports/transport.js').Transport;
  /** Whether to queue messages instead of sending immediately */
  queue?: boolean;
  /** Maximum number of concurrent sends (default: 5) */
  concurrency?: number;
}

// ---------------------------------------------------------------------------
// Template Types
// ---------------------------------------------------------------------------

export interface TemplateData {
  [key: string]: unknown;
}

export interface CompiledTemplate {
  /** Original source string */
  source: string;
  /** Pre-parsed AST nodes */
  nodes: TemplateNode[];
}

export type TemplateNode =
  | TextNode
  | VariableNode
  | RawVariableNode
  | IfNode
  | UnlessNode
  | EachNode
  | PartialNode;

export interface TextNode {
  type: 'text';
  value: string;
}

export interface VariableNode {
  type: 'variable';
  path: string[];
}

export interface RawVariableNode {
  type: 'raw';
  path: string[];
}

export interface IfNode {
  type: 'if';
  path: string[];
  body: TemplateNode[];
  elseBody?: TemplateNode[];
}

export interface UnlessNode {
  type: 'unless';
  path: string[];
  body: TemplateNode[];
}

export interface EachNode {
  type: 'each';
  path: string[];
  body: TemplateNode[];
  /** Variable name for current item (default: 'this') */
  itemVar: string;
  /** Variable name for index (default: '@index') */
  indexVar: string;
}

export interface PartialNode {
  type: 'partial';
  name: string;
}

// ---------------------------------------------------------------------------
// Transport Types
// ---------------------------------------------------------------------------

export interface TransportConfig {
  /** Maximum retry attempts (default: 3) */
  maxRetries?: number;
  /** Delay between retries in ms (default: 1000) */
  retryDelay?: number;
}

// ---------------------------------------------------------------------------
// SMTP Configuration
// ---------------------------------------------------------------------------

export interface SMTPConfig extends TransportConfig {
  host: string;
  port?: number;
  secure?: boolean;
  auth?: SMTPAuth;
  /** Timeout in ms for connection (default: 30000) */
  connectionTimeout?: number;
  /** Timeout in ms for socket read (default: 60000) */
  socketTimeout?: number;
  /** Maximum number of pooled connections (default: 5) */
  pool?: number;
  /** Whether to use STARTTLS if available */
  starttls?: boolean;
  /** Ignore TLS certificate errors (not for production) */
  ignoreTLS?: boolean;
}

export interface SMTPAuth {
  type: 'plain' | 'login';
  user: string;
  pass: string;
}

// ---------------------------------------------------------------------------
// Preview Types
// ---------------------------------------------------------------------------

export interface PreviewEmail {
  id: string;
  timestamp: Date;
  message: RawMessage;
  renderedHtml: string;
}
