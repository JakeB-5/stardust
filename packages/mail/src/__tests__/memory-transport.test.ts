/**
 * Tests for MemoryTransport
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { MemoryTransport } from '../transports/memory.js';
import type { RawMessage } from '../types.js';

// ---------------------------------------------------------------------------
// Helper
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

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('MemoryTransport', () => {
  let transport: MemoryTransport;

  beforeEach(() => {
    transport = new MemoryTransport();
  });

  describe('name', () => {
    it('has name "memory"', () => {
      expect(transport.name).toBe('memory');
    });
  });

  describe('send()', () => {
    it('stores a sent message', async () => {
      await transport.send(makeRaw());
      expect(transport.length).toBe(1);
    });

    it('returns a SendResult with messageId', async () => {
      const result = await transport.send(makeRaw());
      expect(result.messageId).toBeTruthy();
      expect(result.accepted).toContain('recipient@example.com');
      expect(result.rejected).toHaveLength(0);
    });

    it('increments length on each send', async () => {
      await transport.send(makeRaw());
      await transport.send(makeRaw());
      expect(transport.length).toBe(2);
    });

    it('includes cc and bcc in accepted list', async () => {
      const result = await transport.send(
        makeRaw({
          cc: [{ address: 'cc@example.com' }],
          bcc: [{ address: 'bcc@example.com' }],
        })
      );
      expect(result.accepted).toContain('cc@example.com');
      expect(result.accepted).toContain('bcc@example.com');
    });
  });

  describe('sendBulk()', () => {
    it('sends multiple messages and returns results in order', async () => {
      const msgs = [
        makeRaw({ subject: 'A' }),
        makeRaw({ subject: 'B' }),
        makeRaw({ subject: 'C' }),
      ];
      const results = await transport.sendBulk(msgs);
      expect(results).toHaveLength(3);
      expect(transport.length).toBe(3);
    });
  });

  describe('getSentMail()', () => {
    it('returns all sent records', async () => {
      await transport.send(makeRaw({ subject: 'First' }));
      await transport.send(makeRaw({ subject: 'Second' }));
      const sent = transport.getSentMail();
      expect(sent).toHaveLength(2);
    });

    it('returns a copy — mutations do not affect internal store', async () => {
      await transport.send(makeRaw());
      const sent = transport.getSentMail();
      sent.pop();
      expect(transport.length).toBe(1);
    });
  });

  describe('clear()', () => {
    it('empties the sent mail store', async () => {
      await transport.send(makeRaw());
      transport.clear();
      expect(transport.length).toBe(0);
    });
  });

  describe('findByTo()', () => {
    it('finds messages by to address', async () => {
      await transport.send(makeRaw({ to: [{ address: 'alice@example.com' }] }));
      await transport.send(makeRaw({ to: [{ address: 'bob@example.com' }] }));
      expect(transport.findByTo('alice@example.com')).toHaveLength(1);
    });

    it('matches case-insensitively', async () => {
      await transport.send(makeRaw({ to: [{ address: 'Alice@Example.COM' }] }));
      expect(transport.findByTo('alice@example.com')).toHaveLength(1);
    });

    it('also matches cc addresses', async () => {
      await transport.send(makeRaw({ cc: [{ address: 'cc@example.com' }] }));
      expect(transport.findByTo('cc@example.com')).toHaveLength(1);
    });
  });

  describe('findBySubject()', () => {
    it('finds messages by subject substring', async () => {
      await transport.send(makeRaw({ subject: 'Welcome to the platform' }));
      await transport.send(makeRaw({ subject: 'Password reset' }));
      expect(transport.findBySubject('Welcome')).toHaveLength(1);
      expect(transport.findBySubject('reset')).toHaveLength(1);
    });

    it('is case-insensitive', async () => {
      await transport.send(makeRaw({ subject: 'Hello World' }));
      expect(transport.findBySubject('hello world')).toHaveLength(1);
    });
  });

  describe('last() / first()', () => {
    it('last() returns the most recent message', async () => {
      await transport.send(makeRaw({ subject: 'First' }));
      await transport.send(makeRaw({ subject: 'Last' }));
      expect(transport.last()!.message.subject).toBe('Last');
    });

    it('first() returns the earliest message', async () => {
      await transport.send(makeRaw({ subject: 'First' }));
      await transport.send(makeRaw({ subject: 'Last' }));
      expect(transport.first()!.message.subject).toBe('First');
    });

    it('last() returns undefined when empty', () => {
      expect(transport.last()).toBeUndefined();
    });
  });

  describe('verify()', () => {
    it('always resolves to true', async () => {
      expect(await transport.verify()).toBe(true);
    });
  });
});
