/**
 * Tests for OpenAPI specification generation
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { OpenAPIGenerator, schemaDescToOpenAPISchema, toOpenApiPath, jsonToYaml } from '../openapi.js';
import { Route } from '../route.js';
import { s } from '@stardust/validation';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeGenerator() {
  return new OpenAPIGenerator({
    info: { title: 'Test API', version: '1.0.0' },
    servers: [{ url: 'https://api.example.com' }],
  });
}

function makeRoute(
  method: string,
  path: string,
  options: ConstructorParameters<typeof Route>[3] = {},
): Route {
  return new Route(method as never, path, async () => ({}), options);
}

// ---------------------------------------------------------------------------
// Suite
// ---------------------------------------------------------------------------

describe('OpenAPIGenerator', () => {
  let gen: OpenAPIGenerator;

  beforeEach(() => {
    gen = makeGenerator();
  });

  // -------------------------------------------------------------------------
  // Spec structure
  // -------------------------------------------------------------------------

  describe('toJSON()', () => {
    it('produces a spec with openapi 3.1.0', () => {
      const spec = gen.toJSON();
      expect(spec.openapi).toBe('3.1.0');
    });

    it('includes info block', () => {
      const spec = gen.toJSON();
      expect(spec.info.title).toBe('Test API');
      expect(spec.info.version).toBe('1.0.0');
    });

    it('includes servers', () => {
      const spec = gen.toJSON();
      expect(spec.servers).toEqual([{ url: 'https://api.example.com' }]);
    });

    it('produces empty paths when no routes', () => {
      const spec = gen.toJSON();
      expect(spec.paths).toEqual({});
    });

    it('includes security schemes in components', () => {
      const g = new OpenAPIGenerator({
        info: { title: 'API', version: '1.0.0' },
        securitySchemes: {
          bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        },
      });
      const spec = g.toJSON();
      expect(spec.components?.securitySchemes?.bearerAuth).toBeDefined();
    });
  });

  // -------------------------------------------------------------------------
  // Routes → paths
  // -------------------------------------------------------------------------

  describe('route → path item', () => {
    it('adds a GET operation for a GET route', () => {
      gen.addRoute(makeRoute('GET', '/users'));
      const spec = gen.toJSON();
      expect(spec.paths['/users']?.get).toBeDefined();
    });

    it('adds a POST operation for a POST route', () => {
      gen.addRoute(makeRoute('POST', '/users'));
      const spec = gen.toJSON();
      expect(spec.paths['/users']?.post).toBeDefined();
    });

    it('generates operationId automatically', () => {
      gen.addRoute(makeRoute('GET', '/users/:id'));
      const spec = gen.toJSON();
      const op = spec.paths['/users/{id}']?.get;
      expect(op?.operationId).toBe('get-users-by-id');
    });

    it('uses custom operationId when provided', () => {
      gen.addRoute(makeRoute('GET', '/users', { meta: { operationId: 'listUsers' } }));
      const spec = gen.toJSON();
      const op = spec.paths['/users']?.get;
      expect(op?.operationId).toBe('listUsers');
    });

    it('includes summary and description from meta', () => {
      gen.addRoute(
        makeRoute('GET', '/users', {
          meta: { summary: 'List users', description: 'Returns all users' },
        }),
      );
      const spec = gen.toJSON();
      const op = spec.paths['/users']?.get;
      expect(op?.summary).toBe('List users');
      expect(op?.description).toBe('Returns all users');
    });

    it('includes tags from meta', () => {
      gen.addRoute(makeRoute('GET', '/users', { meta: { tags: ['users'] } }));
      const spec = gen.toJSON();
      const op = spec.paths['/users']?.get;
      expect(op?.tags).toContain('users');
    });

    it('marks operation as deprecated', () => {
      gen.addRoute(makeRoute('GET', '/legacy', { meta: { deprecated: true } }));
      const spec = gen.toJSON();
      expect(spec.paths['/legacy']?.get?.deprecated).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // Path parameters
  // -------------------------------------------------------------------------

  describe('path parameters', () => {
    it('generates path parameters from :param segments', () => {
      gen.addRoute(makeRoute('GET', '/users/:id'));
      const spec = gen.toJSON();
      const op = spec.paths['/users/{id}']?.get;
      const param = op?.parameters?.find((p) => p.name === 'id');
      expect(param).toBeDefined();
      expect(param?.in).toBe('path');
      expect(param?.required).toBe(true);
    });

    it('marks optional path params as not required', () => {
      gen.addRoute(makeRoute('GET', '/users/:id?'));
      const spec = gen.toJSON();
      const op = spec.paths['/users/{id}']?.get;
      const param = op?.parameters?.find((p) => p.name === 'id');
      expect(param?.required).toBe(false);
    });

    it('generates regex constraint as pattern', () => {
      gen.addRoute(makeRoute('GET', '/users/:id(\\d+)'));
      const spec = gen.toJSON();
      const op = spec.paths['/users/{id}']?.get;
      const param = op?.parameters?.find((p) => p.name === 'id');
      expect(param?.schema?.pattern).toBe('\\d+');
    });
  });

  // -------------------------------------------------------------------------
  // Request body
  // -------------------------------------------------------------------------

  describe('request body', () => {
    it('generates requestBody for POST with body schema', () => {
      const schema = s.object({ name: s.string() });
      gen.addRoute(makeRoute('POST', '/users', { body: schema }));
      const spec = gen.toJSON();
      const op = spec.paths['/users']?.post;
      expect(op?.requestBody).toBeDefined();
      expect(op?.requestBody?.content['application/json']).toBeDefined();
    });

    it('does not generate requestBody for GET', () => {
      const schema = s.object({ name: s.string() });
      gen.addRoute(makeRoute('GET', '/users', { body: schema }));
      const spec = gen.toJSON();
      const op = spec.paths['/users']?.get;
      expect(op?.requestBody).toBeUndefined();
    });
  });

  // -------------------------------------------------------------------------
  // Response
  // -------------------------------------------------------------------------

  describe('responses', () => {
    it('generates success response without schema', () => {
      gen.addRoute(makeRoute('GET', '/users'));
      const spec = gen.toJSON();
      const op = spec.paths['/users']?.get;
      expect(op?.responses['200']).toBeDefined();
    });

    it('generates success response with schema', () => {
      const schema = s.array(s.object({ id: s.number(), name: s.string() }));
      gen.addRoute(makeRoute('GET', '/users', { response: schema }));
      const spec = gen.toJSON();
      const op = spec.paths['/users']?.get;
      expect(op?.responses['200']?.content?.['application/json']?.schema).toBeDefined();
    });

    it('uses 201 as default for POST routes', () => {
      gen.addRoute(makeRoute('POST', '/users'));
      const spec = gen.toJSON();
      const op = spec.paths['/users']?.post;
      expect(op?.responses['201']).toBeDefined();
    });
  });

  // -------------------------------------------------------------------------
  // Tags
  // -------------------------------------------------------------------------

  describe('tags', () => {
    it('collects tags from all routes', () => {
      gen.addRoute(makeRoute('GET', '/users', { meta: { tags: ['users'] } }));
      gen.addRoute(makeRoute('GET', '/posts', { meta: { tags: ['posts'] } }));
      const spec = gen.toJSON();
      const tagNames = spec.tags?.map((t) => t.name);
      expect(tagNames).toContain('users');
      expect(tagNames).toContain('posts');
    });
  });

  // -------------------------------------------------------------------------
  // toJSONString / toYAML
  // -------------------------------------------------------------------------

  describe('serialization', () => {
    it('toJSONString() returns valid JSON', () => {
      gen.addRoute(makeRoute('GET', '/users'));
      const json = gen.toJSONString();
      expect(() => JSON.parse(json)).not.toThrow();
    });

    it('toYAML() returns a string containing openapi', () => {
      gen.addRoute(makeRoute('GET', '/users'));
      const yaml = gen.toYAML();
      expect(yaml).toContain('3.1.0');
      expect(yaml).toContain('Test API');
    });
  });
});

// ---------------------------------------------------------------------------
// schemaDescToOpenAPISchema
// ---------------------------------------------------------------------------

describe('schemaDescToOpenAPISchema', () => {
  it('converts string schema', () => {
    const schema = schemaDescToOpenAPISchema({ type: 'string' });
    expect(schema).toEqual({ type: 'string' });
  });

  it('converts number schema', () => {
    const schema = schemaDescToOpenAPISchema({ type: 'number' });
    expect(schema).toEqual({ type: 'number' });
  });

  it('converts boolean schema', () => {
    const schema = schemaDescToOpenAPISchema({ type: 'boolean' });
    expect(schema).toEqual({ type: 'boolean' });
  });

  it('converts object schema with properties', () => {
    const schema = schemaDescToOpenAPISchema({
      type: 'object',
      shape: {
        name: { type: 'string' },
        age: { type: 'number' },
      },
    });
    expect(schema.type).toBe('object');
    expect(schema.properties?.name).toEqual({ type: 'string' });
    expect(schema.properties?.age).toEqual({ type: 'number' });
    expect(schema.required).toContain('name');
    expect(schema.required).toContain('age');
  });

  it('marks optional fields as not required', () => {
    const schema = schemaDescToOpenAPISchema({
      type: 'object',
      shape: {
        required: { type: 'string' },
        optField: { type: 'string', optional: true },
      },
    });
    expect(schema.required).toContain('required');
    expect(schema.required).not.toContain('optField');
  });

  it('converts array schema', () => {
    const schema = schemaDescToOpenAPISchema({
      type: 'array',
      element: { type: 'string' },
    });
    expect(schema.type).toBe('array');
    expect(schema.items).toEqual({ type: 'string' });
  });

  it('converts enum schema', () => {
    const schema = schemaDescToOpenAPISchema({ type: 'enum', values: ['a', 'b', 'c'] });
    expect(schema.type).toBe('string');
    expect(schema.enum).toEqual(['a', 'b', 'c']);
  });

  it('converts nullable schema', () => {
    const schema = schemaDescToOpenAPISchema({ type: 'string', nullable: true });
    expect(schema.nullable).toBe(true);
    expect(schema.type).toBe('string');
  });

  it('converts literal schema', () => {
    const schema = schemaDescToOpenAPISchema({ type: 'literal', value: 'active' });
    expect(schema.type).toBe('string');
    expect(schema.const).toBe('active');
  });

  it('converts union schema to anyOf', () => {
    const schema = schemaDescToOpenAPISchema({
      type: 'union',
      schemas: [{ type: 'string' }, { type: 'number' }],
    });
    expect(schema.anyOf).toHaveLength(2);
  });

  it('converts date schema to string/date-time', () => {
    const schema = schemaDescToOpenAPISchema({ type: 'date' });
    expect(schema.type).toBe('string');
    expect(schema.format).toBe('date-time');
  });
});

// ---------------------------------------------------------------------------
// toOpenApiPath
// ---------------------------------------------------------------------------

describe('toOpenApiPath', () => {
  it('converts :param to {param}', () => {
    expect(toOpenApiPath('/users/:id')).toBe('/users/{id}');
  });

  it('converts optional :param? to {param}', () => {
    expect(toOpenApiPath('/users/:id?')).toBe('/users/{id}');
  });

  it('converts constrained :param(regex) to {param}', () => {
    expect(toOpenApiPath('/users/:id(\\d+)')).toBe('/users/{id}');
  });

  it('converts wildcard to {wildcard}', () => {
    expect(toOpenApiPath('/files/*')).toBe('/files/{wildcard}');
  });

  it('leaves static paths unchanged', () => {
    expect(toOpenApiPath('/users/profile')).toBe('/users/profile');
  });
});

// ---------------------------------------------------------------------------
// jsonToYaml
// ---------------------------------------------------------------------------

describe('jsonToYaml', () => {
  it('serializes null', () => {
    expect(jsonToYaml(null)).toBe('null');
  });

  it('serializes booleans', () => {
    expect(jsonToYaml(true)).toBe('true');
    expect(jsonToYaml(false)).toBe('false');
  });

  it('serializes numbers', () => {
    expect(jsonToYaml(42)).toBe('42');
  });

  it('serializes strings', () => {
    expect(jsonToYaml('hello')).toBe('hello');
  });

  it('serializes strings that need quoting', () => {
    expect(jsonToYaml('true')).toBe('"true"');
    expect(jsonToYaml('null')).toBe('"null"');
  });

  it('serializes empty array as []', () => {
    expect(jsonToYaml([])).toBe('[]');
  });

  it('serializes empty object as {}', () => {
    expect(jsonToYaml({})).toBe('{}');
  });

  it('serializes simple object', () => {
    const yaml = jsonToYaml({ name: 'test', version: '1.0.0' });
    expect(yaml).toContain('name: test');
    expect(yaml).toContain('"1.0.0"');
  });
});
