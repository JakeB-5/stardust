/**
 * @stardust/mail - Public API
 */

// Types
export type {
  EmailAddress,
  Attachment,
  InlineAttachment,
  MessagePriority,
  RawMessage,
  SendResult,
  MailerConfig,
  TemplateData,
  CompiledTemplate,
  TemplateNode,
  TextNode,
  VariableNode,
  RawVariableNode,
  IfNode,
  UnlessNode,
  EachNode,
  PartialNode,
  TransportConfig,
  SMTPConfig,
  SMTPAuth,
  PreviewEmail,
} from './types.js';

// Message builder
export {
  MailMessage,
  MailValidationError,
  parseAddress,
  formatAddress,
  isValidEmail,
} from './message.js';

// Mailer
export {
  Mailer,
  MailError,
} from './mailer.js';
export type {
  MailEventType,
  MailEvent,
  MailEventListener,
} from './mailer.js';

// Template engine
export {
  TemplateEngine,
  TemplateError,
  getDefaultEngine,
} from './template.js';

// Preview
export { EmailPreview } from './preview.js';

// Transports
export { BaseTransport } from './transports/transport.js';
export type { Transport } from './transports/transport.js';

export { MemoryTransport } from './transports/memory.js';
export type { SentMail } from './transports/memory.js';

export { LogTransport } from './transports/log.js';
export type { LogTransportOptions } from './transports/log.js';

export {
  SMTPTransport,
  SMTPError,
  MockSMTPServer,
} from './transports/smtp.js';
export type { MockSMTPMessage } from './transports/smtp.js';
