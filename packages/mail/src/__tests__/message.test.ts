/**
 * Tests for MailMessage builder
 */

import { describe, it, expect } from 'vitest';
import {
  MailMessage,
  MailValidationError,
  parseAddress,
  formatAddress,
  isValidEmail,
} from '../message.js';

// ---------------------------------------------------------------------------
// parseAddress
// ---------------------------------------------------------------------------

describe('parseAddress', () => {
  it('parses a plain email address', () => {
    const addr = parseAddress('alice@example.com');
    expect(addr.address).toBe('alice@example.com');
    expect(addr.name).toBeUndefined();
  });

  it('parses "Name <email>" format', () => {
    const addr = parseAddress('Alice Smith <alice@example.com>');
    expect(addr.name).toBe('Alice Smith');
    expect(addr.address).toBe('alice@example.com');
  });

  it('strips surrounding quotes from the display name', () => {
    const addr = parseAddress('"Alice Smith" <alice@example.com>');
    expect(addr.name).toBe('Alice Smith');
  });

  it('lowercases the email address', () => {
    const addr = parseAddress('Alice@EXAMPLE.COM');
    expect(addr.address).toBe('alice@example.com');
  });

  it('returns an EmailAddress object unchanged', () => {
    const input = { name: 'Bob', address: 'bob@example.com' };
    const addr = parseAddress(input);
    expect(addr).toBe(input);
  });

  it('trims whitespace from address', () => {
    const addr = parseAddress('  bob@example.com  ');
    expect(addr.address).toBe('bob@example.com');
  });
});

// ---------------------------------------------------------------------------
// formatAddress
// ---------------------------------------------------------------------------

describe('formatAddress', () => {
  it('formats address with name', () => {
    expect(formatAddress({ name: 'Alice', address: 'alice@example.com' }))
      .toBe('Alice <alice@example.com>');
  });

  it('formats address without name', () => {
    expect(formatAddress({ address: 'alice@example.com' }))
      .toBe('alice@example.com');
  });

  it('wraps name in quotes if it contains a comma', () => {
    expect(formatAddress({ name: 'Smith, Alice', address: 'alice@example.com' }))
      .toBe('"Smith, Alice" <alice@example.com>');
  });
});

// ---------------------------------------------------------------------------
// isValidEmail
// ---------------------------------------------------------------------------

describe('isValidEmail', () => {
  it('accepts standard email addresses', () => {
    expect(isValidEmail('alice@example.com')).toBe(true);
    expect(isValidEmail('user.name+tag@sub.domain.org')).toBe(true);
  });

  it('rejects strings without @', () => {
    expect(isValidEmail('notanemail')).toBe(false);
  });

  it('rejects strings without domain', () => {
    expect(isValidEmail('alice@')).toBe(false);
  });

  it('rejects strings with spaces', () => {
    expect(isValidEmail('alice @example.com')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// MailMessage builder
// ---------------------------------------------------------------------------

describe('MailMessage', () => {
  function validMessage() {
    return new MailMessage()
      .from('sender@example.com')
      .to('recipient@example.com')
      .subject('Hello')
      .text('Body text');
  }

  describe('build()', () => {
    it('builds a valid message with required fields', () => {
      const raw = validMessage().build();
      expect(raw.to[0]!.address).toBe('recipient@example.com');
      expect(raw.subject).toBe('Hello');
      expect(raw.text).toBe('Body text');
    });

    it('throws when no to recipient is set', () => {
      expect(() =>
        new MailMessage().from('a@a.com').subject('x').text('y').build()
      ).toThrow(MailValidationError);
    });

    it('throws when subject is empty', () => {
      expect(() =>
        new MailMessage().from('a@a.com').to('b@b.com').text('y').build()
      ).toThrow(MailValidationError);
    });

    it('throws when neither text nor html is set', () => {
      expect(() =>
        new MailMessage().from('a@a.com').to('b@b.com').subject('x').build()
      ).toThrow(MailValidationError);
    });
  });

  describe('from()', () => {
    it('sets the from address from a string', () => {
      const raw = validMessage().build();
      expect(raw.from?.address).toBe('sender@example.com');
    });

    it('sets the from address with display name', () => {
      const raw = new MailMessage()
        .from('Alice <alice@example.com>')
        .to('b@b.com')
        .subject('x')
        .text('y')
        .build();
      expect(raw.from?.name).toBe('Alice');
      expect(raw.from?.address).toBe('alice@example.com');
    });

    it('throws on invalid email', () => {
      expect(() => new MailMessage().from('not-an-email')).toThrow(MailValidationError);
    });
  });

  describe('to() / cc() / bcc()', () => {
    it('accepts multiple to recipients as array', () => {
      const raw = new MailMessage()
        .from('a@a.com')
        .to(['b@b.com', 'c@c.com'])
        .subject('x')
        .text('y')
        .build();
      expect(raw.to).toHaveLength(2);
    });

    it('accumulates multiple to() calls', () => {
      const raw = new MailMessage()
        .from('a@a.com')
        .to('b@b.com')
        .to('c@c.com')
        .subject('x')
        .text('y')
        .build();
      expect(raw.to).toHaveLength(2);
    });

    it('sets cc recipients', () => {
      const raw = validMessage().cc('cc@example.com').build();
      expect(raw.cc[0]!.address).toBe('cc@example.com');
    });

    it('sets bcc recipients', () => {
      const raw = validMessage().bcc('bcc@example.com').build();
      expect(raw.bcc[0]!.address).toBe('bcc@example.com');
    });

    it('throws on invalid cc email', () => {
      expect(() => new MailMessage().cc('invalid')).toThrow(MailValidationError);
    });
  });

  describe('replyTo()', () => {
    it('sets reply-to address', () => {
      const raw = validMessage().replyTo('reply@example.com').build();
      expect(raw.replyTo?.address).toBe('reply@example.com');
    });
  });

  describe('subject() / text() / html()', () => {
    it('sets subject', () => {
      const raw = validMessage().build();
      expect(raw.subject).toBe('Hello');
    });

    it('sets html body', () => {
      const raw = new MailMessage()
        .from('a@a.com')
        .to('b@b.com')
        .subject('x')
        .html('<p>Hello</p>')
        .build();
      expect(raw.html).toBe('<p>Hello</p>');
    });

    it('allows both text and html', () => {
      const raw = validMessage().html('<p>HTML</p>').build();
      expect(raw.text).toBe('Body text');
      expect(raw.html).toBe('<p>HTML</p>');
    });
  });

  describe('attach() / embed()', () => {
    it('attaches a file', () => {
      const raw = validMessage()
        .attach({ filename: 'file.txt', content: 'hello', contentType: 'text/plain' })
        .build();
      expect(raw.attachments).toHaveLength(1);
      expect(raw.attachments[0]!.filename).toBe('file.txt');
    });

    it('embeds an inline attachment', () => {
      const raw = validMessage()
        .embed({ filename: 'logo.png', content: Buffer.from('img'), contentType: 'image/png' }, 'logo')
        .build();
      expect(raw.inlineAttachments).toHaveLength(1);
      expect(raw.inlineAttachments[0]!.cid).toBe('logo');
    });
  });

  describe('header() / headers()', () => {
    it('sets a single custom header', () => {
      const raw = validMessage().header('X-Custom', 'value').build();
      expect(raw.headers['X-Custom']).toBe('value');
    });

    it('sets multiple headers at once', () => {
      const raw = validMessage()
        .headers({ 'X-A': '1', 'X-B': '2' })
        .build();
      expect(raw.headers['X-A']).toBe('1');
      expect(raw.headers['X-B']).toBe('2');
    });
  });

  describe('priority()', () => {
    it('defaults to normal priority', () => {
      const raw = validMessage().build();
      expect(raw.priority).toBe('normal');
    });

    it('sets high priority', () => {
      const raw = validMessage().priority('high').build();
      expect(raw.priority).toBe('high');
    });

    it('sets low priority', () => {
      const raw = validMessage().priority('low').build();
      expect(raw.priority).toBe('low');
    });
  });

  describe('fromRaw()', () => {
    it('reconstructs a MailMessage from a RawMessage', () => {
      const original = validMessage().cc('cc@x.com').build();
      const rebuilt = MailMessage.fromRaw(original);
      expect(rebuilt.getTo()).toHaveLength(1);
      expect(rebuilt.getCc()).toHaveLength(1);
      expect(rebuilt.getSubject()).toBe('Hello');
    });
  });

  describe('accessors', () => {
    it('returns snapshots (not internal references)', () => {
      const msg = validMessage();
      const to1 = msg.getTo();
      msg.to('extra@x.com');
      expect(msg.getTo()).toHaveLength(2);
      expect(to1).toHaveLength(1); // snapshot unchanged
    });
  });
});
