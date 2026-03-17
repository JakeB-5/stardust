/**
 * Tests for Mailer
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Mailer, MailError } from '../mailer.js';
import { MailMessage } from '../message.js';
import { MemoryTransport } from '../transports/memory.js';
import type { RawMessage, SendResult } from '../types.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeRaw(overrides: Partial<RawMessage> = {}): RawMessage {
  return {
    from: { address: 'sender@example.com' },
    to: [{ address: 'recipient@example.com' }],
    cc: [],
    bcc: [],
    subject: 'Test Subject',
    text: 'Hello',
    attachments: [],
    inlineAttachments: [],
    headers: {},
    priority: 'normal',
    ...overrides,
  };
}

function validMessage(from = 'sender@example.com'): MailMessage {
  return new MailMessage()
    .from(from)
    .to('recipient@example.com')
    .subject('Hello')
    .text('Body');
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('Mailer', () => {
  let transport: MemoryTransport;
  let mailer: Mailer;

  beforeEach(() => {
    transport = new MemoryTransport();
    mailer = new Mailer({ transport });
  });

  describe('construction', () => {
    it('creates a mailer with memory transport by default', () => {
      const m = new Mailer();
      expect(m.transport).toBeInstanceOf(MemoryTransport);
    });

    it('accepts a custom transport', () => {
      expect(mailer.transport).toBe(transport);
    });

    it('stores the default from address', () => {
      const m = new Mailer({ transport, from: 'default@example.com' });
      expect(m.defaultFrom?.address).toBe('default@example.com');
    });
  });

  describe('send()', () => {
    it('sends a MailMessage and returns a result', async () => {
      const result = await mailer.send(validMessage());
      expect(result.messageId).toBeTruthy();
      expect(result.accepted).toContain('recipient@example.com');
    });

    it('sends a RawMessage directly', async () => {
      const result = await mailer.send(makeRaw());
      expect(result.accepted).toHaveLength(1);
    });

    it('applies default from when MailMessage has none', async () => {
      const m = new Mailer({ transport, from: 'default@example.com' });
      const msg = new MailMessage()
        .to('x@x.com')
        .subject('hi')
        .text('body');
      await m.send(msg);
      expect(transport.first()!.message.from?.address).toBe('default@example.com');
    });

    it('applies default from to RawMessage when from is missing', async () => {
      const m = new Mailer({ transport, from: 'default@example.com' });
      await m.send({ ...makeRaw(), from: undefined });
      expect(transport.first()!.message.from?.address).toBe('default@example.com');
    });

    it('throws MailError when transport throws', async () => {
      const failTransport = {
        name: 'fail',
        send: async () => { throw new Error('connection refused'); },
      };
      const m = new Mailer({ transport: failTransport });
      await expect(m.send(makeRaw())).rejects.toThrow(MailError);
    });

    it('throws when no from address is available', async () => {
      const m = new Mailer({ transport });
      await expect(m.send({ ...makeRaw(), from: undefined })).rejects.toThrow();
    });
  });

  describe('sendBulk()', () => {
    it('sends multiple messages', async () => {
      const results = await mailer.sendBulk([
        validMessage(),
        validMessage(),
        validMessage(),
      ]);
      expect(results).toHaveLength(3);
      expect(transport.length).toBe(3);
    });

    it('returns results in input order', async () => {
      const msgs = ['A', 'B', 'C'].map((s) =>
        new MailMessage().from('x@x.com').to('y@y.com').subject(s).text('t')
      );
      await mailer.sendBulk(msgs);
      const sent = transport.getMessages();
      expect(sent[0]!.subject).toBe('A');
      expect(sent[2]!.subject).toBe('C');
    });
  });

  describe('message()', () => {
    it('creates a MailMessage with default from pre-filled', () => {
      const m = new Mailer({ transport, from: 'default@example.com' });
      const msg = m.message();
      expect(msg.getFrom()?.address).toBe('default@example.com');
    });

    it('creates a MailMessage with no from when no default set', () => {
      const msg = mailer.message();
      expect(msg.getFrom()).toBeUndefined();
    });
  });

  describe('events', () => {
    it('emits "sent" event on successful send', async () => {
      const listener = vi.fn();
      mailer.on('sent', listener);
      await mailer.send(validMessage());
      expect(listener).toHaveBeenCalledOnce();
      expect(listener.mock.calls[0]![0].type).toBe('sent');
    });

    it('emits "failed" event on transport error', async () => {
      const failTransport = {
        name: 'fail',
        send: async (): Promise<SendResult> => { throw new Error('fail'); },
      };
      const m = new Mailer({ transport: failTransport });
      const listener = vi.fn();
      m.on('failed', listener);
      await expect(m.send(makeRaw())).rejects.toThrow();
      expect(listener).toHaveBeenCalledOnce();
    });

    it('off() removes a listener', async () => {
      const listener = vi.fn();
      mailer.on('sent', listener);
      mailer.off('sent', listener);
      await mailer.send(validMessage());
      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe('queue mode', () => {
    it('queues messages and sends them on flush()', async () => {
      const qMailer = new Mailer({ transport, queue: true });
      const p1 = qMailer.send(validMessage());
      const p2 = qMailer.send(validMessage());
      expect(transport.length).toBe(0); // not sent yet

      await qMailer.flush();
      expect(transport.length).toBe(2);

      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1.accepted).toHaveLength(1);
      expect(r2.accepted).toHaveLength(1);
    });

    it('emits "queued" event when message is enqueued', async () => {
      const qMailer = new Mailer({ transport, queue: true });
      const listener = vi.fn();
      qMailer.on('queued', listener);
      const p = qMailer.send(validMessage());
      expect(listener).toHaveBeenCalledOnce();
      await qMailer.flush();
      await p;
    });
  });

  describe('verify()', () => {
    it('delegates to transport.verify if available', async () => {
      expect(await mailer.verify()).toBe(true);
    });

    it('returns true when transport has no verify method', async () => {
      const bare = { name: 'bare', send: async () => ({ messageId: 'x', accepted: [], rejected: [] }) };
      const m = new Mailer({ transport: bare });
      expect(await m.verify()).toBe(true);
    });
  });
});
