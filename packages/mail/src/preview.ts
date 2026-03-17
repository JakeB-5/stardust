/**
 * @stardust/mail - Email Preview
 *
 * Renders emails to HTML for browser preview. Keeps a dev-mode list
 * of sent emails and can generate a standalone HTML preview page.
 */

import type { RawMessage, PreviewEmail } from './types.js';
import { formatAddress } from './message.js';

// ---------------------------------------------------------------------------
// Preview ID generator
// ---------------------------------------------------------------------------

let _previewCounter = 0;

function nextPreviewId(): string {
  return `preview-${Date.now().toString(36)}-${(++_previewCounter).toString(36)}`;
}

// ---------------------------------------------------------------------------
// CSS for preview page
// ---------------------------------------------------------------------------

const PREVIEW_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
         background: #f5f5f5; color: #333; }
  .sidebar { position: fixed; top: 0; left: 0; width: 280px; height: 100vh;
             background: #1e1e2e; color: #cdd6f4; overflow-y: auto; }
  .sidebar h1 { padding: 16px; font-size: 14px; font-weight: 600;
                border-bottom: 1px solid #313244; color: #89b4fa; }
  .mail-list { list-style: none; }
  .mail-item { padding: 12px 16px; cursor: pointer; border-bottom: 1px solid #313244;
               transition: background 0.15s; }
  .mail-item:hover, .mail-item.active { background: #313244; }
  .mail-item .subject { font-size: 13px; font-weight: 500; white-space: nowrap;
                        overflow: hidden; text-overflow: ellipsis; color: #cdd6f4; }
  .mail-item .meta { font-size: 11px; color: #6c7086; margin-top: 3px; }
  .main { margin-left: 280px; height: 100vh; display: flex; flex-direction: column; }
  .header { background: #fff; border-bottom: 1px solid #e0e0e0; padding: 16px 24px; }
  .header-row { display: flex; align-items: baseline; gap: 8px; margin-bottom: 4px; }
  .header-label { font-size: 11px; font-weight: 600; color: #888; min-width: 60px; }
  .header-value { font-size: 13px; color: #333; }
  .subject-line { font-size: 18px; font-weight: 600; margin-bottom: 12px; }
  .tab-bar { display: flex; gap: 0; border-bottom: 1px solid #e0e0e0; background: #fafafa; }
  .tab { padding: 8px 20px; font-size: 13px; cursor: pointer; border-bottom: 2px solid transparent;
         color: #666; }
  .tab.active { border-bottom-color: #89b4fa; color: #1a1a2e; font-weight: 500; }
  .frame { flex: 1; border: none; width: 100%; }
  .empty { display: flex; align-items: center; justify-content: center;
           height: 100%; color: #aaa; font-size: 16px; }
  .badge { display: inline-block; background: #89b4fa; color: #1e1e2e; border-radius: 10px;
           padding: 1px 6px; font-size: 11px; margin-left: 6px; }
`;

// ---------------------------------------------------------------------------
// EmailPreview class
// ---------------------------------------------------------------------------

export class EmailPreview {
  private readonly _emails: PreviewEmail[] = [];
  private readonly _maxItems: number;

  constructor(maxItems = 100) {
    this._maxItems = maxItems;
  }

  // ---------------------------------------------------------------------------
  // Record emails
  // ---------------------------------------------------------------------------

  /**
   * Add an email to the preview list.
   */
  add(message: RawMessage): PreviewEmail {
    const id = nextPreviewId();
    const renderedHtml = this._renderEmailHtml(message);

    const preview: PreviewEmail = {
      id,
      timestamp: new Date(),
      message,
      renderedHtml,
    };

    this._emails.unshift(preview); // newest first

    // Trim if over limit
    if (this._emails.length > this._maxItems) {
      this._emails.length = this._maxItems;
    }

    return preview;
  }

  /**
   * Get all preview emails (newest first).
   */
  getAll(): PreviewEmail[] {
    return [...this._emails];
  }

  /**
   * Find a preview by ID.
   */
  findById(id: string): PreviewEmail | undefined {
    return this._emails.find((e) => e.id === id);
  }

  /**
   * Number of stored previews.
   */
  get count(): number {
    return this._emails.length;
  }

  /**
   * Clear all stored previews.
   */
  clear(): void {
    this._emails.length = 0;
  }

  // ---------------------------------------------------------------------------
  // HTML Rendering
  // ---------------------------------------------------------------------------

  /**
   * Render a single email to a self-contained HTML string.
   */
  private _renderEmailHtml(message: RawMessage): string {
    const body = message.html ?? this._textToHtml(message.text ?? '');
    return body;
  }

  /**
   * Convert plain text to basic HTML.
   */
  private _textToHtml(text: string): string {
    const escaped = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    return `<pre style="font-family: monospace; white-space: pre-wrap; padding: 16px;">${escaped}</pre>`;
  }

  /**
   * Generate the full preview UI as a standalone HTML page.
   * Can be served by a development HTTP server.
   */
  generatePreviewPage(): string {
    const emailListItems = this._emails
      .map((e) => {
        const toAddr = e.message.to.map(formatAddress).join(', ') || '(no recipient)';
        const time = e.timestamp.toLocaleTimeString();
        return `<li class="mail-item" data-id="${e.id}" onclick="selectEmail('${e.id}')">
          <div class="subject">${escapeAttr(e.message.subject || '(no subject)')}</div>
          <div class="meta">${escapeAttr(toAddr)} &bull; ${time}</div>
        </li>`;
      })
      .join('\n');

    const emailDataJson = JSON.stringify(
      Object.fromEntries(
        this._emails.map((e) => [
          e.id,
          {
            subject: e.message.subject,
            from: e.message.from ? formatAddress(e.message.from) : '',
            to: e.message.to.map(formatAddress).join(', '),
            cc: e.message.cc.map(formatAddress).join(', '),
            bcc: e.message.bcc.map(formatAddress).join(', '),
            replyTo: e.message.replyTo ? formatAddress(e.message.replyTo) : '',
            html: e.renderedHtml,
            text: e.message.text ?? '',
            priority: e.message.priority,
            attachments: e.message.attachments.length,
            timestamp: e.timestamp.toISOString(),
          },
        ])
      )
    );

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Mail Preview — @stardust/mail</title>
  <style>${PREVIEW_CSS}</style>
</head>
<body>
  <nav class="sidebar">
    <h1>📬 Mail Preview <span class="badge">${this._emails.length}</span></h1>
    <ul class="mail-list" id="mailList">${emailListItems}</ul>
  </nav>
  <div class="main" id="main">
    <div class="empty" id="emptyState">Select an email to preview</div>
    <div id="emailView" style="display:none; flex-direction:column; height:100%;">
      <div class="header" id="emailHeader"></div>
      <div class="tab-bar">
        <div class="tab active" onclick="switchTab('html')">HTML</div>
        <div class="tab" onclick="switchTab('text')">Text</div>
        <div class="tab" onclick="switchTab('raw')">Raw</div>
      </div>
      <iframe class="frame" id="htmlFrame" sandbox="allow-same-origin"></iframe>
      <div id="textView" style="display:none; flex:1; overflow:auto; padding:16px;">
        <pre id="textContent" style="white-space:pre-wrap; font-size:13px;"></pre>
      </div>
      <div id="rawView" style="display:none; flex:1; overflow:auto; padding:16px;">
        <pre id="rawContent" style="white-space:pre-wrap; font-size:12px; color:#555;"></pre>
      </div>
    </div>
  </div>
  <script>
    const emails = ${emailDataJson};
    let activeId = null;
    let activeTab = 'html';

    function selectEmail(id) {
      activeId = id;
      const e = emails[id];
      if (!e) return;

      // Update sidebar active state
      document.querySelectorAll('.mail-item').forEach(el => el.classList.remove('active'));
      const item = document.querySelector('[data-id="' + id + '"]');
      if (item) item.classList.add('active');

      // Render header
      const header = document.getElementById('emailHeader');
      header.innerHTML = [
        '<div class="subject-line">' + esc(e.subject || '(no subject)') + '</div>',
        row('From', e.from),
        row('To', e.to),
        e.cc ? row('Cc', e.cc) : '',
        e.bcc ? row('Bcc', e.bcc) : '',
        row('Date', new Date(e.timestamp).toLocaleString()),
        e.attachments ? row('Attachments', e.attachments + ' file(s)') : '',
      ].filter(Boolean).join('');

      // Render content tabs
      const frame = document.getElementById('htmlFrame');
      frame.srcdoc = e.html || '<p style="padding:16px;color:#999;">No HTML body</p>';
      document.getElementById('textContent').textContent = e.text || '(no plain text)';
      document.getElementById('rawContent').textContent = JSON.stringify(e, null, 2);

      document.getElementById('emptyState').style.display = 'none';
      document.getElementById('emailView').style.display = 'flex';
      switchTab(activeTab);
    }

    function switchTab(tab) {
      activeTab = tab;
      document.querySelectorAll('.tab').forEach(el => el.classList.remove('active'));
      event.target.classList.add('active');
      document.getElementById('htmlFrame').style.display = tab === 'html' ? 'block' : 'none';
      document.getElementById('textView').style.display = tab === 'text' ? 'flex' : 'none';
      document.getElementById('rawView').style.display = tab === 'raw' ? 'flex' : 'none';
    }

    function row(label, value) {
      if (!value) return '';
      return '<div class="header-row"><span class="header-label">' + label + '</span>' +
             '<span class="header-value">' + esc(value) + '</span></div>';
    }

    function esc(s) {
      return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
                      .replace(/"/g,'&quot;');
    }

    // Auto-select first email if present
    const firstId = Object.keys(emails)[0];
    if (firstId) selectEmail(firstId);
  </script>
</body>
</html>`;
  }

  /**
   * Generate a simple HTTP request handler function.
   * Returns { status, headers, body } shaped response.
   * Can be wired into any HTTP framework.
   */
  handleRequest(pathname: string): { status: number; headers: Record<string, string>; body: string } {
    if (pathname === '/' || pathname === '/preview') {
      const html = this.generatePreviewPage();
      return {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
        body: html,
      };
    }

    if (pathname.startsWith('/preview/')) {
      const id = pathname.slice('/preview/'.length);
      const email = this.findById(id);
      if (!email) {
        return { status: 404, headers: {}, body: 'Not found' };
      }
      return {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: email.id,
          timestamp: email.timestamp,
          subject: email.message.subject,
          from: email.message.from,
          to: email.message.to,
          cc: email.message.cc,
          bcc: email.message.bcc,
          html: email.renderedHtml,
          text: email.message.text,
        }),
      };
    }

    if (pathname === '/preview/list') {
      return {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          this._emails.map((e) => ({
            id: e.id,
            timestamp: e.timestamp,
            subject: e.message.subject,
            from: e.message.from ? formatAddress(e.message.from) : null,
            to: e.message.to.map(formatAddress),
          }))
        ),
      };
    }

    return { status: 404, headers: {}, body: 'Not found' };
  }
}

// ---------------------------------------------------------------------------
// Utility
// ---------------------------------------------------------------------------

function escapeAttr(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
