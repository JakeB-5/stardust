/**
 * @stardust/graphql - Query Parser
 *
 * Hand-written lexer + recursive-descent parser for the GraphQL query language.
 * Produces a typed AST from a query string.
 */

// ---------------------------------------------------------------------------
// Token types
// ---------------------------------------------------------------------------

export const TokenKind = {
  EOF: 'EOF',
  BANG: 'BANG',               // !
  DOLLAR: 'DOLLAR',           // $
  AMP: 'AMP',                 // &
  PAREN_L: 'PAREN_L',         // (
  PAREN_R: 'PAREN_R',         // )
  SPREAD: 'SPREAD',           // ...
  COLON: 'COLON',             // :
  EQUALS: 'EQUALS',           // =
  AT: 'AT',                   // @
  BRACKET_L: 'BRACKET_L',     // [
  BRACKET_R: 'BRACKET_R',     // ]
  BRACE_L: 'BRACE_L',         // {
  BRACE_R: 'BRACE_R',         // }
  PIPE: 'PIPE',               // |
  NAME: 'NAME',               // identifier
  INT: 'INT',                 // integer literal
  FLOAT: 'FLOAT',             // float literal
  STRING: 'STRING',           // string literal
  BLOCK_STRING: 'BLOCK_STRING', // block string """..."""
  COMMENT: 'COMMENT',         // # comment
} as const;

export type TokenKindValue = (typeof TokenKind)[keyof typeof TokenKind];

export interface Token {
  kind: TokenKindValue;
  value: string;
  line: number;
  column: number;
  start: number;
  end: number;
}

// ---------------------------------------------------------------------------
// AST node types
// ---------------------------------------------------------------------------

export interface Location {
  start: number;
  end: number;
  line: number;
  column: number;
}

export interface DocumentNode {
  kind: 'Document';
  definitions: DefinitionNode[];
  loc?: Location;
}

export type DefinitionNode =
  | OperationDefinitionNode
  | FragmentDefinitionNode;

export interface OperationDefinitionNode {
  kind: 'OperationDefinition';
  operation: 'query' | 'mutation' | 'subscription';
  name?: NameNode;
  variableDefinitions: VariableDefinitionNode[];
  directives: DirectiveNode[];
  selectionSet: SelectionSetNode;
  loc?: Location;
}

export interface FragmentDefinitionNode {
  kind: 'FragmentDefinition';
  name: NameNode;
  typeCondition: NamedTypeNode;
  directives: DirectiveNode[];
  selectionSet: SelectionSetNode;
  loc?: Location;
}

export interface NameNode {
  kind: 'Name';
  value: string;
  loc?: Location;
}

export interface VariableDefinitionNode {
  kind: 'VariableDefinition';
  variable: VariableNode;
  type: TypeNode;
  defaultValue?: ValueNode;
  directives: DirectiveNode[];
  loc?: Location;
}

export interface VariableNode {
  kind: 'Variable';
  name: NameNode;
  loc?: Location;
}

export interface SelectionSetNode {
  kind: 'SelectionSet';
  selections: SelectionNode[];
  loc?: Location;
}

export type SelectionNode =
  | FieldNode
  | FragmentSpreadNode
  | InlineFragmentNode;

export interface FieldNode {
  kind: 'Field';
  alias?: NameNode;
  name: NameNode;
  arguments: ArgumentNode[];
  directives: DirectiveNode[];
  selectionSet?: SelectionSetNode;
  loc?: Location;
}

export interface FragmentSpreadNode {
  kind: 'FragmentSpread';
  name: NameNode;
  directives: DirectiveNode[];
  loc?: Location;
}

export interface InlineFragmentNode {
  kind: 'InlineFragment';
  typeCondition?: NamedTypeNode;
  directives: DirectiveNode[];
  selectionSet: SelectionSetNode;
  loc?: Location;
}

export interface ArgumentNode {
  kind: 'Argument';
  name: NameNode;
  value: ValueNode;
  loc?: Location;
}

export interface DirectiveNode {
  kind: 'Directive';
  name: NameNode;
  arguments: ArgumentNode[];
  loc?: Location;
}

// ---------------------------------------------------------------------------
// Type nodes
// ---------------------------------------------------------------------------

export type TypeNode = NamedTypeNode | ListTypeNode | NonNullTypeNode;

export interface NamedTypeNode {
  kind: 'NamedType';
  name: NameNode;
  loc?: Location;
}

export interface ListTypeNode {
  kind: 'ListType';
  type: TypeNode;
  loc?: Location;
}

export interface NonNullTypeNode {
  kind: 'NonNullType';
  type: NamedTypeNode | ListTypeNode;
  loc?: Location;
}

// ---------------------------------------------------------------------------
// Value nodes
// ---------------------------------------------------------------------------

export type ValueNode =
  | VariableNode
  | IntValueNode
  | FloatValueNode
  | StringValueNode
  | BooleanValueNode
  | NullValueNode
  | EnumValueNode
  | ListValueNode
  | ObjectValueNode;

export interface IntValueNode { kind: 'IntValue'; value: string; loc?: Location; }
export interface FloatValueNode { kind: 'FloatValue'; value: string; loc?: Location; }
export interface StringValueNode { kind: 'StringValue'; value: string; block?: boolean; loc?: Location; }
export interface BooleanValueNode { kind: 'BooleanValue'; value: boolean; loc?: Location; }
export interface NullValueNode { kind: 'NullValue'; loc?: Location; }
export interface EnumValueNode { kind: 'EnumValue'; value: string; loc?: Location; }
export interface ListValueNode { kind: 'ListValue'; values: ValueNode[]; loc?: Location; }
export interface ObjectValueNode { kind: 'ObjectValue'; fields: ObjectFieldNode[]; loc?: Location; }
export interface ObjectFieldNode { kind: 'ObjectField'; name: NameNode; value: ValueNode; loc?: Location; }

// ---------------------------------------------------------------------------
// Parse error
// ---------------------------------------------------------------------------

export class GraphQLSyntaxError extends Error {
  readonly line: number;
  readonly column: number;
  readonly position: number;

  constructor(message: string, line: number, column: number, position: number) {
    super(`Syntax Error: ${message} (${line}:${column})`);
    this.name = 'GraphQLSyntaxError';
    this.line = line;
    this.column = column;
    this.position = position;
  }
}

// ---------------------------------------------------------------------------
// Lexer
// ---------------------------------------------------------------------------

const PUNCTUATOR_MAP: Record<string, TokenKindValue> = {
  '!': TokenKind.BANG,
  '$': TokenKind.DOLLAR,
  '&': TokenKind.AMP,
  '(': TokenKind.PAREN_L,
  ')': TokenKind.PAREN_R,
  ':': TokenKind.COLON,
  '=': TokenKind.EQUALS,
  '@': TokenKind.AT,
  '[': TokenKind.BRACKET_L,
  ']': TokenKind.BRACKET_R,
  '{': TokenKind.BRACE_L,
  '}': TokenKind.BRACE_R,
  '|': TokenKind.PIPE,
};

export class Lexer {
  private readonly _source: string;
  private _pos: number = 0;
  private _line: number = 1;
  private _lineStart: number = 0;
  private _peeked: Token | null = null;

  constructor(source: string) {
    this._source = source;
  }

  private _column(): number {
    return this._pos - this._lineStart + 1;
  }

  private _loc(start: number, startLine: number, startCol: number): Location {
    return { start, end: this._pos, line: startLine, column: startCol };
  }

  peek(): Token {
    if (!this._peeked) {
      this._peeked = this._readNext();
    }
    return this._peeked;
  }

  next(): Token {
    if (this._peeked) {
      const t = this._peeked;
      this._peeked = null;
      return t;
    }
    return this._readNext();
  }

  private _readNext(): Token {
    // Skip whitespace, commas, and comments
    while (this._pos < this._source.length) {
      const ch = this._source[this._pos]!;
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === ',') {
        this._pos++;
        continue;
      }
      if (ch === '\n') {
        this._pos++;
        this._line++;
        this._lineStart = this._pos;
        continue;
      }
      if (ch === '#') {
        // Comment: skip to end of line
        while (this._pos < this._source.length && this._source[this._pos] !== '\n') {
          this._pos++;
        }
        continue;
      }
      break;
    }

    if (this._pos >= this._source.length) {
      return {
        kind: TokenKind.EOF,
        value: '',
        line: this._line,
        column: this._column(),
        start: this._pos,
        end: this._pos,
      };
    }

    const start = this._pos;
    const startLine = this._line;
    const startCol = this._column();
    const ch = this._source[this._pos]!;

    // Block string """
    if (ch === '"' && this._source[this._pos + 1] === '"' && this._source[this._pos + 2] === '"') {
      return this._readBlockString(start, startLine, startCol);
    }

    // Regular string
    if (ch === '"') {
      return this._readString(start, startLine, startCol);
    }

    // Spread ...
    if (ch === '.' && this._source[this._pos + 1] === '.' && this._source[this._pos + 2] === '.') {
      this._pos += 3;
      return { kind: TokenKind.SPREAD, value: '...', line: startLine, column: startCol, start, end: this._pos };
    }

    // Single-char punctuators
    if (PUNCTUATOR_MAP[ch]) {
      this._pos++;
      return { kind: PUNCTUATOR_MAP[ch]!, value: ch, line: startLine, column: startCol, start, end: this._pos };
    }

    // Numbers
    if (ch === '-' || (ch >= '0' && ch <= '9')) {
      return this._readNumber(start, startLine, startCol);
    }

    // Names (identifiers)
    if (ch === '_' || (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) {
      return this._readName(start, startLine, startCol);
    }

    throw new GraphQLSyntaxError(`Unexpected character: ${ch}`, startLine, startCol, start);
  }

  private _readName(start: number, line: number, column: number): Token {
    while (this._pos < this._source.length) {
      const c = this._source[this._pos]!;
      if (c === '_' || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')) {
        this._pos++;
      } else {
        break;
      }
    }
    return {
      kind: TokenKind.NAME,
      value: this._source.slice(start, this._pos),
      line,
      column,
      start,
      end: this._pos,
    };
  }

  private _readNumber(start: number, line: number, column: number): Token {
    let isFloat = false;
    if (this._source[this._pos] === '-') this._pos++;
    if (this._source[this._pos] === '0') {
      this._pos++;
    } else {
      while (this._pos < this._source.length && this._source[this._pos]! >= '0' && this._source[this._pos]! <= '9') {
        this._pos++;
      }
    }
    if (this._pos < this._source.length && this._source[this._pos] === '.') {
      isFloat = true;
      this._pos++;
      while (this._pos < this._source.length && this._source[this._pos]! >= '0' && this._source[this._pos]! <= '9') {
        this._pos++;
      }
    }
    if (this._pos < this._source.length && (this._source[this._pos] === 'e' || this._source[this._pos] === 'E')) {
      isFloat = true;
      this._pos++;
      if (this._source[this._pos] === '+' || this._source[this._pos] === '-') this._pos++;
      while (this._pos < this._source.length && this._source[this._pos]! >= '0' && this._source[this._pos]! <= '9') {
        this._pos++;
      }
    }
    return {
      kind: isFloat ? TokenKind.FLOAT : TokenKind.INT,
      value: this._source.slice(start, this._pos),
      line,
      column,
      start,
      end: this._pos,
    };
  }

  private _readString(start: number, line: number, column: number): Token {
    this._pos++; // skip opening "
    let value = '';
    while (this._pos < this._source.length) {
      const c = this._source[this._pos]!;
      if (c === '"') {
        this._pos++;
        break;
      }
      if (c === '\n' || c === '\r') {
        throw new GraphQLSyntaxError('Unterminated string', line, column, start);
      }
      if (c === '\\') {
        this._pos++;
        const esc = this._source[this._pos];
        switch (esc) {
          case '"': value += '"'; break;
          case '\\': value += '\\'; break;
          case '/': value += '/'; break;
          case 'b': value += '\b'; break;
          case 'f': value += '\f'; break;
          case 'n': value += '\n'; break;
          case 'r': value += '\r'; break;
          case 't': value += '\t'; break;
          case 'u': {
            const hex = this._source.slice(this._pos + 1, this._pos + 5);
            value += String.fromCharCode(parseInt(hex, 16));
            this._pos += 4;
            break;
          }
          default:
            throw new GraphQLSyntaxError(`Invalid escape: \\${esc ?? ''}`, line, column, start);
        }
        this._pos++;
      } else {
        value += c;
        this._pos++;
      }
    }
    return { kind: TokenKind.STRING, value, line, column, start, end: this._pos };
  }

  private _readBlockString(start: number, line: number, column: number): Token {
    this._pos += 3; // skip """
    let raw = '';
    while (this._pos < this._source.length) {
      if (
        this._source[this._pos] === '"' &&
        this._source[this._pos + 1] === '"' &&
        this._source[this._pos + 2] === '"'
      ) {
        this._pos += 3;
        break;
      }
      if (this._source[this._pos] === '\n') {
        this._line++;
        this._lineStart = this._pos + 1;
      }
      raw += this._source[this._pos];
      this._pos++;
    }
    return { kind: TokenKind.BLOCK_STRING, value: dedentBlockString(raw), line, column, start, end: this._pos };
  }
}

function dedentBlockString(raw: string): string {
  const lines = raw.split('\n');
  let commonIndent: number | null = null;
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]!;
    const indent = line.search(/\S/);
    if (indent !== -1 && (commonIndent === null || indent < commonIndent)) {
      commonIndent = indent;
    }
  }
  if (commonIndent !== null) {
    for (let i = 1; i < lines.length; i++) {
      lines[i] = lines[i]!.slice(commonIndent);
    }
  }
  // Trim leading/trailing blank lines
  while (lines.length > 0 && lines[0]!.trim() === '') lines.shift();
  while (lines.length > 0 && lines[lines.length - 1]!.trim() === '') lines.pop();
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

export class Parser {
  private readonly _lexer: Lexer;
  private readonly _source: string;

  constructor(source: string) {
    this._source = source;
    this._lexer = new Lexer(source);
  }

  parse(): DocumentNode {
    const start = this._lexer.peek().start;
    const definitions: DefinitionNode[] = [];
    while (this._lexer.peek().kind !== TokenKind.EOF) {
      definitions.push(this._parseDefinition());
    }
    return { kind: 'Document', definitions, loc: { start, end: this._lexer.peek().end, line: 1, column: 1 } };
  }

  private _parseDefinition(): DefinitionNode {
    const tok = this._lexer.peek();
    if (tok.kind === TokenKind.NAME) {
      switch (tok.value) {
        case 'query':
        case 'mutation':
        case 'subscription':
          return this._parseOperationDefinition();
        case 'fragment':
          return this._parseFragmentDefinition();
        default:
          throw new GraphQLSyntaxError(`Unexpected name: ${tok.value}`, tok.line, tok.column, tok.start);
      }
    }
    // Shorthand query: { ... }
    if (tok.kind === TokenKind.BRACE_L) {
      return this._parseShorthandQuery();
    }
    throw new GraphQLSyntaxError(`Unexpected token: ${tok.kind}`, tok.line, tok.column, tok.start);
  }

  private _parseShorthandQuery(): OperationDefinitionNode {
    const start = this._lexer.peek().start;
    const startTok = this._lexer.peek();
    const selectionSet = this._parseSelectionSet();
    return {
      kind: 'OperationDefinition',
      operation: 'query',
      variableDefinitions: [],
      directives: [],
      selectionSet,
      loc: { start, end: this._lexer.peek().start, line: startTok.line, column: startTok.column },
    };
  }

  private _parseOperationDefinition(): OperationDefinitionNode {
    const start = this._lexer.peek().start;
    const startTok = this._lexer.peek();
    const opToken = this._expectToken(TokenKind.NAME);
    const operation = opToken.value as 'query' | 'mutation' | 'subscription';
    let name: NameNode | undefined;
    let variableDefinitions: VariableDefinitionNode[] = [];
    const directives: DirectiveNode[] = [];

    if (this._lexer.peek().kind === TokenKind.NAME) {
      name = this._parseName();
    }
    if (this._lexer.peek().kind === TokenKind.PAREN_L) {
      variableDefinitions = this._parseVariableDefinitions();
    }
    directives.push(...this._parseDirectives());
    const selectionSet = this._parseSelectionSet();
    return {
      kind: 'OperationDefinition',
      operation,
      name,
      variableDefinitions,
      directives,
      selectionSet,
      loc: { start, end: this._lexer.peek().start, line: startTok.line, column: startTok.column },
    };
  }

  private _parseFragmentDefinition(): FragmentDefinitionNode {
    const start = this._lexer.peek().start;
    const startTok = this._lexer.peek();
    this._expectKeyword('fragment');
    const name = this._parseName();
    if (name.value === 'on') {
      throw new GraphQLSyntaxError('Fragment cannot be named "on"', startTok.line, startTok.column, startTok.start);
    }
    this._expectKeyword('on');
    const typeCondition: NamedTypeNode = { kind: 'NamedType', name: this._parseName() };
    const directives = this._parseDirectives();
    const selectionSet = this._parseSelectionSet();
    return {
      kind: 'FragmentDefinition',
      name,
      typeCondition,
      directives,
      selectionSet,
      loc: { start, end: this._lexer.peek().start, line: startTok.line, column: startTok.column },
    };
  }

  private _parseVariableDefinitions(): VariableDefinitionNode[] {
    this._expectToken(TokenKind.PAREN_L);
    const defs: VariableDefinitionNode[] = [];
    while (this._lexer.peek().kind !== TokenKind.PAREN_R) {
      defs.push(this._parseVariableDefinition());
    }
    this._expectToken(TokenKind.PAREN_R);
    return defs;
  }

  private _parseVariableDefinition(): VariableDefinitionNode {
    const start = this._lexer.peek().start;
    const startTok = this._lexer.peek();
    const variable = this._parseVariable();
    this._expectToken(TokenKind.COLON);
    const type = this._parseTypeRef();
    let defaultValue: ValueNode | undefined;
    if (this._lexer.peek().kind === TokenKind.EQUALS) {
      this._lexer.next();
      defaultValue = this._parseValue(true);
    }
    const directives = this._parseDirectives();
    return {
      kind: 'VariableDefinition',
      variable,
      type,
      defaultValue,
      directives,
      loc: { start, end: this._lexer.peek().start, line: startTok.line, column: startTok.column },
    };
  }

  private _parseVariable(): VariableNode {
    const start = this._lexer.peek().start;
    const startTok = this._lexer.peek();
    this._expectToken(TokenKind.DOLLAR);
    const name = this._parseName();
    return { kind: 'Variable', name, loc: { start, end: this._lexer.peek().start, line: startTok.line, column: startTok.column } };
  }

  private _parseSelectionSet(): SelectionSetNode {
    const start = this._lexer.peek().start;
    const startTok = this._lexer.peek();
    this._expectToken(TokenKind.BRACE_L);
    const selections: SelectionNode[] = [];
    while (this._lexer.peek().kind !== TokenKind.BRACE_R) {
      selections.push(this._parseSelection());
    }
    this._expectToken(TokenKind.BRACE_R);
    return { kind: 'SelectionSet', selections, loc: { start, end: this._lexer.peek().start, line: startTok.line, column: startTok.column } };
  }

  private _parseSelection(): SelectionNode {
    const tok = this._lexer.peek();
    if (tok.kind === TokenKind.SPREAD) {
      return this._parseFragment();
    }
    return this._parseField();
  }

  private _parseField(): FieldNode {
    const start = this._lexer.peek().start;
    const startTok = this._lexer.peek();
    const nameOrAlias = this._parseName();
    let alias: NameNode | undefined;
    let name: NameNode;

    if (this._lexer.peek().kind === TokenKind.COLON) {
      this._lexer.next();
      alias = nameOrAlias;
      name = this._parseName();
    } else {
      name = nameOrAlias;
    }

    const args = this._lexer.peek().kind === TokenKind.PAREN_L ? this._parseArguments() : [];
    const directives = this._parseDirectives();
    const selectionSet = this._lexer.peek().kind === TokenKind.BRACE_L ? this._parseSelectionSet() : undefined;
    return {
      kind: 'Field',
      alias,
      name,
      arguments: args,
      directives,
      selectionSet,
      loc: { start, end: this._lexer.peek().start, line: startTok.line, column: startTok.column },
    };
  }

  private _parseFragment(): FragmentSpreadNode | InlineFragmentNode {
    const start = this._lexer.peek().start;
    const startTok = this._lexer.peek();
    this._expectToken(TokenKind.SPREAD);
    const tok = this._lexer.peek();

    // Inline fragment with type condition: ... on TypeName
    if (tok.kind === TokenKind.NAME && tok.value === 'on') {
      this._lexer.next();
      const typeCondition: NamedTypeNode = { kind: 'NamedType', name: this._parseName() };
      const directives = this._parseDirectives();
      const selectionSet = this._parseSelectionSet();
      return {
        kind: 'InlineFragment',
        typeCondition,
        directives,
        selectionSet,
        loc: { start, end: this._lexer.peek().start, line: startTok.line, column: startTok.column },
      };
    }

    // Inline fragment without type condition (just directives + selectionSet)
    if (tok.kind === TokenKind.AT || tok.kind === TokenKind.BRACE_L) {
      const directives = this._parseDirectives();
      const selectionSet = this._parseSelectionSet();
      return {
        kind: 'InlineFragment',
        typeCondition: undefined,
        directives,
        selectionSet,
        loc: { start, end: this._lexer.peek().start, line: startTok.line, column: startTok.column },
      };
    }

    // Named fragment spread
    const name = this._parseName();
    const directives = this._parseDirectives();
    return {
      kind: 'FragmentSpread',
      name,
      directives,
      loc: { start, end: this._lexer.peek().start, line: startTok.line, column: startTok.column },
    };
  }

  private _parseArguments(): ArgumentNode[] {
    this._expectToken(TokenKind.PAREN_L);
    const args: ArgumentNode[] = [];
    while (this._lexer.peek().kind !== TokenKind.PAREN_R) {
      args.push(this._parseArgument());
    }
    this._expectToken(TokenKind.PAREN_R);
    return args;
  }

  private _parseArgument(): ArgumentNode {
    const start = this._lexer.peek().start;
    const startTok = this._lexer.peek();
    const name = this._parseName();
    this._expectToken(TokenKind.COLON);
    const value = this._parseValue(false);
    return { kind: 'Argument', name, value, loc: { start, end: this._lexer.peek().start, line: startTok.line, column: startTok.column } };
  }

  private _parseDirectives(): DirectiveNode[] {
    const directives: DirectiveNode[] = [];
    while (this._lexer.peek().kind === TokenKind.AT) {
      directives.push(this._parseDirective());
    }
    return directives;
  }

  private _parseDirective(): DirectiveNode {
    const start = this._lexer.peek().start;
    const startTok = this._lexer.peek();
    this._expectToken(TokenKind.AT);
    const name = this._parseName();
    const args = this._lexer.peek().kind === TokenKind.PAREN_L ? this._parseArguments() : [];
    return {
      kind: 'Directive',
      name,
      arguments: args,
      loc: { start, end: this._lexer.peek().start, line: startTok.line, column: startTok.column },
    };
  }

  private _parseTypeRef(): TypeNode {
    if (this._lexer.peek().kind === TokenKind.BRACKET_L) {
      const start = this._lexer.peek().start;
      const startTok = this._lexer.peek();
      this._lexer.next();
      const inner = this._parseTypeRef();
      this._expectToken(TokenKind.BRACKET_R);
      const listType: ListTypeNode = {
        kind: 'ListType',
        type: inner,
        loc: { start, end: this._lexer.peek().start, line: startTok.line, column: startTok.column },
      };
      if (this._lexer.peek().kind === TokenKind.BANG) {
        const bangStart = this._lexer.peek().start;
        this._lexer.next();
        return { kind: 'NonNullType', type: listType, loc: { start, end: this._lexer.peek().start, line: startTok.line, column: startTok.column } };
      }
      return listType;
    }
    const start = this._lexer.peek().start;
    const startTok = this._lexer.peek();
    const name = this._parseName();
    const namedType: NamedTypeNode = { kind: 'NamedType', name, loc: { start, end: this._lexer.peek().start, line: startTok.line, column: startTok.column } };
    if (this._lexer.peek().kind === TokenKind.BANG) {
      this._lexer.next();
      return { kind: 'NonNullType', type: namedType, loc: { start, end: this._lexer.peek().start, line: startTok.line, column: startTok.column } };
    }
    return namedType;
  }

  private _parseValue(isConst: boolean): ValueNode {
    const tok = this._lexer.peek();

    if (tok.kind === TokenKind.DOLLAR && !isConst) {
      return this._parseVariable();
    }
    if (tok.kind === TokenKind.INT) {
      this._lexer.next();
      return { kind: 'IntValue', value: tok.value, loc: { start: tok.start, end: tok.end, line: tok.line, column: tok.column } };
    }
    if (tok.kind === TokenKind.FLOAT) {
      this._lexer.next();
      return { kind: 'FloatValue', value: tok.value, loc: { start: tok.start, end: tok.end, line: tok.line, column: tok.column } };
    }
    if (tok.kind === TokenKind.STRING || tok.kind === TokenKind.BLOCK_STRING) {
      this._lexer.next();
      return { kind: 'StringValue', value: tok.value, block: tok.kind === TokenKind.BLOCK_STRING, loc: { start: tok.start, end: tok.end, line: tok.line, column: tok.column } };
    }
    if (tok.kind === TokenKind.NAME) {
      if (tok.value === 'true' || tok.value === 'false') {
        this._lexer.next();
        return { kind: 'BooleanValue', value: tok.value === 'true', loc: { start: tok.start, end: tok.end, line: tok.line, column: tok.column } };
      }
      if (tok.value === 'null') {
        this._lexer.next();
        return { kind: 'NullValue', loc: { start: tok.start, end: tok.end, line: tok.line, column: tok.column } };
      }
      this._lexer.next();
      return { kind: 'EnumValue', value: tok.value, loc: { start: tok.start, end: tok.end, line: tok.line, column: tok.column } };
    }
    if (tok.kind === TokenKind.BRACKET_L) {
      return this._parseListValue(isConst);
    }
    if (tok.kind === TokenKind.BRACE_L) {
      return this._parseObjectValue(isConst);
    }
    throw new GraphQLSyntaxError(`Unexpected token in value: ${tok.kind} "${tok.value}"`, tok.line, tok.column, tok.start);
  }

  private _parseListValue(isConst: boolean): ListValueNode {
    const start = this._lexer.peek().start;
    const startTok = this._lexer.peek();
    this._expectToken(TokenKind.BRACKET_L);
    const values: ValueNode[] = [];
    while (this._lexer.peek().kind !== TokenKind.BRACKET_R) {
      values.push(this._parseValue(isConst));
    }
    this._expectToken(TokenKind.BRACKET_R);
    return { kind: 'ListValue', values, loc: { start, end: this._lexer.peek().start, line: startTok.line, column: startTok.column } };
  }

  private _parseObjectValue(isConst: boolean): ObjectValueNode {
    const start = this._lexer.peek().start;
    const startTok = this._lexer.peek();
    this._expectToken(TokenKind.BRACE_L);
    const fields: ObjectFieldNode[] = [];
    while (this._lexer.peek().kind !== TokenKind.BRACE_R) {
      const fStart = this._lexer.peek().start;
      const fTok = this._lexer.peek();
      const name = this._parseName();
      this._expectToken(TokenKind.COLON);
      const value = this._parseValue(isConst);
      fields.push({ kind: 'ObjectField', name, value, loc: { start: fStart, end: this._lexer.peek().start, line: fTok.line, column: fTok.column } });
    }
    this._expectToken(TokenKind.BRACE_R);
    return { kind: 'ObjectValue', fields, loc: { start, end: this._lexer.peek().start, line: startTok.line, column: startTok.column } };
  }

  private _parseName(): NameNode {
    const tok = this._expectToken(TokenKind.NAME);
    return { kind: 'Name', value: tok.value, loc: { start: tok.start, end: tok.end, line: tok.line, column: tok.column } };
  }

  private _expectToken(kind: TokenKindValue): Token {
    const tok = this._lexer.next();
    if (tok.kind !== kind) {
      throw new GraphQLSyntaxError(`Expected ${kind} but got ${tok.kind} "${tok.value}"`, tok.line, tok.column, tok.start);
    }
    return tok;
  }

  private _expectKeyword(keyword: string): Token {
    const tok = this._lexer.next();
    if (tok.kind !== TokenKind.NAME || tok.value !== keyword) {
      throw new GraphQLSyntaxError(`Expected "${keyword}" but got ${tok.kind} "${tok.value}"`, tok.line, tok.column, tok.start);
    }
    return tok;
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Parse a GraphQL query string into an AST DocumentNode.
 *
 * @throws {GraphQLSyntaxError} if the input is syntactically invalid
 */
export function parse(source: string): DocumentNode {
  const parser = new Parser(source);
  return parser.parse();
}

/**
 * Parse a GraphQL value string (for argument defaults etc.).
 */
export function parseValue(source: string): ValueNode {
  const parser = new Parser(source);
  return (parser as unknown as { _parseValue(isConst: boolean): ValueNode })._parseValue(true);
}

/**
 * Parse a GraphQL type reference string, e.g. "[User!]!".
 */
export function parseType(source: string): TypeNode {
  const parser = new Parser(source);
  return (parser as unknown as { _parseTypeRef(): TypeNode })._parseTypeRef();
}
