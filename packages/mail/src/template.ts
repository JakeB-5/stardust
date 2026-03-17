/**
 * @stardust/mail - Template Engine
 *
 * Mustache-like template syntax:
 *   {{variable}}         - HTML-escaped output
 *   {{{raw}}}            - Unescaped (raw) output
 *   {{#if condition}}    - Conditional block
 *   {{else}}             - Else branch
 *   {{/if}}              - End if
 *   {{#unless condition}} - Inverse conditional
 *   {{/unless}}
 *   {{#each list}}       - Iteration
 *   {{/each}}
 *   {{> partialName}}    - Partial inclusion
 *   {{! comment }}       - Comment (no output)
 */

import type { CompiledTemplate, TemplateData, TemplateNode } from './types.js';

// ---------------------------------------------------------------------------
// HTML Escaping
// ---------------------------------------------------------------------------

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#x27;',
  '/': '&#x2F;',
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"'/]/g, (ch) => HTML_ESCAPE_MAP[ch] ?? ch);
}

// ---------------------------------------------------------------------------
// Template Errors
// ---------------------------------------------------------------------------

export class TemplateError extends Error {
  constructor(message: string, public readonly source?: string) {
    super(message);
    this.name = 'TemplateError';
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// ---------------------------------------------------------------------------
// Tokeniser
// ---------------------------------------------------------------------------

type Token =
  | { kind: 'text'; value: string }
  | { kind: 'variable'; raw: boolean; path: string }
  | { kind: 'open-if'; path: string }
  | { kind: 'open-unless'; path: string }
  | { kind: 'open-each'; path: string }
  | { kind: 'else' }
  | { kind: 'close'; tag: string }
  | { kind: 'partial'; name: string }
  | { kind: 'comment' };

const TAG_PATTERN = /\{\{\{([\s\S]+?)\}\}\}|\{\{([\s\S]+?)\}\}/g;

function tokenise(source: string): Token[] {
  const tokens: Token[] = [];
  let lastIndex = 0;

  TAG_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = TAG_PATTERN.exec(source)) !== null) {
    const matchStart = match.index;
    const matchEnd = match.index + match[0].length;

    // Text before this tag
    if (matchStart > lastIndex) {
      tokens.push({ kind: 'text', value: source.slice(lastIndex, matchStart) });
    }
    lastIndex = matchEnd;

    const rawContent = match[1]; // triple-stache
    const normalContent = match[2]; // double-stache

    if (rawContent !== undefined) {
      // {{{ raw }}}
      tokens.push({
        kind: 'variable',
        raw: true,
        path: rawContent.trim(),
      });
    } else if (normalContent !== undefined) {
      const inner = normalContent.trim();

      if (inner.startsWith('!')) {
        // Comment
        tokens.push({ kind: 'comment' });
      } else if (inner.startsWith('#if ')) {
        tokens.push({ kind: 'open-if', path: inner.slice(4).trim() });
      } else if (inner.startsWith('#unless ')) {
        tokens.push({ kind: 'open-unless', path: inner.slice(8).trim() });
      } else if (inner.startsWith('#each ')) {
        tokens.push({ kind: 'open-each', path: inner.slice(6).trim() });
      } else if (inner === 'else') {
        tokens.push({ kind: 'else' });
      } else if (inner.startsWith('/')) {
        tokens.push({ kind: 'close', tag: inner.slice(1).trim() });
      } else if (inner.startsWith('> ')) {
        tokens.push({ kind: 'partial', name: inner.slice(2).trim() });
      } else {
        // Regular variable
        tokens.push({ kind: 'variable', raw: false, path: inner });
      }
    }
  }

  // Trailing text
  if (lastIndex < source.length) {
    tokens.push({ kind: 'text', value: source.slice(lastIndex) });
  }

  return tokens;
}

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

function parse(tokens: Token[]): TemplateNode[] {
  const nodes: TemplateNode[] = [];
  let i = 0;

  function parseNodes(stopAt?: string): TemplateNode[] {
    const result: TemplateNode[] = [];

    while (i < tokens.length) {
      const token = tokens[i]!;

      if (token.kind === 'text') {
        result.push({ type: 'text', value: token.value });
        i++;
      } else if (token.kind === 'comment') {
        i++;
      } else if (token.kind === 'variable') {
        if (token.raw) {
          result.push({ type: 'raw', path: token.path.split('.') });
        } else {
          result.push({ type: 'variable', path: token.path.split('.') });
        }
        i++;
      } else if (token.kind === 'partial') {
        result.push({ type: 'partial', name: token.name });
        i++;
      } else if (token.kind === 'open-if') {
        i++;
        const body = parseNodes('if');
        // Check for else
        let elseBody: TemplateNode[] | undefined;
        if (i < tokens.length && tokens[i]?.kind === 'else') {
          i++;
          elseBody = parseNodes('if-else');
        }
        result.push({
          type: 'if',
          path: token.path.split('.'),
          body,
          elseBody,
        });
      } else if (token.kind === 'open-unless') {
        i++;
        const body = parseNodes('unless');
        result.push({
          type: 'unless',
          path: token.path.split('.'),
          body,
        });
      } else if (token.kind === 'open-each') {
        i++;
        const body = parseNodes('each');
        result.push({
          type: 'each',
          path: token.path.split('.'),
          body,
          itemVar: 'this',
          indexVar: '@index',
        });
      } else if (token.kind === 'else') {
        // Stop when we see else (caller handles it)
        break;
      } else if (token.kind === 'close') {
        i++;
        break;
      } else {
        i++;
      }
    }

    return result;
  }

  i = 0;
  nodes.push(...parseNodes());
  return nodes;
}

// ---------------------------------------------------------------------------
// Resolver — looks up a dot-path in the data context stack
// ---------------------------------------------------------------------------

function resolvePath(path: string[], context: TemplateData[]): unknown {
  if (path.length === 1 && path[0] === 'this') {
    return context[context.length - 1];
  }

  // Walk the context stack from inner to outer
  for (let i = context.length - 1; i >= 0; i--) {
    let value: unknown = context[i];
    let found = true;

    for (const key of path) {
      if (value !== null && value !== undefined && typeof value === 'object') {
        value = (value as Record<string, unknown>)[key];
      } else {
        found = false;
        break;
      }
    }

    if (found && value !== undefined) return value;
  }

  return undefined;
}

function isTruthy(value: unknown): boolean {
  if (value === null || value === undefined || value === false) return false;
  if (typeof value === 'string' && value === '') return false;
  if (typeof value === 'number' && value === 0) return false;
  if (Array.isArray(value) && value.length === 0) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------

function renderNodes(
  nodes: TemplateNode[],
  context: TemplateData[],
  partials: Record<string, CompiledTemplate>
): string {
  let output = '';

  for (const node of nodes) {
    switch (node.type) {
      case 'text': {
        output += node.value;
        break;
      }

      case 'variable': {
        const val = resolvePath(node.path, context);
        if (val !== null && val !== undefined) {
          output += escapeHtml(String(val));
        }
        break;
      }

      case 'raw': {
        const val = resolvePath(node.path, context);
        if (val !== null && val !== undefined) {
          output += String(val);
        }
        break;
      }

      case 'if': {
        const val = resolvePath(node.path, context);
        if (isTruthy(val)) {
          output += renderNodes(node.body, context, partials);
        } else if (node.elseBody) {
          output += renderNodes(node.elseBody, context, partials);
        }
        break;
      }

      case 'unless': {
        const val = resolvePath(node.path, context);
        if (!isTruthy(val)) {
          output += renderNodes(node.body, context, partials);
        }
        break;
      }

      case 'each': {
        const val = resolvePath(node.path, context);
        if (Array.isArray(val)) {
          for (let idx = 0; idx < val.length; idx++) {
            const item = val[idx] as TemplateData;
            const itemContext: TemplateData = {
              ...item,
              '@index': idx,
              '@first': idx === 0,
              '@last': idx === val.length - 1,
              this: item,
            };
            output += renderNodes(node.body, [...context, itemContext], partials);
          }
        }
        break;
      }

      case 'partial': {
        const partial = partials[node.name];
        if (partial) {
          output += renderNodes(partial.nodes, context, partials);
        }
        break;
      }
    }
  }

  return output;
}

// ---------------------------------------------------------------------------
// TemplateEngine
// ---------------------------------------------------------------------------

export class TemplateEngine {
  private _cache = new Map<string, CompiledTemplate>();
  private _partials = new Map<string, CompiledTemplate>();
  private _layout?: CompiledTemplate;
  private _layoutContentVar = 'content';

  // ---------------------------------------------------------------------------
  // Compilation
  // ---------------------------------------------------------------------------

  /**
   * Compile a template string into a reusable CompiledTemplate.
   * The result is cached by the source string.
   */
  compile(source: string): CompiledTemplate {
    const cached = this._cache.get(source);
    if (cached) return cached;

    const tokens = tokenise(source);
    const nodes = parse(tokens);
    const compiled: CompiledTemplate = { source, nodes };
    this._cache.set(source, compiled);
    return compiled;
  }

  /**
   * Compile and immediately render a template with data.
   */
  render(compiled: CompiledTemplate, data: TemplateData = {}): string {
    const partialMap: Record<string, CompiledTemplate> = {};
    for (const [name, tpl] of this._partials) {
      partialMap[name] = tpl;
    }

    let output = renderNodes(compiled.nodes, [data], partialMap);

    // Apply layout if set
    if (this._layout) {
      const layoutData = { ...data, [this._layoutContentVar]: output };
      output = renderNodes(this._layout.nodes, [layoutData], partialMap);
    }

    return output;
  }

  /**
   * Convenience: compile + render in one call.
   */
  renderString(source: string, data: TemplateData = {}): string {
    return this.render(this.compile(source), data);
  }

  // ---------------------------------------------------------------------------
  // Layout / Partials
  // ---------------------------------------------------------------------------

  /**
   * Set a layout (master) template.
   * The body content is injected via {{content}} (or custom variable name).
   */
  setLayout(source: string, contentVar = 'content'): void {
    this._layout = this.compile(source);
    this._layoutContentVar = contentVar;
  }

  /** Remove the current layout */
  clearLayout(): void {
    this._layout = undefined;
  }

  /**
   * Register a named partial template.
   */
  registerPartial(name: string, source: string): void {
    this._partials.set(name, this.compile(source));
  }

  /**
   * Register multiple partials at once.
   */
  registerPartials(partials: Record<string, string>): void {
    for (const [name, source] of Object.entries(partials)) {
      this.registerPartial(name, source);
    }
  }

  /** Remove a named partial */
  removePartial(name: string): boolean {
    return this._partials.delete(name);
  }

  /** Check if a partial is registered */
  hasPartial(name: string): boolean {
    return this._partials.has(name);
  }

  // ---------------------------------------------------------------------------
  // Cache management
  // ---------------------------------------------------------------------------

  /** Clear the compiled template cache */
  clearCache(): void {
    this._cache.clear();
  }

  /** Current cache size */
  get cacheSize(): number {
    return this._cache.size;
  }
}

// ---------------------------------------------------------------------------
// Module-level singleton
// ---------------------------------------------------------------------------

let _defaultEngine: TemplateEngine | null = null;

export function getDefaultEngine(): TemplateEngine {
  if (!_defaultEngine) _defaultEngine = new TemplateEngine();
  return _defaultEngine;
}
