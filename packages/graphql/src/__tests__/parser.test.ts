/**
 * @stardust/graphql - parser.test.ts
 */

import { describe, it, expect } from 'vitest';
import { parse, parseValue, parseType, Lexer, GraphQLSyntaxError, TokenKind } from '../parser.js';

describe('Lexer', () => {
  it('tokenizes a simple name', () => {
    const lexer = new Lexer('hello');
    const tok = lexer.next();
    expect(tok.kind).toBe(TokenKind.NAME);
    expect(tok.value).toBe('hello');
  });

  it('tokenizes punctuators', () => {
    const lexer = new Lexer('{ } ( ) [ ] : = @ ! $ & |');
    const kinds = [];
    let tok = lexer.next();
    while (tok.kind !== TokenKind.EOF) {
      kinds.push(tok.kind);
      tok = lexer.next();
    }
    expect(kinds).toContain(TokenKind.BRACE_L);
    expect(kinds).toContain(TokenKind.BRACE_R);
    expect(kinds).toContain(TokenKind.PAREN_L);
    expect(kinds).toContain(TokenKind.AT);
  });

  it('tokenizes spread operator', () => {
    const lexer = new Lexer('...');
    const tok = lexer.next();
    expect(tok.kind).toBe(TokenKind.SPREAD);
  });

  it('tokenizes integer values', () => {
    const lexer = new Lexer('42');
    const tok = lexer.next();
    expect(tok.kind).toBe(TokenKind.INT);
    expect(tok.value).toBe('42');
  });

  it('tokenizes negative numbers', () => {
    const lexer = new Lexer('-10');
    const tok = lexer.next();
    expect(tok.kind).toBe(TokenKind.INT);
    expect(tok.value).toBe('-10');
  });

  it('tokenizes float values', () => {
    const lexer = new Lexer('3.14');
    const tok = lexer.next();
    expect(tok.kind).toBe(TokenKind.FLOAT);
    expect(tok.value).toBe('3.14');
  });

  it('tokenizes string literals', () => {
    const lexer = new Lexer('"hello world"');
    const tok = lexer.next();
    expect(tok.kind).toBe(TokenKind.STRING);
    expect(tok.value).toBe('hello world');
  });

  it('handles string escape sequences', () => {
    const lexer = new Lexer('"line\\nbreak"');
    const tok = lexer.next();
    expect(tok.value).toBe('line\nbreak');
  });

  it('tokenizes block strings', () => {
    const lexer = new Lexer('"""hello"""');
    const tok = lexer.next();
    expect(tok.kind).toBe(TokenKind.BLOCK_STRING);
    expect(tok.value).toBe('hello');
  });

  it('skips comments', () => {
    const lexer = new Lexer('# this is a comment\nhello');
    const tok = lexer.next();
    expect(tok.kind).toBe(TokenKind.NAME);
    expect(tok.value).toBe('hello');
  });

  it('tracks line and column numbers', () => {
    const lexer = new Lexer('a\nb');
    lexer.next(); // 'a'
    const tok = lexer.next(); // 'b' on line 2
    expect(tok.line).toBe(2);
  });

  it('returns EOF at end of input', () => {
    const lexer = new Lexer('');
    expect(lexer.next().kind).toBe(TokenKind.EOF);
  });

  it('peek does not consume the token', () => {
    const lexer = new Lexer('hello world');
    const peeked = lexer.peek();
    const next = lexer.next();
    expect(peeked.value).toBe(next.value);
  });
});

describe('parse - shorthand queries', () => {
  it('parses a shorthand query with a single field', () => {
    const doc = parse('{ user }');
    expect(doc.kind).toBe('Document');
    expect(doc.definitions).toHaveLength(1);
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    expect(op.kind).toBe('OperationDefinition');
    expect(op.operation).toBe('query');
    expect(op.selectionSet.selections).toHaveLength(1);
  });

  it('parses multiple fields in shorthand query', () => {
    const doc = parse('{ id name email }');
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    expect(op.selectionSet.selections).toHaveLength(3);
  });
});

describe('parse - named queries', () => {
  it('parses a named query', () => {
    const doc = parse('query GetUser { user { id name } }');
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    expect(op.operation).toBe('query');
    expect(op.name!.value).toBe('GetUser');
  });

  it('parses nested selection sets', () => {
    const doc = parse('{ user { id profile { bio } } }');
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    const userField = op.selectionSet.selections[0] as import('../parser.js').FieldNode;
    expect(userField.selectionSet).toBeDefined();
  });

  it('parses field aliases', () => {
    const doc = parse('{ myAlias: user { id } }');
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    const field = op.selectionSet.selections[0] as import('../parser.js').FieldNode;
    expect(field.alias!.value).toBe('myAlias');
    expect(field.name.value).toBe('user');
  });
});

describe('parse - mutations', () => {
  it('parses a mutation', () => {
    const doc = parse('mutation CreateUser { createUser { id } }');
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    expect(op.operation).toBe('mutation');
    expect(op.name!.value).toBe('CreateUser');
  });
});

describe('parse - variables', () => {
  it('parses variable definitions', () => {
    const doc = parse('query GetUser($id: ID!) { user(id: $id) { name } }');
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    expect(op.variableDefinitions).toHaveLength(1);
    expect(op.variableDefinitions[0]!.variable.name.value).toBe('id');
  });

  it('parses non-null type in variable definition', () => {
    const doc = parse('query Q($x: String!) { f }');
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    const varDef = op.variableDefinitions[0]!;
    expect(varDef.type.kind).toBe('NonNullType');
  });

  it('parses list type in variable definition', () => {
    const doc = parse('query Q($ids: [ID!]!) { f }');
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    const varDef = op.variableDefinitions[0]!;
    expect(varDef.type.kind).toBe('NonNullType');
  });

  it('parses default value for variable', () => {
    const doc = parse('query Q($limit: Int = 10) { f }');
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    const varDef = op.variableDefinitions[0]!;
    expect(varDef.defaultValue).toBeDefined();
    expect((varDef.defaultValue as import('../parser.js').IntValueNode).value).toBe('10');
  });
});

describe('parse - arguments', () => {
  it('parses field arguments', () => {
    const doc = parse('{ user(id: "123") { name } }');
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    const field = op.selectionSet.selections[0] as import('../parser.js').FieldNode;
    expect(field.arguments).toHaveLength(1);
    expect(field.arguments[0]!.name.value).toBe('id');
  });

  it('parses multiple arguments', () => {
    const doc = parse('{ users(first: 10, after: "cursor") { id } }');
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    const field = op.selectionSet.selections[0] as import('../parser.js').FieldNode;
    expect(field.arguments).toHaveLength(2);
  });

  it('parses boolean argument values', () => {
    const doc = parse('{ items(active: true) { id } }');
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    const field = op.selectionSet.selections[0] as import('../parser.js').FieldNode;
    const arg = field.arguments[0]!;
    expect((arg.value as import('../parser.js').BooleanValueNode).value).toBe(true);
  });

  it('parses null argument value', () => {
    const doc = parse('{ search(cursor: null) { id } }');
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    const field = op.selectionSet.selections[0] as import('../parser.js').FieldNode;
    const arg = field.arguments[0]!;
    expect(arg.value.kind).toBe('NullValue');
  });

  it('parses enum argument value', () => {
    const doc = parse('{ items(status: ACTIVE) { id } }');
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    const field = op.selectionSet.selections[0] as import('../parser.js').FieldNode;
    const arg = field.arguments[0]!;
    expect(arg.value.kind).toBe('EnumValue');
    expect((arg.value as import('../parser.js').EnumValueNode).value).toBe('ACTIVE');
  });

  it('parses list argument values', () => {
    const doc = parse('{ items(ids: [1, 2, 3]) { id } }');
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    const field = op.selectionSet.selections[0] as import('../parser.js').FieldNode;
    const arg = field.arguments[0]!;
    expect(arg.value.kind).toBe('ListValue');
    expect((arg.value as import('../parser.js').ListValueNode).values).toHaveLength(3);
  });

  it('parses object argument values', () => {
    const doc = parse('{ search(filter: { name: "Alice" }) { id } }');
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    const field = op.selectionSet.selections[0] as import('../parser.js').FieldNode;
    const arg = field.arguments[0]!;
    expect(arg.value.kind).toBe('ObjectValue');
  });
});

describe('parse - directives', () => {
  it('parses @skip directive', () => {
    const doc = parse('{ field @skip(if: true) }');
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    const field = op.selectionSet.selections[0] as import('../parser.js').FieldNode;
    expect(field.directives).toHaveLength(1);
    expect(field.directives[0]!.name.value).toBe('skip');
  });

  it('parses @include directive', () => {
    const doc = parse('{ field @include(if: false) }');
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    const field = op.selectionSet.selections[0] as import('../parser.js').FieldNode;
    expect(field.directives[0]!.name.value).toBe('include');
  });
});

describe('parse - fragments', () => {
  it('parses a named fragment definition', () => {
    const doc = parse('fragment UserFields on User { id name }');
    const frag = doc.definitions[0] as import('../parser.js').FragmentDefinitionNode;
    expect(frag.kind).toBe('FragmentDefinition');
    expect(frag.name.value).toBe('UserFields');
    expect(frag.typeCondition.name.value).toBe('User');
  });

  it('parses a fragment spread', () => {
    const doc = parse('{ user { ...UserFields } } fragment UserFields on User { id }');
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    const field = op.selectionSet.selections[0] as import('../parser.js').FieldNode;
    const spread = field.selectionSet!.selections[0] as import('../parser.js').FragmentSpreadNode;
    expect(spread.kind).toBe('FragmentSpread');
    expect(spread.name.value).toBe('UserFields');
  });

  it('parses an inline fragment with type condition', () => {
    const doc = parse('{ node { ... on User { name } } }');
    const op = doc.definitions[0] as import('../parser.js').OperationDefinitionNode;
    const field = op.selectionSet.selections[0] as import('../parser.js').FieldNode;
    const inline = field.selectionSet!.selections[0] as import('../parser.js').InlineFragmentNode;
    expect(inline.kind).toBe('InlineFragment');
    expect(inline.typeCondition!.name.value).toBe('User');
  });
});

describe('parse - errors', () => {
  it('throws GraphQLSyntaxError on unexpected token', () => {
    expect(() => parse('{ @bad }')).toThrow(GraphQLSyntaxError);
  });

  it('throws on unknown operation keyword', () => {
    expect(() => parse('unknown { field }')).toThrow(GraphQLSyntaxError);
  });

  it('error contains line and column', () => {
    try {
      parse('{ @bad }');
    } catch (e) {
      expect(e).toBeInstanceOf(GraphQLSyntaxError);
      expect((e as GraphQLSyntaxError).line).toBeGreaterThan(0);
    }
  });
});

describe('parseValue', () => {
  it('parses integer value', () => {
    const v = parseValue('42');
    expect(v.kind).toBe('IntValue');
  });

  it('parses string value', () => {
    const v = parseValue('"hello"');
    expect(v.kind).toBe('StringValue');
    expect((v as import('../parser.js').StringValueNode).value).toBe('hello');
  });
});

describe('parseType', () => {
  it('parses a named type', () => {
    const t = parseType('String');
    expect(t.kind).toBe('NamedType');
  });

  it('parses a non-null type', () => {
    const t = parseType('String!');
    expect(t.kind).toBe('NonNullType');
  });

  it('parses a list type', () => {
    const t = parseType('[String]');
    expect(t.kind).toBe('ListType');
  });

  it('parses a non-null list type', () => {
    const t = parseType('[String!]!');
    expect(t.kind).toBe('NonNullType');
  });
});
