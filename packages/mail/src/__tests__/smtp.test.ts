/**
 * Tests for SMTP transport and MockSMTPServer
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { SMTPTransport, MockSMTPServer, SMTPError } from '../transports/smtp.js';
import type { RawMessage } from '../types.js';

// ---------------------------------------------------------------------------
// Helper
// ---------------------------------------------------------------------------

function makeRaw(overrides: Partial<RawMessage> = {}): RawMessage {
  return {
    from: { address: 'sender@example.com', name: 'Sender' },
    to: [{ address: 'recipient@example.com' }],
    cc: [],
    bcc: [],
    subject: 'Test Email',
    text: 'Hello from SMTP test',
    html: '<p>Hello from SMTP test</p>',
    attachments: [],
    inlineAttachments: [],
    headers: {},
    priority: 'normal',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// MockSMTPServer Tests
// ---------------------------------------------------------------------------

describe('MockSMTPServer', () => {
  let server: MockSMTPServer;
  let port: number;

  beforeAll(async () => {
    server = new MockSMTPServer();
    port = await server.listen();
  });

  afterAll(async () => {
    await server.close();
  });

  beforeEach(() => {
    server.clear();
  });

  it('listens on a free port', () => {
    expect(port).toBeGreaterThan(0);
  });

  it('accepts connections and stores messages', async () => {
    const transport = new SMTPTransport({ host: '127.0.0.1', port });
    await transport.send(makeRaw());
    const messages = server.getMessages();
    expect(messages).toHaveLength(1);
    expect(messages[0]!.to).toContain('recipient@example.com');
  });

  it('records the from address', async () => {
    const transport = new SMTPTransport({ host: '127.0.0.1', port });
    await transport.send(makeRaw());
    expect(server.getMessages()[0]!.from).toBe('sender@example.com');
  });

  it('stores multiple messages', async () => {
    const transport = new SMTPTransport({ host: '127.0.0.1', port });
    await transport.send(makeRaw({ subject: 'First' }));
    await transport.send(makeRaw({ subject: 'Second' }));
    expect(server.getMessages()).toHaveLength(2);
  });

  it('handles cc recipients', async () => {
    const transport = new SMTPTransport({ host: '127.0.0.1', port });
    await transport.send(
      makeRaw({ cc: [{ address: 'cc@example.com' }] })
    );
    const msg = server.getMessages()[0]!;
    expect(msg.to).toContain('cc@example.com');
  });

  it('clear() empties message store', async () => {
    const transport = new SMTPTransport({ host: '127.0.0.1', port });
    await transport.send(makeRaw());
    server.clear();
    expect(server.getMessages()).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// SMTPTransport Tests
// ---------------------------------------------------------------------------

describe('SMTPTransport', () => {
  let server: MockSMTPServer;
  let port: number;

  beforeAll(async () => {
    server = new MockSMTPServer();
    port = await server.listen();
  });

  afterAll(async () => {
    await server.close();
  });

  beforeEach(() => {
    server.clear();
  });

  it('has name "smtp"', () => {
    const t = new SMTPTransport({ host: '127.0.0.1', port });
    expect(t.name).toBe('smtp');
  });

  it('sends a message and returns a SendResult', async () => {
    const transport = new SMTPTransport({ host: '127.0.0.1', port });
    const result = await transport.send(makeRaw());
    expect(result.messageId).toBeTruthy();
    expect(result.accepted).toContain('recipient@example.com');
    expect(result.rejected).toHaveLength(0);
  });

  it('sends plain-text only message', async () => {
    const transport = new SMTPTransport({ host: '127.0.0.1', port });
    await transport.send(makeRaw({ html: undefined }));
    expect(server.getMessages()).toHaveLength(1);
  });

  it('sends html-only message', async () => {
    const transport = new SMTPTransport({ host: '127.0.0.1', port });
    await transport.send(makeRaw({ text: undefined }));
    expect(server.getMessages()).toHaveLength(1);
  });

  it('includes all recipients in accepted list', async () => {
    const transport = new SMTPTransport({ host: '127.0.0.1', port });
    const result = await transport.send(
      makeRaw({
        cc: [{ address: 'cc@example.com' }],
        bcc: [{ address: 'bcc@example.com' }],
      })
    );
    expect(result.accepted).toContain('recipient@example.com');
    expect(result.accepted).toContain('cc@example.com');
    expect(result.accepted).toContain('bcc@example.com');
  });

  it('throws SMTPError when cannot connect', async () => {
    const transport = new SMTPTransport({
      host: '127.0.0.1',
      port: 19999, // nothing listening here
      connectionTimeout: 500,
      maxRetries: 1,
    });
    await expect(transport.send(makeRaw())).rejects.toThrow();
  });

  it('generates a unique message ID per send', async () => {
    const transport = new SMTPTransport({ host: '127.0.0.1', port });
    const r1 = await transport.send(makeRaw());
    const r2 = await transport.send(makeRaw());
    expect(r1.messageId).not.toBe(r2.messageId);
  });
});

// ---------------------------------------------------------------------------
// Auth Tests
// ---------------------------------------------------------------------------

describe('MockSMTPServer with auth', () => {
  let server: MockSMTPServer;
  let port: number;

  beforeAll(async () => {
    server = new MockSMTPServer({
      requireAuth: true,
      user: 'testuser',
      pass: 'testpass',
    });
    port = await server.listen();
  });

  afterAll(async () => {
    await server.close();
  });

  beforeEach(() => {
    server.clear();
  });

  it('accepts messages with valid AUTH PLAIN credentials', async () => {
    const transport = new SMTPTransport({
      host: '127.0.0.1',
      port,
      auth: { type: 'plain', user: 'testuser', pass: 'testpass' },
    });
    await transport.send(makeRaw());
    expect(server.getMessages()).toHaveLength(1);
  });
});
