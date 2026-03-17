/**
 * @stardust/graphql - schema.test.ts
 */

import { describe, it, expect } from 'vitest';
import {
  SchemaBuilder,
  objectType,
  inputType,
  enumType,
  unionType,
  interfaceType,
  scalarType,
  buildSchema,
  nonNull,
  list,
  typeRef,
} from '../schema.js';
import {
  GraphQLString,
  GraphQLInt,
  GraphQLBoolean,
  GraphQLNonNull,
  GraphQLList,
  GraphQLObjectType,
  GraphQLEnumType,
  GraphQLUnionType,
  GraphQLInterfaceType,
  GraphQLInputObjectType,
  GraphQLScalarType,
  GraphQLSchema,
} from '../types.js';

describe('objectType', () => {
  it('creates a GraphQLObjectType with the given name', () => {
    const UserType = objectType('User', {
      fields: () => ({
        id: { type: GraphQLString },
        name: { type: GraphQLString },
      }),
    });
    expect(UserType).toBeInstanceOf(GraphQLObjectType);
    expect(UserType.name).toBe('User');
  });

  it('supports field descriptions', () => {
    const T = objectType('T', {
      description: 'A test type',
      fields: () => ({
        x: { type: GraphQLString, description: 'An x field' },
      }),
    });
    expect(T.description).toBe('A test type');
    expect(T.getFields()['x']!.description).toBe('An x field');
  });

  it('supports interfaces', () => {
    const NodeInterface = interfaceType('Node', {
      fields: () => ({ id: { type: GraphQLString } }),
    });
    const T = objectType('User', {
      interfaces: [NodeInterface],
      fields: () => ({ id: { type: GraphQLString } }),
    });
    expect(T.getInterfaces()).toContain(NodeInterface);
  });

  it('getFields returns thunk-resolved fields', () => {
    const T = objectType('T', {
      fields: () => ({
        a: { type: GraphQLString },
        b: { type: GraphQLInt },
      }),
    });
    const fields = T.getFields();
    expect(Object.keys(fields).sort()).toEqual(['a', 'b']);
  });
});

describe('inputType', () => {
  it('creates a GraphQLInputObjectType', () => {
    const CreateUserInput = inputType('CreateUserInput', {
      fields: () => ({
        name: { type: new GraphQLNonNull(GraphQLString) },
        age: { type: GraphQLInt, defaultValue: 18 },
      }),
    });
    expect(CreateUserInput).toBeInstanceOf(GraphQLInputObjectType);
    expect(CreateUserInput.name).toBe('CreateUserInput');
  });

  it('supports default values for input fields', () => {
    const T = inputType('T', {
      fields: () => ({
        limit: { type: GraphQLInt, defaultValue: 10 },
      }),
    });
    expect(T.getFields()['limit']!.defaultValue).toBe(10);
  });
});

describe('enumType', () => {
  it('creates a GraphQLEnumType with values', () => {
    const Status = enumType('Status', {
      ACTIVE: {},
      INACTIVE: {},
      PENDING: {},
    });
    expect(Status).toBeInstanceOf(GraphQLEnumType);
    expect(Status.getValues().map((v) => v.name).sort()).toEqual(['ACTIVE', 'INACTIVE', 'PENDING']);
  });

  it('serializes enum values', () => {
    const Color = enumType('Color', {
      RED: {},
      GREEN: {},
      BLUE: {},
    });
    expect(Color.serialize('RED')).toBe('RED');
  });

  it('parses enum values', () => {
    const Dir = enumType('Direction', { UP: {}, DOWN: {} });
    expect(Dir.parseValue('UP')).toBe('UP');
  });

  it('supports description', () => {
    const E = enumType('E', { A: {} }, 'An enum');
    expect(E.description).toBe('An enum');
  });

  it('throws on invalid enum value', () => {
    const E = enumType('E', { A: {} });
    expect(() => E.parseValue('INVALID')).toThrow();
  });
});

describe('unionType', () => {
  it('creates a GraphQLUnionType', () => {
    const CatType = objectType('Cat', { fields: () => ({ name: { type: GraphQLString } }) });
    const DogType = objectType('Dog', { fields: () => ({ name: { type: GraphQLString } }) });
    const AnimalType = unionType('Animal', { types: [CatType, DogType] });
    expect(AnimalType).toBeInstanceOf(GraphQLUnionType);
    expect(AnimalType.getTypes()).toHaveLength(2);
  });

  it('supports resolveType function', () => {
    const A = objectType('A', { fields: () => ({ a: { type: GraphQLString } }) });
    const B = objectType('B', { fields: () => ({ b: { type: GraphQLString } }) });
    const U = unionType('U', {
      types: [A, B],
      resolveType: (val) => ((val as { type: string }).type === 'A' ? 'A' : 'B'),
    });
    expect(U.resolveType).toBeDefined();
  });
});

describe('interfaceType', () => {
  it('creates a GraphQLInterfaceType', () => {
    const NodeInterface = interfaceType('Node', {
      fields: () => ({ id: { type: new GraphQLNonNull(GraphQLString) } }),
    });
    expect(NodeInterface).toBeInstanceOf(GraphQLInterfaceType);
    expect(NodeInterface.name).toBe('Node');
  });

  it('getFields returns the interface fields', () => {
    const I = interfaceType('I', {
      fields: () => ({ x: { type: GraphQLString }, y: { type: GraphQLInt } }),
    });
    const fields = I.getFields();
    expect(Object.keys(fields).sort()).toEqual(['x', 'y']);
  });
});

describe('scalarType', () => {
  it('creates a custom scalar type', () => {
    const EmailScalar = scalarType('Email', {
      serialize: (v) => String(v),
      parseValue: (v) => {
        if (typeof v !== 'string' || !v.includes('@')) throw new Error('Invalid email');
        return v;
      },
      parseLiteral: (ast) => ast.value,
    });
    expect(EmailScalar).toBeInstanceOf(GraphQLScalarType);
    expect(EmailScalar.name).toBe('Email');
  });

  it('serialize works correctly', () => {
    const S = scalarType('S', {
      serialize: (v) => (v as number) * 2,
      parseValue: (v) => v,
      parseLiteral: (ast) => parseInt(ast.value, 10),
    });
    expect(S.serialize(5)).toBe(10);
  });
});

describe('SchemaBuilder', () => {
  it('builds a schema with query type', () => {
    const builder = new SchemaBuilder();
    const QueryType = builder.objectType('Query', {
      fields: () => ({ hello: { type: GraphQLString } }),
    });
    builder.query(QueryType);
    const schema = builder.build();
    expect(schema).toBeInstanceOf(GraphQLSchema);
    expect(schema.query.name).toBe('Query');
  });

  it('throws when building without query type', () => {
    const builder = new SchemaBuilder();
    expect(() => builder.build()).toThrow('query type');
  });

  it('registers types in internal registry', () => {
    const builder = new SchemaBuilder();
    builder.objectType('Foo', { fields: () => ({ x: { type: GraphQLString } }) });
    expect(builder.getType('Foo')).toBeDefined();
  });

  it('builds schema with mutation type', () => {
    const builder = new SchemaBuilder();
    const Q = builder.objectType('Query', { fields: () => ({ q: { type: GraphQLString } }) });
    const M = builder.objectType('Mutation', { fields: () => ({ m: { type: GraphQLString } }) });
    builder.query(Q).mutation(M);
    const schema = builder.build();
    expect(schema.mutation).toBeDefined();
    expect(schema.mutation!.name).toBe('Mutation');
  });
});

describe('buildSchema', () => {
  it('creates a schema from options object', () => {
    const Q = objectType('Query', { fields: () => ({ hello: { type: GraphQLString } }) });
    const schema = buildSchema({ query: Q });
    expect(schema.query.name).toBe('Query');
  });
});

describe('nonNull and list helpers', () => {
  it('nonNull wraps a type in GraphQLNonNull', () => {
    const wrapped = nonNull(GraphQLString);
    expect(wrapped).toBeInstanceOf(GraphQLNonNull);
    expect(wrapped.ofType).toBe(GraphQLString);
  });

  it('list wraps a type in GraphQLList', () => {
    const wrapped = list(GraphQLString);
    expect(wrapped).toBeInstanceOf(GraphQLList);
    expect(wrapped.ofType).toBe(GraphQLString);
  });

  it('nonNull throws when wrapping another NonNull', () => {
    const nn = nonNull(GraphQLString);
    expect(() => nonNull(nn)).toThrow();
  });
});
