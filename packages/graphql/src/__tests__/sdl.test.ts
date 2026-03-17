/**
 * @stardust/graphql - sdl.test.ts
 */

import { describe, it, expect } from 'vitest';
import { printSchema, printType, printTypeRef, printTypes } from '../sdl.js';
import {
  objectType,
  enumType,
  unionType,
  interfaceType,
  inputType,
  scalarType,
  buildSchema,
} from '../schema.js';
import {
  GraphQLString,
  GraphQLInt,
  GraphQLNonNull,
  GraphQLList,
} from '../types.js';

function makeBasicSchema() {
  const Q = objectType('Query', {
    fields: () => ({
      hello: { type: GraphQLString },
      count: { type: GraphQLInt },
    }),
  });
  return buildSchema({ query: Q });
}

describe('printSchema', () => {
  it('prints a basic schema SDL', () => {
    const schema = makeBasicSchema();
    const sdl = printSchema(schema);
    expect(sdl).toContain('type Query');
    expect(sdl).toContain('hello');
    expect(sdl).toContain('count');
  });

  it('does not emit schema block for default names (Query)', () => {
    const schema = makeBasicSchema();
    const sdl = printSchema(schema);
    expect(sdl).not.toContain('schema {');
  });

  it('emits schema block when root type has non-default name', () => {
    const RootQuery = objectType('RootQuery', {
      fields: () => ({ hello: { type: GraphQLString } }),
    });
    const schema = buildSchema({ query: RootQuery });
    const sdl = printSchema(schema);
    expect(sdl).toContain('schema {');
    expect(sdl).toContain('query: RootQuery');
  });

  it('does not include built-in scalars by default', () => {
    const schema = makeBasicSchema();
    const sdl = printSchema(schema);
    expect(sdl).not.toContain('scalar String');
    expect(sdl).not.toContain('scalar Int');
  });

  it('includes built-in scalars when includeBuiltInScalars=true', () => {
    const schema = makeBasicSchema();
    const sdl = printSchema(schema, { includeBuiltInScalars: true });
    expect(sdl).toContain('scalar String');
  });

  it('prints descriptions when includeDescriptions=true (default)', () => {
    const Q = objectType('Query', {
      description: 'The root query type',
      fields: () => ({ hello: { type: GraphQLString, description: 'A greeting' } }),
    });
    const schema = buildSchema({ query: Q });
    const sdl = printSchema(schema, { includeDescriptions: true });
    expect(sdl).toContain('The root query type');
    expect(sdl).toContain('A greeting');
  });

  it('omits descriptions when includeDescriptions=false', () => {
    const Q = objectType('Query', {
      description: 'The root query type',
      fields: () => ({ hello: { type: GraphQLString, description: 'A greeting' } }),
    });
    const schema = buildSchema({ query: Q });
    const sdl = printSchema(schema, { includeDescriptions: false });
    expect(sdl).not.toContain('The root query type');
  });

  it('prints enum types in SDL', () => {
    const Status = enumType('Status', { ACTIVE: {}, INACTIVE: {} });
    const Q = objectType('Query', {
      fields: () => ({ status: { type: Status } }),
    });
    const schema = buildSchema({ query: Q, types: [Status] });
    const sdl = printSchema(schema);
    expect(sdl).toContain('enum Status');
    expect(sdl).toContain('ACTIVE');
    expect(sdl).toContain('INACTIVE');
  });

  it('prints union types in SDL', () => {
    const Cat = objectType('Cat', { fields: () => ({ name: { type: GraphQLString } }) });
    const Dog = objectType('Dog', { fields: () => ({ name: { type: GraphQLString } }) });
    const Animal = unionType('Animal', { types: [Cat, Dog] });
    const Q = objectType('Query', {
      fields: () => ({ animal: { type: Animal } }),
    });
    const schema = buildSchema({ query: Q, types: [Cat, Dog, Animal] });
    const sdl = printSchema(schema);
    expect(sdl).toContain('union Animal = Cat | Dog');
  });

  it('prints interface types in SDL', () => {
    const Node = interfaceType('Node', {
      fields: () => ({ id: { type: new GraphQLNonNull(GraphQLString) } }),
    });
    const Q = objectType('Query', {
      fields: () => ({ node: { type: Node } }),
    });
    const schema = buildSchema({ query: Q, types: [Node] });
    const sdl = printSchema(schema);
    expect(sdl).toContain('interface Node');
    expect(sdl).toContain('id: String!');
  });

  it('prints input types in SDL', () => {
    const CreateInput = inputType('CreateInput', {
      fields: () => ({
        name: { type: new GraphQLNonNull(GraphQLString) },
        age: { type: GraphQLInt, defaultValue: 18 },
      }),
    });
    const Q = objectType('Query', {
      fields: () => ({ hello: { type: GraphQLString } }),
    });
    const schema = buildSchema({ query: Q, types: [CreateInput] });
    const sdl = printSchema(schema);
    expect(sdl).toContain('input CreateInput');
    expect(sdl).toContain('name: String!');
  });

  it('prints deprecated fields with @deprecated directive', () => {
    const Q = objectType('Query', {
      fields: () => ({
        old: { type: GraphQLString, deprecationReason: 'Use newField instead' },
        newField: { type: GraphQLString },
      }),
    });
    const schema = buildSchema({ query: Q });
    const sdl = printSchema(schema, { includeDeprecated: true });
    expect(sdl).toContain('@deprecated');
    expect(sdl).toContain('Use newField instead');
  });
});

describe('printType', () => {
  it('prints a single object type', () => {
    const T = objectType('User', {
      fields: () => ({
        id: { type: new GraphQLNonNull(GraphQLString) },
        name: { type: GraphQLString },
      }),
    });
    const sdl = printType(T);
    expect(sdl).toContain('type User');
    expect(sdl).toContain('id: String!');
    expect(sdl).toContain('name: String');
  });

  it('prints an enum type', () => {
    const E = enumType('Color', { RED: {}, GREEN: {}, BLUE: {} });
    const sdl = printType(E);
    expect(sdl).toContain('enum Color');
    expect(sdl).toContain('RED');
  });

  it('prints a custom scalar type', () => {
    const S = scalarType('Date', {
      serialize: (v) => v,
      parseValue: (v) => v,
      parseLiteral: (ast) => ast.value,
    });
    const sdl = printType(S);
    expect(sdl).toContain('scalar Date');
  });

  it('prints object type with implements clause', () => {
    const Node = interfaceType('Node', {
      fields: () => ({ id: { type: GraphQLString } }),
    });
    const T = objectType('User', {
      interfaces: [Node],
      fields: () => ({ id: { type: GraphQLString } }),
    });
    const sdl = printType(T);
    expect(sdl).toContain('implements Node');
  });
});

describe('printTypeRef', () => {
  it('prints named type', () => {
    expect(printTypeRef(GraphQLString)).toBe('String');
  });

  it('prints non-null type', () => {
    expect(printTypeRef(new GraphQLNonNull(GraphQLString))).toBe('String!');
  });

  it('prints list type', () => {
    expect(printTypeRef(new GraphQLList(GraphQLString))).toBe('[String]');
  });

  it('prints non-null list type', () => {
    expect(printTypeRef(new GraphQLNonNull(new GraphQLList(GraphQLString)))).toBe('[String]!');
  });

  it('prints non-null list of non-null', () => {
    expect(
      printTypeRef(new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(GraphQLString))))
    ).toBe('[String!]!');
  });
});

describe('printTypes', () => {
  it('prints multiple types', () => {
    const A = objectType('A', { fields: () => ({ x: { type: GraphQLString } }) });
    const B = enumType('B', { V1: {}, V2: {} });
    const result = printTypes([A, B]);
    expect(result).toContain('type A');
    expect(result).toContain('enum B');
  });

  it('skips built-in scalars by default', () => {
    const result = printTypes([]);
    expect(result).toBe('');
  });
});
