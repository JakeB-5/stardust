/**
 * @stardust/testing - HTTP Testing Utilities
 *
 * TestClient provides a supertest-like interface for testing HTTP servers
 * (HttpServer instances or plain Node.js http.Server) without a real network.
 * Each test starts the server on a random port and stops it after assertions.
 */

import { createServer, type Server, type IncomingMessage } from 'node:http';
import { request as httpRequest } from 'node:http';
import type { HttpMethod } from './types.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type AnyServer =
  | { listen(port: number, host: string, cb: () => void): void; close(cb?: (err?: Error) => void): void; address(): { port: number } | string | null }
  | { start(): Promise<void>; stop(): Promise<void>; address(): { host: string; port: number } | null };

interface TestResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
  json<T = unknown>(): T;
}

// ---------------------------------------------------------------------------
// RequestBuilder
// ---------------------------------------------------------------------------

/**
 * Fluent builder for constructing and executing test HTTP requests.
 */
export class RequestBuilder {
  private readonly method: HttpMethod;
  private readonly path: string;
  private readonly baseUrl: string;
  private _headers: Record<string, string> = {};
  private _body: string | undefined;
  private _query: Record<string, string> = {};

  constructor(method: HttpMethod, path: string, baseUrl: string) {
    this.method = method;
    this.path = path;
    this.baseUrl = baseUrl;
  }

  // -------------------------------------------------------------------------
  // Builder methods
  // -------------------------------------------------------------------------

  /**
   * Set a request header.
   */
  set(header: string, value: string): this {
    this._headers[header.toLowerCase()] = value;
    return this;
  }

  /**
   * Set the request body. Automatically sets Content-Type to application/json
   * when given an object.
   */
  send(body: unknown): this {
    if (typeof body === 'string') {
      this._body = body;
      if (!this._headers['content-type']) {
        this._headers['content-type'] = 'text/plain';
      }
    } else {
      this._body = JSON.stringify(body);
      this._headers['content-type'] = 'application/json';
    }
    return this;
  }

  /**
   * Set query string parameters.
   */
  query(params: Record<string, string | number | boolean>): this {
    for (const [key, value] of Object.entries(params)) {
      this._query[key] = String(value);
    }
    return this;
  }

  /**
   * Set a Bearer authorization header.
   */
  auth(token: string): this {
    this._headers['authorization'] = `Bearer ${token}`;
    return this;
  }

  /**
   * Add a Cookie header.
   */
  cookie(name: string, value: string): this {
    const existing = this._headers['cookie'];
    const newCookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}`;
    this._headers['cookie'] = existing ? `${existing}; ${newCookie}` : newCookie;
    return this;
  }

  /**
   * Set Content-Type header.
   */
  type(contentType: string): this {
    this._headers['content-type'] = contentType;
    return this;
  }

  /**
   * Set Accept header.
   */
  accept(mediaType: string): this {
    this._headers['accept'] = mediaType;
    return this;
  }

  // -------------------------------------------------------------------------
  // Execute + assert
  // -------------------------------------------------------------------------

  /**
   * Execute the request and assert the response status code.
   */
  async expect(statusOrHeader: number | string, value?: string): Promise<TestResponseWrapper> {
    const response = await this.execute();

    if (typeof statusOrHeader === 'number') {
      if (response.status !== statusOrHeader) {
        throw new Error(
          `Expected status ${statusOrHeader}, got ${response.status}.\nBody: ${response.body}`,
        );
      }
    } else {
      // Header assertion
      const headerVal = response.headers[statusOrHeader.toLowerCase()];
      if (value !== undefined) {
        if (!headerVal?.includes(value)) {
          throw new Error(
            `Expected header '${statusOrHeader}' to contain '${value}', got '${headerVal ?? '(not set)'}'`,
          );
        }
      } else if (!headerVal) {
        throw new Error(`Expected header '${statusOrHeader}' to be present`);
      }
    }

    return new TestResponseWrapper(response, this);
  }

  /**
   * Execute the request and assert the JSON body matches deeply.
   */
  async expectJson(expected: unknown): Promise<TestResponseWrapper> {
    const response = await this.execute();
    let actual: unknown;

    try {
      actual = JSON.parse(response.body);
    } catch {
      throw new Error(`Response body is not valid JSON: ${response.body}`);
    }

    const err = deepContains(actual, expected, '');
    if (err) {
      throw new Error(
        `expectJson failed: ${err}\n\nReceived: ${JSON.stringify(actual, null, 2)}`,
      );
    }

    return new TestResponseWrapper(response, this);
  }

  /**
   * Execute the request and assert the text body.
   */
  async expectText(expected: string): Promise<TestResponseWrapper> {
    const response = await this.execute();
    if (response.body !== expected) {
      throw new Error(
        `expectText failed.\nExpected: ${JSON.stringify(expected)}\nGot:      ${JSON.stringify(response.body)}`,
      );
    }
    return new TestResponseWrapper(response, this);
  }

  /**
   * Execute the request and assert the body contains a substring.
   */
  async expectBodyContains(substring: string): Promise<TestResponseWrapper> {
    const response = await this.execute();
    if (!response.body.includes(substring)) {
      throw new Error(
        `expectBodyContains failed: body does not contain ${JSON.stringify(substring)}.\nBody: ${response.body}`,
      );
    }
    return new TestResponseWrapper(response, this);
  }

  /**
   * Execute the request and return the raw response wrapper for manual assertions.
   */
  async then(resolve: (res: TestResponseWrapper) => void, reject: (err: Error) => void): Promise<void> {
    try {
      const res = await this.execute();
      resolve(new TestResponseWrapper(res, this));
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  }

  /**
   * Execute the request and return the raw response.
   */
  async execute(): Promise<TestResponse> {
    const qs = Object.keys(this._query).length
      ? '?' + new URLSearchParams(this._query).toString()
      : '';

    const fullPath = this.path + qs;
    const url = new URL(fullPath, this.baseUrl);

    return new Promise<TestResponse>((resolve, reject) => {
      const bodyData = this._body;

      if (bodyData !== undefined) {
        this._headers['content-length'] = Buffer.byteLength(bodyData, 'utf-8').toString();
      }

      const req = httpRequest(
        {
          hostname: url.hostname,
          port: Number(url.port),
          path: url.pathname + url.search,
          method: this.method,
          headers: this._headers,
        },
        (res: IncomingMessage) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => {
            const rawBody = Buffer.concat(chunks).toString('utf-8');
            const headers: Record<string, string> = {};
            for (const [key, val] of Object.entries(res.headers)) {
              if (val !== undefined) {
                headers[key] = Array.isArray(val) ? val.join(', ') : val;
              }
            }
            resolve({
              status: res.statusCode ?? 0,
              headers,
              body: rawBody,
              json<T>(): T {
                return JSON.parse(rawBody) as T;
              },
            });
          });
          res.on('error', reject);
        },
      );

      req.on('error', reject);

      if (bodyData !== undefined) {
        req.write(bodyData, 'utf-8');
      }

      req.end();
    });
  }
}

// ---------------------------------------------------------------------------
// TestResponseWrapper (chainable response)
// ---------------------------------------------------------------------------

export class TestResponseWrapper {
  readonly status: number;
  readonly headers: Record<string, string>;
  readonly body: string;
  private readonly builder: RequestBuilder;

  constructor(response: TestResponse, builder: RequestBuilder) {
    this.status = response.status;
    this.headers = response.headers;
    this.body = response.body;
    this.builder = builder;
  }

  /**
   * Parse the body as JSON.
   */
  json<T = unknown>(): T {
    return JSON.parse(this.body) as T;
  }

  /**
   * Assert this response's status code.
   */
  expectStatus(code: number): this {
    if (this.status !== code) {
      throw new Error(`Expected status ${code}, got ${this.status}.\nBody: ${this.body}`);
    }
    return this;
  }

  /**
   * Assert a response header value.
   */
  expectHeader(name: string, value: string): this {
    const actual = this.headers[name.toLowerCase()];
    if (!actual?.includes(value)) {
      throw new Error(
        `Expected header '${name}' to contain '${value}', got '${actual ?? '(not set)'}'`,
      );
    }
    return this;
  }

  /**
   * Assert JSON body deeply contains `expected`.
   */
  expectJson(expected: unknown): this {
    let actual: unknown;
    try {
      actual = JSON.parse(this.body);
    } catch {
      throw new Error(`Response body is not valid JSON: ${this.body}`);
    }

    const err = deepContains(actual, expected, '');
    if (err) {
      throw new Error(
        `expectJson failed: ${err}\n\nReceived: ${JSON.stringify(actual, null, 2)}`,
      );
    }
    return this;
  }

  /**
   * Assert exact text body.
   */
  expectText(expected: string): this {
    if (this.body !== expected) {
      throw new Error(
        `expectText: expected ${JSON.stringify(expected)}, got ${JSON.stringify(this.body)}`,
      );
    }
    return this;
  }

  /**
   * Assert body contains a substring.
   */
  expectBodyContains(substring: string): this {
    if (!this.body.includes(substring)) {
      throw new Error(
        `expectBodyContains: body does not contain ${JSON.stringify(substring)}`,
      );
    }
    return this;
  }
}

// ---------------------------------------------------------------------------
// TestClient
// ---------------------------------------------------------------------------

/**
 * HTTP test client that starts a server on a random port,
 * runs requests, and shuts the server down.
 *
 * Works with @stardust/http HttpServer or any Node.js http.Server.
 *
 * @example
 * const server = new HttpServer({ port: 0 });
 * server.use(myRouter.routes());
 *
 * const client = new TestClient(server);
 * await client.start();
 *
 * await client.request('GET', '/health').expect(200);
 * await client.request('POST', '/users').send({ name: 'Alice' }).expect(201);
 *
 * await client.stop();
 */
export class TestClient {
  private readonly serverInstance: AnyServer;
  private baseUrl: string = '';
  private started = false;

  constructor(server: AnyServer) {
    this.serverInstance = server;
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  /**
   * Start the server on a random available port.
   */
  async start(): Promise<void> {
    if (this.started) return;

    const server = this.serverInstance;

    // Check if this is a Stardust HttpServer (has start() method)
    if ('start' in server && typeof server.start === 'function') {
      await server.start();
      const addr = (server as { address(): { host: string; port: number } | null }).address();
      if (!addr) throw new Error('Server did not bind to an address');
      this.baseUrl = `http://127.0.0.1:${addr.port}`;
    } else {
      // Plain Node.js server
      await new Promise<void>((resolve, reject) => {
        const nodeServer = server as {
          listen(port: number, host: string, cb: () => void): void;
          address(): { port: number } | string | null;
        };
        nodeServer.listen(0, '127.0.0.1', () => {
          const addr = nodeServer.address();
          if (addr && typeof addr === 'object') {
            this.baseUrl = `http://127.0.0.1:${addr.port}`;
            resolve();
          } else {
            reject(new Error('Failed to get server address'));
          }
        });
      });
    }

    this.started = true;
  }

  /**
   * Stop the server.
   */
  async stop(): Promise<void> {
    if (!this.started) return;
    this.started = false;

    const server = this.serverInstance;

    if ('stop' in server && typeof server.stop === 'function') {
      await server.stop();
    } else {
      await new Promise<void>((resolve, reject) => {
        const nodeServer = server as {
          close(cb?: (err?: Error) => void): void;
        };
        nodeServer.close((err) => {
          if (err) reject(err);
          else resolve();
        });
      });
    }
  }

  // -------------------------------------------------------------------------
  // Request builder
  // -------------------------------------------------------------------------

  /**
   * Create a request builder for the given method and path.
   *
   * @example
   * await client.request('GET', '/users').expect(200);
   */
  request(method: HttpMethod, path: string): RequestBuilder {
    if (!this.started) {
      throw new Error('TestClient is not started. Call await client.start() first.');
    }
    return new RequestBuilder(method, path, this.baseUrl);
  }

  /**
   * Shorthand for GET requests.
   */
  get(path: string): RequestBuilder {
    return this.request('GET', path);
  }

  /**
   * Shorthand for POST requests.
   */
  post(path: string): RequestBuilder {
    return this.request('POST', path);
  }

  /**
   * Shorthand for PUT requests.
   */
  put(path: string): RequestBuilder {
    return this.request('PUT', path);
  }

  /**
   * Shorthand for PATCH requests.
   */
  patch(path: string): RequestBuilder {
    return this.request('PATCH', path);
  }

  /**
   * Shorthand for DELETE requests.
   */
  delete(path: string): RequestBuilder {
    return this.request('DELETE', path);
  }

  /**
   * Shorthand for HEAD requests.
   */
  head(path: string): RequestBuilder {
    return this.request('HEAD', path);
  }

  /**
   * Shorthand for OPTIONS requests.
   */
  options(path: string): RequestBuilder {
    return this.request('OPTIONS', path);
  }

  // -------------------------------------------------------------------------
  // Accessors
  // -------------------------------------------------------------------------

  /**
   * The base URL of the running server (e.g. http://127.0.0.1:54321).
   */
  get url(): string {
    return this.baseUrl;
  }

  /**
   * Whether the server is currently running.
   */
  get isRunning(): boolean {
    return this.started;
  }
}

// ---------------------------------------------------------------------------
// createTestClient helper
// ---------------------------------------------------------------------------

/**
 * Create a TestClient from a Node.js request handler function.
 *
 * @example
 * const client = await createTestClient((req, res) => {
 *   res.writeHead(200);
 *   res.end('hello');
 * });
 * await client.get('/').expect(200).then(...);
 * await client.stop();
 */
export async function createTestClient(
  handler: (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => void,
): Promise<TestClient> {
  const server = createServer(handler);
  const client = new TestClient(server as unknown as AnyServer);
  await client.start();
  return client;
}

// ---------------------------------------------------------------------------
// withTestClient helper (auto start/stop)
// ---------------------------------------------------------------------------

/**
 * Run tests against a server within a managed lifecycle.
 * Automatically starts and stops the server.
 *
 * @example
 * await withTestClient(myServer, async (client) => {
 *   await client.get('/health').expect(200);
 * });
 */
export async function withTestClient<T>(
  server: AnyServer,
  fn: (client: TestClient) => Promise<T>,
): Promise<T> {
  const client = new TestClient(server);
  await client.start();
  try {
    return await fn(client);
  } finally {
    await client.stop();
  }
}

// ---------------------------------------------------------------------------
// Internal deep-contains check (same as in assertions.ts but local)
// ---------------------------------------------------------------------------

function deepContains(actual: unknown, expected: unknown, path: string): string | null {
  if (expected === null || expected === undefined) {
    return actual === expected
      ? null
      : `${path || 'root'}: expected ${String(expected)}, got ${String(actual)}`;
  }

  if (typeof expected === 'object' && !Array.isArray(expected)) {
    if (typeof actual !== 'object' || actual === null || Array.isArray(actual)) {
      return `${path || 'root'}: expected object, got ${typeof actual}`;
    }
    for (const key of Object.keys(expected as Record<string, unknown>)) {
      const err = deepContains(
        (actual as Record<string, unknown>)[key],
        (expected as Record<string, unknown>)[key],
        path ? `${path}.${key}` : key,
      );
      if (err) return err;
    }
    return null;
  }

  if (Array.isArray(expected)) {
    if (!Array.isArray(actual)) {
      return `${path || 'root'}: expected array, got ${typeof actual}`;
    }
    for (let i = 0; i < expected.length; i++) {
      const err = deepContains(actual[i], expected[i], `${path}[${i}]`);
      if (err) return err;
    }
    return null;
  }

  if (actual !== expected) {
    return `${path || 'root'}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`;
  }
  return null;
}
