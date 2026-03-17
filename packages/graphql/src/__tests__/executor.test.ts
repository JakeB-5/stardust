/**
 * @stardust/graphql - executor.test.ts
 */

import { describe, it, expect } from 'vitest';
import { execute, Executor } from '../executor.js';
import { parse } from '../parser.js';
import {
  GraphQLSchema,
  GraphQLObjectType,
  GraphQLString,
  GraphQLInt,
  GraphQLBoolean,
  GraphQLNonNull,
  GraphQLList,
  GraphQLEnumType,
} from '../types.js';

// ---------------------------------------------------------------------------
// Helper schema builders
// ---------------------------------------------------------------------------

function makeSimpleSchema() {
  const QueryType = new GraphQLObjectType('Query', {
    fields: () => ({
      hello: {
        type: GraphQLString,
        resolve: () => 'world',
      },
      greet: {
        type: GraphQLString,
        args: { name: { type: GraphQLString } },
        resolve: (_src, args) => `Hello, ${(args as { name: string }).name ?? 'stranger'}!`,
      },
    }),
  });
  return new GraphQLSchema({ query: QueryType });
}

function makeUserSchema() {
  const UserType = new GraphQLObjectType('User', {
    fields: () => ({
      id: { type: new GraphQLNonNull(GraphQLString) },
      name: { type: GraphQLString },
      age: { type: GraphQLInt },
    }),
  });

  const QueryType = new GraphQLObjectType('Query', {
    fields: () => ({
      user: {
        type: UserType,
        args: { id: { type: GraphQLString } },
        resolve: (_src, args) => {
          if ((args as { id: string }).id === '1') {
            return { id: '1', name: 'Alice', age: 30 };
          }
          return null;
        },
      },
      users: {
        type: new GraphQLList(UserType),
        resolve: () => [
          { id: '1', name: 'Alice', age: 30 },
          { id: '2', name: 'Bob', age: 25 },
        ],
      },
    }),
  });
  return new GraphQLSchema({ query: QueryType });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('execute - basic queries', () => {
  it('resolves a scalar field', async () => {
    const schema = makeSimpleSchema();
    const doc = parse('{ hello }');
    const result = await execute({ schema, document: doc });
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ hello: 'world' });
  });

  it('resolves a field with argument', async () => {
    const schema = makeSimpleSchema();
    const doc = parse('{ greet(name: "Alice") }');
    const result = await execute({ schema, document: doc });
    expect(result.data).toEqual({ greet: 'Hello, Alice!' });
  });

  it('resolves __typename meta field', async () => {
    const schema = makeSimpleSchema();
    const doc = parse('{ __typename }');
    const result = await execute({ schema, document: doc });
    expect(result.data).toEqual({ __typename: 'Query' });
  });

  it('resolves nested object fields', async () => {
    const schema = makeUserSchema();
    const doc = parse('{ user(id: "1") { id name age } }');
    const result = await execute({ schema, document: doc });
    expect(result.errors).toBeUndefined();
    expect(result.data!['user']).toEqual({ id: '1', name: 'Alice', age: 30 });
  });

  it('resolves list fields', async () => {
    const schema = makeUserSchema();
    const doc = parse('{ users { id name } }');
    const result = await execute({ schema, document: doc });
    expect(result.errors).toBeUndefined();
    expect(Array.isArray(result.data!['users'])).toBe(true);
    expect((result.data!['users'] as unknown[]).length).toBe(2);
  });

  it('returns null for nullable field that resolves to null', async () => {
    const schema = makeUserSchema();
    const doc = parse('{ user(id: "999") { id name } }');
    const result = await execute({ schema, document: doc });
    expect(result.data!['user']).toBeNull();
  });

  it('resolves field aliases', async () => {
    const schema = makeSimpleSchema();
    const doc = parse('{ greeting: hello }');
    const result = await execute({ schema, document: doc });
    expect(result.data!['greeting']).toBe('world');
  });

  it('returns undefined for unknown fields (not an error)', async () => {
    const schema = makeSimpleSchema();
    const doc = parse('{ nonExistentField }');
    const result = await execute({ schema, document: doc });
    expect(result.data).toBeDefined();
  });
});

describe('execute - variables', () => {
  it('passes variable values to resolvers', async () => {
    const schema = makeSimpleSchema();
    const doc = parse('query Greet($name: String) { greet(name: $name) }');
    const result = await execute({
      schema,
      document: doc,
      variableValues: { name: 'Bob' },
    });
    expect(result.data!['greet']).toBe('Hello, Bob!');
  });

  it('uses default variable value when not provided', async () => {
    const schema = makeSimpleSchema();
    const doc = parse('query Q($name: String = "World") { greet(name: $name) }');
    const result = await execute({ schema, document: doc, variableValues: {} });
    expect(result.data!['greet']).toBe('Hello, World!');
  });

  it('returns error for missing required variable', async () => {
    const schema = makeSimpleSchema();
    const doc = parse('query Q($name: String!) { greet(name: $name) }');
    const result = await execute({ schema, document: doc, variableValues: {} });
    expect(result.errors).toBeDefined();
    expect(result.errors!.length).toBeGreaterThan(0);
  });
});

describe('execute - errors', () => {
  it('handles resolver throwing an error gracefully', async () => {
    const QueryType = new GraphQLObjectType('Query', {
      fields: () => ({
        bad: {
          type: GraphQLString,
          resolve: () => { throw new Error('resolver failed'); },
        },
        good: {
          type: GraphQLString,
          resolve: () => 'ok',
        },
      }),
    });
    const schema = new GraphQLSchema({ query: QueryType });
    const doc = parse('{ bad good }');
    const result = await execute({ schema, document: doc });

    // Partial result: bad = null, good = ok
    expect(result.errors).toBeDefined();
    expect(result.errors![0]!.message).toBe('resolver failed');
    expect(result.data!['good']).toBe('ok');
    expect(result.data!['bad']).toBeNull();
  });

  it('returns error when no operation found', async () => {
    const schema = makeSimpleSchema();
    const doc = parse('fragment F on Query { hello }');
    const result = await execute({ schema, document: doc });
    expect(result.errors).toBeDefined();
  });

  it('returns error when operationName not found', async () => {
    const schema = makeSimpleSchema();
    const doc = parse('query A { hello }');
    const result = await execute({ schema, document: doc, operationName: 'B' });
    expect(result.errors).toBeDefined();
  });

  it('returns error when multiple operations but no operationName', async () => {
    const schema = makeSimpleSchema();
    const doc = parse('query A { hello } query B { hello }');
    const result = await execute({ schema, document: doc });
    expect(result.errors).toBeDefined();
  });
});

describe('execute - mutations', () => {
  it('executes a mutation with serial field resolution', async () => {
    const order: string[] = [];
    const MutationType = new GraphQLObjectType('Mutation', {
      fields: () => ({
        first: {
          type: GraphQLString,
          resolve: async () => {
            order.push('first');
            return 'first-result';
          },
        },
        second: {
          type: GraphQLString,
          resolve: async () => {
            order.push('second');
            return 'second-result';
          },
        },
      }),
    });

    const QueryType = new GraphQLObjectType('Query', {
      fields: () => ({ dummy: { type: GraphQLString, resolve: () => null } }),
    });

    const schema = new GraphQLSchema({ query: QueryType, mutation: MutationType });
    const doc = parse('mutation M { first second }');
    const result = await execute({ schema, document: doc });

    expect(result.errors).toBeUndefined();
    expect(result.data!['first']).toBe('first-result');
    expect(result.data!['second']).toBe('second-result');
    // Serial: first before second
    expect(order).toEqual(['first', 'second']);
  });

  it('returns error if schema has no mutation type', async () => {
    const schema = makeSimpleSchema();
    const doc = parse('mutation M { createUser }');
    const result = await execute({ schema, document: doc });
    expect(result.errors).toBeDefined();
  });
});

describe('execute - default field resolver', () => {
  it('reads property from source object by default', async () => {
    const schema = makeUserSchema();
    const doc = parse('{ user(id: "1") { name } }');
    const result = await execute({ schema, document: doc });
    expect(result.data!['user']).toMatchObject({ name: 'Alice' });
  });
});

describe('execute - @skip and @include directives', () => {
  it('skips field when @skip(if: true)', async () => {
    const schema = makeSimpleSchema();
    const doc = parse('{ hello @skip(if: true) }');
    const result = await execute({ schema, document: doc });
    expect(result.data!['hello']).toBeUndefined();
  });

  it('includes field when @skip(if: false)', async () => {
    const schema = makeSimpleSchema();
    const doc = parse('{ hello @skip(if: false) }');
    const result = await execute({ schema, document: doc });
    expect(result.data!['hello']).toBe('world');
  });

  it('includes field when @include(if: true)', async () => {
    const schema = makeSimpleSchema();
    const doc = parse('{ hello @include(if: true) }');
    const result = await execute({ schema, document: doc });
    expect(result.data!['hello']).toBe('world');
  });

  it('excludes field when @include(if: false)', async () => {
    const schema = makeSimpleSchema();
    const doc = parse('{ hello @include(if: false) }');
    const result = await execute({ schema, document: doc });
    expect(result.data!['hello']).toBeUndefined();
  });
});

describe('execute - enum types', () => {
  it('serializes enum values in response', async () => {
    const StatusEnum = new GraphQLEnumType('Status', {
      ACTIVE: {},
      INACTIVE: {},
    });

    const QueryType = new GraphQLObjectType('Query', {
      fields: () => ({
        status: {
          type: StatusEnum,
          resolve: () => 'ACTIVE',
        },
      }),
    });

    const schema = new GraphQLSchema({ query: QueryType });
    const doc = parse('{ status }');
    const result = await execute({ schema, document: doc });
    expect(result.data!['status']).toBe('ACTIVE');
  });
});

describe('execute - operationName selection', () => {
  it('executes the named operation when operationName is provided', async () => {
    const schema = makeSimpleSchema();
    const doc = parse('query A { hello } query B { greet(name: "Test") }');
    const result = await execute({ schema, document: doc, operationName: 'A' });
    expect(result.data!['hello']).toBe('world');
  });
});
