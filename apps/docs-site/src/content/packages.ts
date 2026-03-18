// Complete documentation data for all 21 Stardust packages

import type { PackageDoc } from '../types';

export const packages: PackageDoc[] = [
  {
    name: 'core',
    fullName: '@stardust/core',
    description:
      'Foundational utilities, base types, and shared abstractions used across all Stardust packages. Includes result types, error handling, configuration primitives, and lifecycle management.',
    layer: 'core',
    version: '0.1.0',
    installCommand: 'pnpm add @stardust/core',
    repoPath: 'packages/core',
    tags: ['foundation', 'types', 'errors', 'config', 'lifecycle'],
    apiSummary: [
      {
        kind: 'type',
        name: 'Result<T, E>',
        signature: 'type Result<T, E = Error> = Ok<T> | Err<E>',
        description: 'Discriminated union for safe error handling without exceptions.',
        example: 'const r: Result<number> = ok(42);',
      },
      {
        kind: 'function',
        name: 'ok',
        signature: 'function ok<T>(value: T): Ok<T>',
        description: 'Creates a successful Result value.',
        params: [{ name: 'value', type: 'T', description: 'The success value.' }],
        returns: 'Ok<T>',
      },
      {
        kind: 'function',
        name: 'err',
        signature: 'function err<E = Error>(error: E): Err<E>',
        description: 'Creates a failed Result value.',
        params: [{ name: 'error', type: 'E', description: 'The error value.' }],
        returns: 'Err<E>',
      },
      {
        kind: 'class',
        name: 'StardustError',
        signature: 'class StardustError extends Error',
        description: 'Base error class with code, context, and cause support.',
      },
      {
        kind: 'function',
        name: 'defineConfig',
        signature: 'function defineConfig<T>(schema: ZodSchema<T>, raw: unknown): T',
        description: 'Validates and parses configuration objects against a schema.',
      },
      {
        kind: 'interface',
        name: 'Lifecycle',
        signature: 'interface Lifecycle { start(): Promise<void>; stop(): Promise<void>; }',
        description: 'Standard lifecycle interface implemented by all services.',
      },
    ],
    quickExample: {
      title: 'Result-based error handling',
      description: 'Use Result types to handle errors without throwing exceptions.',
      language: 'typescript',
      code: `import { ok, err, Result, StardustError } from '@stardust/core';

async function fetchUser(id: string): Promise<Result<User>> {
  if (!id) {
    return err(new StardustError('INVALID_ID', 'User ID is required'));
  }

  const user = await db.users.findById(id);
  if (!user) {
    return err(new StardustError('NOT_FOUND', \`User \${id} not found\`));
  }

  return ok(user);
}

const result = await fetchUser('u_123');
if (result.ok) {
  console.log('Found user:', result.value.name);
} else {
  console.error('Error:', result.error.message);
}`,
    },
  },
  {
    name: 'ui',
    fullName: '@stardust/ui',
    description:
      'React component library with accessible, themeable UI primitives. Includes buttons, forms, modals, tables, and layout components built on top of the Stardust design system.',
    layer: 'application',
    version: '0.1.0',
    installCommand: 'pnpm add @stardust/ui',
    repoPath: 'packages/ui',
    tags: ['react', 'components', 'design-system', 'accessibility', 'ui'],
    apiSummary: [
      {
        kind: 'function',
        name: 'Button',
        signature: 'function Button(props: ButtonProps): JSX.Element',
        description: 'Accessible button component with variant and size props.',
      },
      {
        kind: 'function',
        name: 'Input',
        signature: 'function Input(props: InputProps): JSX.Element',
        description: 'Form input with label, error state, and helper text.',
      },
      {
        kind: 'function',
        name: 'Modal',
        signature: 'function Modal(props: ModalProps): JSX.Element',
        description: 'Accessible modal dialog with focus trap and keyboard handling.',
      },
      {
        kind: 'function',
        name: 'Table',
        signature: 'function Table<T>(props: TableProps<T>): JSX.Element',
        description: 'Data table with sorting, pagination, and row selection.',
      },
      {
        kind: 'function',
        name: 'ThemeProvider',
        signature: 'function ThemeProvider(props: ThemeProviderProps): JSX.Element',
        description: 'Context provider for theme customization.',
      },
    ],
    quickExample: {
      title: 'Basic UI components',
      description: 'Use Stardust UI components in your React application.',
      language: 'tsx',
      code: `import { Button, Input, Modal, ThemeProvider } from '@stardust/ui';
import { useState } from 'react';

function LoginForm() {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');

  return (
    <ThemeProvider theme="light">
      <Button variant="primary" onClick={() => setOpen(true)}>
        Sign In
      </Button>

      <Modal open={open} onClose={() => setOpen(false)} title="Sign In">
        <Input
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
        />
        <Button variant="primary" type="submit" fullWidth>
          Continue
        </Button>
      </Modal>
    </ThemeProvider>
  );
}`,
    },
  },
  {
    name: 'http',
    fullName: '@stardust/http',
    description:
      'HTTP client and server utilities. Provides a typed fetch wrapper, middleware pipeline, request/response helpers, and integrations with popular Node.js HTTP frameworks.',
    layer: 'infrastructure',
    version: '0.1.0',
    installCommand: 'pnpm add @stardust/http',
    repoPath: 'packages/http',
    tags: ['http', 'fetch', 'client', 'server', 'middleware'],
    apiSummary: [
      {
        kind: 'class',
        name: 'HttpClient',
        signature: 'class HttpClient',
        description: 'Typed HTTP client with interceptors, retry, and timeout support.',
      },
      {
        kind: 'function',
        name: 'createHttpClient',
        signature: 'function createHttpClient(options: HttpClientOptions): HttpClient',
        description: 'Factory function for creating configured HTTP clients.',
      },
      {
        kind: 'function',
        name: 'middleware',
        signature: 'function middleware(handler: MiddlewareFn): Middleware',
        description: 'Creates a reusable middleware from a handler function.',
      },
      {
        kind: 'type',
        name: 'HttpResponse<T>',
        signature: 'type HttpResponse<T> = { status: number; data: T; headers: Headers }',
        description: 'Typed HTTP response wrapper.',
      },
    ],
    quickExample: {
      title: 'Typed HTTP client',
      description: 'Make typed HTTP requests with automatic retry and error handling.',
      language: 'typescript',
      code: `import { createHttpClient } from '@stardust/http';

const client = createHttpClient({
  baseUrl: 'https://api.example.com',
  timeout: 5000,
  retry: { attempts: 3, backoff: 'exponential' },
  headers: { 'X-Api-Version': '2' },
});

interface User {
  id: string;
  name: string;
  email: string;
}

// Fully typed response
const response = await client.get<User[]>('/users', {
  params: { page: 1, limit: 20 },
});

console.log(response.data); // User[]
console.log(response.status); // 200`,
    },
  },
  {
    name: 'auth',
    fullName: '@stardust/auth',
    description:
      'Authentication and authorization primitives. Supports JWT, session-based auth, OAuth2 flows, RBAC permission checks, and middleware for protecting routes.',
    layer: 'application',
    version: '0.1.0',
    installCommand: 'pnpm add @stardust/auth',
    repoPath: 'packages/auth',
    tags: ['auth', 'jwt', 'oauth', 'rbac', 'permissions', 'sessions'],
    apiSummary: [
      {
        kind: 'function',
        name: 'createJwt',
        signature: 'function createJwt(payload: JwtPayload, options: JwtOptions): string',
        description: 'Creates a signed JWT token.',
      },
      {
        kind: 'function',
        name: 'verifyJwt',
        signature: 'function verifyJwt<T>(token: string, secret: string): Result<T>',
        description: 'Verifies and decodes a JWT token, returning a Result.',
      },
      {
        kind: 'class',
        name: 'AuthMiddleware',
        signature: 'class AuthMiddleware',
        description: 'HTTP middleware for protecting routes with JWT or session auth.',
      },
      {
        kind: 'function',
        name: 'checkPermission',
        signature: 'function checkPermission(user: AuthUser, permission: string): boolean',
        description: 'RBAC permission check against user roles.',
      },
      {
        kind: 'class',
        name: 'OAuthProvider',
        signature: 'class OAuthProvider',
        description: 'OAuth2 provider integration (Google, GitHub, etc.).',
      },
    ],
    quickExample: {
      title: 'JWT authentication middleware',
      description: 'Protect API routes with JWT-based authentication.',
      language: 'typescript',
      code: `import { AuthMiddleware, createJwt, checkPermission } from '@stardust/auth';

// Create middleware
const auth = new AuthMiddleware({
  secret: process.env.JWT_SECRET!,
  algorithms: ['HS256'],
});

// Protect a route
app.get('/api/admin', auth.required(), (req, res) => {
  const user = req.user; // Typed AuthUser

  if (!checkPermission(user, 'admin:read')) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  res.json({ message: 'Welcome admin!' });
});

// Generate token on login
const token = createJwt(
  { sub: user.id, roles: ['admin'] },
  { secret: process.env.JWT_SECRET!, expiresIn: '7d' }
);`,
    },
  },
  {
    name: 'db',
    fullName: '@stardust/db',
    description:
      'Database abstraction layer with connection pooling, query building, migrations, and typed repository patterns. Supports PostgreSQL, MySQL, and SQLite.',
    layer: 'infrastructure',
    version: '0.1.0',
    installCommand: 'pnpm add @stardust/db',
    repoPath: 'packages/db',
    tags: ['database', 'sql', 'orm', 'migrations', 'repository', 'postgresql'],
    apiSummary: [
      {
        kind: 'function',
        name: 'createDatabase',
        signature: 'function createDatabase(config: DatabaseConfig): Database',
        description: 'Creates a database connection pool with the given configuration.',
      },
      {
        kind: 'class',
        name: 'Repository<T>',
        signature: 'class Repository<T extends Entity>',
        description: 'Generic typed repository with CRUD operations and query builder.',
      },
      {
        kind: 'function',
        name: 'migrate',
        signature: 'function migrate(db: Database, dir: string): Promise<void>',
        description: 'Runs pending database migrations from the specified directory.',
      },
      {
        kind: 'function',
        name: 'transaction',
        signature: 'function transaction<T>(db: Database, fn: (trx: Transaction) => Promise<T>): Promise<T>',
        description: 'Executes a function within a database transaction.',
      },
    ],
    quickExample: {
      title: 'Database repository pattern',
      description: 'Use typed repositories for clean data access.',
      language: 'typescript',
      code: `import { createDatabase, Repository, transaction } from '@stardust/db';

const db = createDatabase({
  driver: 'postgresql',
  url: process.env.DATABASE_URL!,
  pool: { min: 2, max: 10 },
});

interface User {
  id: string;
  email: string;
  name: string;
  createdAt: Date;
}

const users = new Repository<User>(db, 'users');

// Typed queries
const user = await users.findOne({ email: 'alice@example.com' });
const allActive = await users.find({ active: true }, { limit: 50 });

// Transactions
await transaction(db, async (trx) => {
  const newUser = await users.create({ email: 'bob@example.com', name: 'Bob' }, trx);
  await audit.create({ action: 'user.created', userId: newUser.id }, trx);
});`,
    },
  },
  {
    name: 'cache',
    fullName: '@stardust/cache',
    description:
      'Caching abstraction with support for in-memory, Redis, and multi-tier caching strategies. Includes TTL management, cache invalidation, and cache-aside patterns.',
    layer: 'infrastructure',
    version: '0.1.0',
    installCommand: 'pnpm add @stardust/cache',
    repoPath: 'packages/cache',
    tags: ['cache', 'redis', 'memory', 'ttl', 'invalidation'],
    apiSummary: [
      {
        kind: 'function',
        name: 'createCache',
        signature: 'function createCache(options: CacheOptions): Cache',
        description: 'Creates a cache instance (memory or Redis backend).',
      },
      {
        kind: 'function',
        name: 'cached',
        signature: 'function cached<T>(key: string, fn: () => Promise<T>, ttl?: number): Promise<T>',
        description: 'Cache-aside helper: returns cached value or calls fn and caches the result.',
      },
      {
        kind: 'class',
        name: 'CacheManager',
        signature: 'class CacheManager',
        description: 'Multi-tier cache manager with L1 (memory) and L2 (Redis) layers.',
      },
      {
        kind: 'function',
        name: 'invalidatePattern',
        signature: 'function invalidatePattern(cache: Cache, pattern: string): Promise<number>',
        description: 'Invalidates all cache keys matching a glob pattern.',
      },
    ],
    quickExample: {
      title: 'Cache-aside pattern',
      description: 'Cache expensive computations with automatic invalidation.',
      language: 'typescript',
      code: `import { createCache, cached, invalidatePattern } from '@stardust/cache';

const cache = createCache({
  backend: 'redis',
  url: process.env.REDIS_URL!,
  defaultTtl: 300, // 5 minutes
});

// Cache-aside: auto-fetch on miss
async function getUserProfile(userId: string) {
  return cached(
    \`user:profile:\${userId}\`,
    () => db.users.findById(userId),
    600 // 10 minutes
  );
}

// Manual cache operations
await cache.set('config:features', featureFlags, 3600);
const flags = await cache.get<FeatureFlags>('config:features');

// Pattern invalidation
await invalidatePattern(cache, 'user:profile:*'); // clear all user profiles`,
    },
  },
  {
    name: 'events',
    fullName: '@stardust/events',
    description:
      'Type-safe event bus and pub/sub system. Supports in-process events, distributed events via Redis, event schemas with Zod validation, and dead-letter queues.',
    layer: 'infrastructure',
    version: '0.1.0',
    installCommand: 'pnpm add @stardust/events',
    repoPath: 'packages/events',
    tags: ['events', 'pubsub', 'eventbus', 'typed', 'redis'],
    apiSummary: [
      {
        kind: 'function',
        name: 'createEventBus',
        signature: 'function createEventBus(options?: EventBusOptions): EventBus',
        description: 'Creates a typed event bus (in-process or distributed).',
      },
      {
        kind: 'function',
        name: 'defineEvent',
        signature: 'function defineEvent<T>(name: string, schema: ZodSchema<T>): EventDefinition<T>',
        description: 'Defines a typed event with runtime schema validation.',
      },
      {
        kind: 'class',
        name: 'EventBus',
        signature: 'class EventBus',
        description: 'Core event bus with publish, subscribe, and unsubscribe methods.',
      },
    ],
    quickExample: {
      title: 'Type-safe event bus',
      description: 'Publish and subscribe to typed events across your application.',
      language: 'typescript',
      code: `import { createEventBus, defineEvent } from '@stardust/events';
import { z } from 'zod';

// Define typed events with schemas
const UserCreated = defineEvent('user.created', z.object({
  userId: z.string(),
  email: z.string().email(),
  plan: z.enum(['free', 'pro', 'enterprise']),
}));

const bus = createEventBus();

// Subscribe
bus.on(UserCreated, async (event) => {
  // event is fully typed
  await sendWelcomeEmail(event.email);
  await analytics.track('user_signup', { plan: event.plan });
});

// Publish
await bus.emit(UserCreated, {
  userId: 'u_123',
  email: 'alice@example.com',
  plan: 'pro',
});`,
    },
  },
  {
    name: 'queue',
    fullName: '@stardust/queue',
    description:
      'Job queue with priority scheduling, retries, rate limiting, and progress tracking. Supports Redis-backed queues with BullMQ and in-memory queues for testing.',
    layer: 'infrastructure',
    version: '0.1.0',
    installCommand: 'pnpm add @stardust/queue',
    repoPath: 'packages/queue',
    tags: ['queue', 'jobs', 'background', 'retry', 'bullmq', 'workers'],
    apiSummary: [
      {
        kind: 'function',
        name: 'createQueue',
        signature: 'function createQueue<T>(name: string, options?: QueueOptions): Queue<T>',
        description: 'Creates a named job queue with configurable options.',
      },
      {
        kind: 'function',
        name: 'createWorker',
        signature: 'function createWorker<T>(queue: Queue<T>, processor: JobProcessor<T>): Worker',
        description: 'Creates a worker that processes jobs from a queue.',
      },
      {
        kind: 'class',
        name: 'Queue<T>',
        signature: 'class Queue<T>',
        description: 'Job queue with add, pause, resume, and drain methods.',
      },
    ],
    quickExample: {
      title: 'Background job processing',
      description: 'Queue and process jobs with automatic retries.',
      language: 'typescript',
      code: `import { createQueue, createWorker } from '@stardust/queue';

interface EmailJob {
  to: string;
  subject: string;
  template: string;
  data: Record<string, unknown>;
}

const emailQueue = createQueue<EmailJob>('emails', {
  redis: process.env.REDIS_URL!,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
  },
});

// Add jobs
await emailQueue.add({ to: 'alice@example.com', subject: 'Welcome!', template: 'welcome', data: {} });

// Process jobs
const worker = createWorker(emailQueue, async (job) => {
  await sendEmail(job.data);
  job.updateProgress(100);
});

worker.on('completed', (job) => console.log('Email sent:', job.id));
worker.on('failed', (job, err) => console.error('Failed:', err));`,
    },
  },
  {
    name: 'logging',
    fullName: '@stardust/logging',
    description:
      'Structured logging with log levels, context propagation, log rotation, and multiple transport targets (console, file, HTTP). Built on pino for high performance.',
    layer: 'infrastructure',
    version: '0.1.0',
    installCommand: 'pnpm add @stardust/logging',
    repoPath: 'packages/logging',
    tags: ['logging', 'structured', 'pino', 'context', 'transports'],
    apiSummary: [
      {
        kind: 'function',
        name: 'createLogger',
        signature: 'function createLogger(options: LoggerOptions): Logger',
        description: 'Creates a structured logger with the given configuration.',
      },
      {
        kind: 'function',
        name: 'withContext',
        signature: 'function withContext(logger: Logger, context: Record<string, unknown>): Logger',
        description: 'Creates a child logger with additional context fields.',
      },
      {
        kind: 'class',
        name: 'Logger',
        signature: 'class Logger',
        description: 'Structured logger with info, warn, error, debug, and trace methods.',
      },
    ],
    quickExample: {
      title: 'Structured logging with context',
      description: 'Log structured data with context propagation.',
      language: 'typescript',
      code: `import { createLogger, withContext } from '@stardust/logging';

const logger = createLogger({
  level: process.env.LOG_LEVEL ?? 'info',
  format: process.env.NODE_ENV === 'production' ? 'json' : 'pretty',
  transports: ['console'],
});

// Request-scoped child logger
function handleRequest(req: Request) {
  const log = withContext(logger, {
    requestId: req.headers['x-request-id'],
    userId: req.user?.id,
    path: req.path,
  });

  log.info('Request started');

  try {
    const result = processRequest(req);
    log.info('Request completed', { statusCode: 200 });
    return result;
  } catch (error) {
    log.error('Request failed', { error, statusCode: 500 });
    throw error;
  }
}`,
    },
  },
  {
    name: 'metrics',
    fullName: '@stardust/metrics',
    description:
      'Application metrics collection and reporting. Supports counters, gauges, histograms, and summaries with Prometheus export, OpenTelemetry integration, and Grafana dashboards.',
    layer: 'infrastructure',
    version: '0.1.0',
    installCommand: 'pnpm add @stardust/metrics',
    repoPath: 'packages/metrics',
    tags: ['metrics', 'prometheus', 'opentelemetry', 'monitoring', 'observability'],
    apiSummary: [
      {
        kind: 'function',
        name: 'createMetrics',
        signature: 'function createMetrics(options?: MetricsOptions): MetricsRegistry',
        description: 'Creates a metrics registry for collecting and exporting metrics.',
      },
      {
        kind: 'function',
        name: 'counter',
        signature: 'function counter(name: string, help: string, labels?: string[]): Counter',
        description: 'Creates a monotonically increasing counter metric.',
      },
      {
        kind: 'function',
        name: 'histogram',
        signature: 'function histogram(name: string, help: string, buckets?: number[]): Histogram',
        description: 'Creates a histogram for measuring distributions.',
      },
      {
        kind: 'function',
        name: 'gauge',
        signature: 'function gauge(name: string, help: string, labels?: string[]): Gauge',
        description: 'Creates a gauge metric that can go up and down.',
      },
    ],
    quickExample: {
      title: 'Application metrics',
      description: 'Track request counts, latencies, and custom business metrics.',
      language: 'typescript',
      code: `import { createMetrics, counter, histogram } from '@stardust/metrics';

const metrics = createMetrics({ prefix: 'myapp' });

const requestCount = counter(
  'http_requests_total',
  'Total HTTP requests',
  ['method', 'path', 'status']
);

const requestDuration = histogram(
  'http_request_duration_seconds',
  'HTTP request duration in seconds',
  [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5]
);

// In your HTTP middleware
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = (Date.now() - start) / 1000;
    requestCount.inc({ method: req.method, path: req.path, status: res.statusCode });
    requestDuration.observe(duration, { method: req.method });
  });
  next();
});

// Expose Prometheus endpoint
app.get('/metrics', async (req, res) => {
  res.set('Content-Type', 'text/plain');
  res.send(await metrics.export());
});`,
    },
  },
  {
    name: 'router',
    fullName: '@stardust/router',
    description:
      'Type-safe HTTP router with parameter validation, middleware composition, file-based routing, and OpenAPI schema generation from route definitions.',
    layer: 'application',
    version: '0.1.0',
    installCommand: 'pnpm add @stardust/router',
    repoPath: 'packages/router',
    tags: ['router', 'http', 'openapi', 'validation', 'middleware'],
    apiSummary: [
      {
        kind: 'function',
        name: 'createRouter',
        signature: 'function createRouter(options?: RouterOptions): Router',
        description: 'Creates a typed HTTP router.',
      },
      {
        kind: 'function',
        name: 'route',
        signature: 'function route(config: RouteConfig): RouteHandler',
        description: 'Defines a typed route with input/output schemas.',
      },
      {
        kind: 'function',
        name: 'generateOpenApi',
        signature: 'function generateOpenApi(router: Router): OpenApiDocument',
        description: 'Generates an OpenAPI 3.1 document from router definitions.',
      },
    ],
    quickExample: {
      title: 'Type-safe routing',
      description: 'Define routes with automatic validation and OpenAPI generation.',
      language: 'typescript',
      code: `import { createRouter, route } from '@stardust/router';
import { z } from 'zod';

const router = createRouter({ prefix: '/api/v1' });

const getUser = route({
  method: 'GET',
  path: '/users/:id',
  params: z.object({ id: z.string().uuid() }),
  response: z.object({ id: z.string(), name: z.string(), email: z.string() }),
  handler: async ({ params }) => {
    const user = await db.users.findById(params.id);
    if (!user) throw new NotFoundError(\`User \${params.id} not found\`);
    return user;
  },
});

const createUser = route({
  method: 'POST',
  path: '/users',
  body: z.object({ name: z.string().min(1), email: z.string().email() }),
  response: z.object({ id: z.string() }),
  handler: async ({ body }) => {
    const user = await db.users.create(body);
    return { id: user.id };
  },
});

router.register(getUser, createUser);`,
    },
  },
  {
    name: 'validation',
    fullName: '@stardust/validation',
    description:
      'Schema validation utilities built on Zod. Provides common schema presets, custom validators, error formatting, and integration helpers for forms and APIs.',
    layer: 'core',
    version: '0.1.0',
    installCommand: 'pnpm add @stardust/validation',
    repoPath: 'packages/validation',
    tags: ['validation', 'zod', 'schema', 'forms', 'parsing'],
    apiSummary: [
      {
        kind: 'constant',
        name: 'schemas',
        signature: 'const schemas: CommonSchemas',
        description: 'Pre-built schemas for common types: email, uuid, url, phone, date.',
      },
      {
        kind: 'function',
        name: 'validate',
        signature: 'function validate<T>(schema: ZodSchema<T>, data: unknown): Result<T, ValidationError>',
        description: 'Validates data against a schema, returning a typed Result.',
      },
      {
        kind: 'function',
        name: 'formatErrors',
        signature: 'function formatErrors(error: ZodError): Record<string, string[]>',
        description: 'Formats Zod errors into a flat field-keyed error map.',
      },
    ],
    quickExample: {
      title: 'Form validation',
      description: 'Validate form data with rich error messages.',
      language: 'typescript',
      code: `import { validate, schemas, formatErrors } from '@stardust/validation';
import { z } from 'zod';

const SignupSchema = z.object({
  email: schemas.email,
  password: z.string().min(8, 'Password must be at least 8 characters'),
  name: z.string().min(1, 'Name is required').max(100),
  birthDate: schemas.date.optional(),
});

const result = validate(SignupSchema, formData);

if (!result.ok) {
  const fieldErrors = formatErrors(result.error.zodError);
  // { email: ['Invalid email'], password: ['Password must be at least 8 characters'] }
  return { errors: fieldErrors };
}

// result.value is fully typed as z.infer<typeof SignupSchema>
await createUser(result.value);`,
    },
  },
  {
    name: 'crypto',
    fullName: '@stardust/crypto',
    description:
      'Cryptographic utilities for hashing, encryption, key derivation, and secure random generation. Uses Web Crypto API for compatibility across Node.js and edge runtimes.',
    layer: 'core',
    version: '0.1.0',
    installCommand: 'pnpm add @stardust/crypto',
    repoPath: 'packages/crypto',
    tags: ['crypto', 'encryption', 'hashing', 'security', 'keys'],
    apiSummary: [
      {
        kind: 'function',
        name: 'hash',
        signature: 'function hash(data: string | Uint8Array, algorithm?: HashAlgorithm): Promise<string>',
        description: 'Hashes data using SHA-256 (default) or other algorithms.',
      },
      {
        kind: 'function',
        name: 'bcrypt',
        signature: 'const bcrypt: { hash(pwd: string): Promise<string>; compare(pwd: string, hash: string): Promise<boolean> }',
        description: 'Password hashing and comparison using bcrypt.',
      },
      {
        kind: 'function',
        name: 'encrypt',
        signature: 'function encrypt(data: string, key: CryptoKey): Promise<EncryptedPayload>',
        description: 'Encrypts data using AES-GCM.',
      },
      {
        kind: 'function',
        name: 'randomBytes',
        signature: 'function randomBytes(length: number): Uint8Array',
        description: 'Generates cryptographically secure random bytes.',
      },
    ],
    quickExample: {
      title: 'Password hashing and encryption',
      description: 'Securely hash passwords and encrypt sensitive data.',
      language: 'typescript',
      code: `import { bcrypt, encrypt, decrypt, generateKey, randomBytes } from '@stardust/crypto';

// Password hashing
const hashedPassword = await bcrypt.hash(plainTextPassword);
const isValid = await bcrypt.compare(loginPassword, hashedPassword);

// Generate a random token
const token = randomBytes(32);
const tokenHex = Buffer.from(token).toString('hex');

// AES-GCM encryption
const key = await generateKey('AES-GCM', 256);
const encrypted = await encrypt(JSON.stringify(sensitiveData), key);

// Later: decrypt
const decrypted = await decrypt(encrypted, key);
const data = JSON.parse(decrypted);`,
    },
  },
  {
    name: 'storage',
    fullName: '@stardust/storage',
    description:
      'File storage abstraction supporting local filesystem, AWS S3, Google Cloud Storage, and Cloudflare R2. Provides a unified API for uploads, downloads, signed URLs, and metadata.',
    layer: 'infrastructure',
    version: '0.1.0',
    installCommand: 'pnpm add @stardust/storage',
    repoPath: 'packages/storage',
    tags: ['storage', 's3', 'gcs', 'files', 'uploads', 'cdn'],
    apiSummary: [
      {
        kind: 'function',
        name: 'createStorage',
        signature: 'function createStorage(config: StorageConfig): Storage',
        description: 'Creates a storage adapter for the configured backend.',
      },
      {
        kind: 'class',
        name: 'Storage',
        signature: 'class Storage',
        description: 'Unified storage interface with upload, download, delete, and list methods.',
      },
      {
        kind: 'function',
        name: 'signedUrl',
        signature: 'function signedUrl(storage: Storage, key: string, ttl: number): Promise<string>',
        description: 'Generates a time-limited signed URL for direct access.',
      },
    ],
    quickExample: {
      title: 'File upload to S3',
      description: 'Upload files and generate signed URLs.',
      language: 'typescript',
      code: `import { createStorage, signedUrl } from '@stardust/storage';

const storage = createStorage({
  backend: 's3',
  bucket: process.env.S3_BUCKET!,
  region: 'us-east-1',
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
});

// Upload a file
await storage.upload({
  key: \`avatars/\${userId}.jpg\`,
  body: fileBuffer,
  contentType: 'image/jpeg',
  metadata: { uploadedBy: userId },
});

// Generate a signed URL (expires in 1 hour)
const url = await signedUrl(storage, \`avatars/\${userId}.jpg\`, 3600);

// List files with prefix
const files = await storage.list({ prefix: 'avatars/', limit: 100 });`,
    },
  },
  {
    name: 'mail',
    fullName: '@stardust/mail',
    description:
      'Email sending with template support, multiple provider backends (SMTP, SendGrid, Resend, SES), and delivery tracking. Includes React email template rendering.',
    layer: 'application',
    version: '0.1.0',
    installCommand: 'pnpm add @stardust/mail',
    repoPath: 'packages/mail',
    tags: ['email', 'smtp', 'sendgrid', 'resend', 'templates', 'transactional'],
    apiSummary: [
      {
        kind: 'function',
        name: 'createMailer',
        signature: 'function createMailer(config: MailerConfig): Mailer',
        description: 'Creates a mailer with the configured provider.',
      },
      {
        kind: 'class',
        name: 'Mailer',
        signature: 'class Mailer',
        description: 'Email sender with send, sendTemplate, and batch methods.',
      },
      {
        kind: 'function',
        name: 'renderTemplate',
        signature: 'function renderTemplate(template: ReactElement): Promise<{ html: string; text: string }>',
        description: 'Renders a React email component to HTML and plain text.',
      },
    ],
    quickExample: {
      title: 'Sending transactional email',
      description: 'Send templated emails with React email components.',
      language: 'typescript',
      code: `import { createMailer } from '@stardust/mail';

const mailer = createMailer({
  provider: 'resend',
  apiKey: process.env.RESEND_API_KEY!,
  from: 'Stardust <noreply@example.com>',
});

// Send a simple email
await mailer.send({
  to: 'alice@example.com',
  subject: 'Welcome to Stardust!',
  html: '<h1>Welcome</h1><p>Thanks for signing up.</p>',
});

// Send with template
await mailer.sendTemplate({
  to: user.email,
  template: 'welcome',
  data: { name: user.name, verifyUrl: generateVerifyUrl(user) },
});

// Batch sending
await mailer.batch([
  { to: 'a@example.com', subject: 'Hello', html: '<p>Hi A</p>' },
  { to: 'b@example.com', subject: 'Hello', html: '<p>Hi B</p>' },
]);`,
    },
  },
  {
    name: 'realtime',
    fullName: '@stardust/realtime',
    description:
      'Real-time communication via WebSockets and Server-Sent Events. Supports rooms, presence tracking, typed message channels, and horizontal scaling via Redis pub/sub.',
    layer: 'application',
    version: '0.1.0',
    installCommand: 'pnpm add @stardust/realtime',
    repoPath: 'packages/realtime',
    tags: ['websocket', 'sse', 'realtime', 'presence', 'channels', 'rooms'],
    apiSummary: [
      {
        kind: 'function',
        name: 'createRealtimeServer',
        signature: 'function createRealtimeServer(options: RealtimeOptions): RealtimeServer',
        description: 'Creates a WebSocket/SSE server with room and presence support.',
      },
      {
        kind: 'class',
        name: 'RealtimeServer',
        signature: 'class RealtimeServer',
        description: 'Real-time server with broadcast, rooms, and presence tracking.',
      },
      {
        kind: 'class',
        name: 'Channel<T>',
        signature: 'class Channel<T>',
        description: 'Typed message channel for scoped pub/sub.',
      },
    ],
    quickExample: {
      title: 'Real-time chat rooms',
      description: 'Build real-time features with WebSocket rooms and presence.',
      language: 'typescript',
      code: `import { createRealtimeServer } from '@stardust/realtime';

const rt = createRealtimeServer({
  redis: process.env.REDIS_URL!, // for horizontal scaling
  auth: (token) => verifyJwt(token),
});

// Handle connections
rt.on('connect', async (socket) => {
  const user = socket.user; // typed from auth

  socket.on('join:room', async ({ roomId }) => {
    await socket.join(roomId);
    rt.to(roomId).emit('user:joined', { userId: user.id, name: user.name });
  });

  socket.on('message', async ({ roomId, text }) => {
    const msg = await saveMessage({ roomId, userId: user.id, text });
    rt.to(roomId).emit('message', msg);
  });

  socket.on('disconnect', () => {
    rt.broadcast('user:offline', { userId: user.id });
  });
});`,
    },
  },
  {
    name: 'ratelimit',
    fullName: '@stardust/ratelimit',
    description:
      'Rate limiting middleware with sliding window, token bucket, and fixed window algorithms. Redis-backed for distributed environments with per-user, per-IP, and per-route limits.',
    layer: 'infrastructure',
    version: '0.1.0',
    installCommand: 'pnpm add @stardust/ratelimit',
    repoPath: 'packages/ratelimit',
    tags: ['ratelimit', 'throttle', 'sliding-window', 'redis', 'middleware'],
    apiSummary: [
      {
        kind: 'function',
        name: 'createRateLimiter',
        signature: 'function createRateLimiter(options: RateLimiterOptions): RateLimiter',
        description: 'Creates a rate limiter with the specified algorithm and backend.',
      },
      {
        kind: 'function',
        name: 'rateLimit',
        signature: 'function rateLimit(limiter: RateLimiter): Middleware',
        description: 'HTTP middleware that enforces rate limits on incoming requests.',
      },
      {
        kind: 'function',
        name: 'check',
        signature: 'function check(limiter: RateLimiter, key: string): Promise<RateLimitResult>',
        description: 'Checks rate limit for a key without consuming a token.',
      },
    ],
    quickExample: {
      title: 'API rate limiting',
      description: 'Protect your API with configurable rate limits.',
      language: 'typescript',
      code: `import { createRateLimiter, rateLimit } from '@stardust/ratelimit';

const limiter = createRateLimiter({
  algorithm: 'sliding-window',
  redis: process.env.REDIS_URL!,
  windowMs: 60 * 1000, // 1 minute
  max: 100, // 100 requests per window
  keyGenerator: (req) => req.user?.id ?? req.ip,
});

// Apply to routes
app.use('/api/', rateLimit(limiter));

// Custom handling
app.post('/api/login', async (req, res) => {
  const loginLimiter = createRateLimiter({ max: 5, windowMs: 900000 });
  const result = await loginLimiter.consume(req.ip);

  if (!result.allowed) {
    return res.status(429).json({
      error: 'Too many login attempts',
      retryAfter: result.retryAfter,
    });
  }

  // ... handle login
});`,
    },
  },
  {
    name: 'ai',
    fullName: '@stardust/ai',
    description:
      'AI and LLM integration utilities. Provides typed wrappers for OpenAI, Anthropic, and other providers with streaming support, tool calling, embeddings, and semantic search.',
    layer: 'application',
    version: '0.1.0',
    installCommand: 'pnpm add @stardust/ai',
    repoPath: 'packages/ai',
    tags: ['ai', 'llm', 'openai', 'anthropic', 'embeddings', 'streaming'],
    apiSummary: [
      {
        kind: 'function',
        name: 'createAIClient',
        signature: 'function createAIClient(options: AIClientOptions): AIClient',
        description: 'Creates a typed AI client for a specific provider.',
      },
      {
        kind: 'function',
        name: 'streamChat',
        signature: 'function streamChat(client: AIClient, messages: Message[]): AsyncIterable<string>',
        description: 'Streams a chat completion response token by token.',
      },
      {
        kind: 'function',
        name: 'embed',
        signature: 'function embed(client: AIClient, texts: string[]): Promise<number[][]>',
        description: 'Generates vector embeddings for semantic search.',
      },
      {
        kind: 'function',
        name: 'defineTool',
        signature: 'function defineTool<T>(name: string, schema: ZodSchema<T>, fn: (args: T) => unknown): Tool',
        description: 'Defines a typed tool for LLM function calling.',
      },
    ],
    quickExample: {
      title: 'Streaming AI chat with tools',
      description: 'Stream AI responses and use function calling.',
      language: 'typescript',
      code: `import { createAIClient, streamChat, defineTool } from '@stardust/ai';
import { z } from 'zod';

const client = createAIClient({
  provider: 'anthropic',
  apiKey: process.env.ANTHROPIC_API_KEY!,
  model: 'claude-3-5-sonnet-20241022',
});

const searchTool = defineTool(
  'search_docs',
  z.object({ query: z.string(), limit: z.number().default(5) }),
  async ({ query, limit }) => {
    return await vectorSearch(query, limit);
  }
);

// Stream response
for await (const chunk of streamChat(client, messages, { tools: [searchTool] })) {
  process.stdout.write(chunk);
}`,
    },
  },
  {
    name: 'graphql',
    fullName: '@stardust/graphql',
    description:
      'GraphQL server and client utilities. Schema-first with code generation, DataLoader for batching, subscriptions, and automatic persisted queries.',
    layer: 'application',
    version: '0.1.0',
    installCommand: 'pnpm add @stardust/graphql',
    repoPath: 'packages/graphql',
    tags: ['graphql', 'schema', 'resolvers', 'subscriptions', 'dataloader'],
    apiSummary: [
      {
        kind: 'function',
        name: 'createGraphQLServer',
        signature: 'function createGraphQLServer(options: GraphQLServerOptions): GraphQLServer',
        description: 'Creates a GraphQL server with schema, resolvers, and plugins.',
      },
      {
        kind: 'function',
        name: 'createLoader',
        signature: 'function createLoader<K, V>(batchFn: (keys: K[]) => Promise<V[]>): DataLoader<K, V>',
        description: 'Creates a DataLoader for N+1 query prevention.',
      },
      {
        kind: 'function',
        name: 'defineResolver',
        signature: 'function defineResolver<T>(config: ResolverConfig<T>): Resolver<T>',
        description: 'Defines a typed resolver with middleware and auth guards.',
      },
    ],
    quickExample: {
      title: 'GraphQL server with DataLoader',
      description: 'Build efficient GraphQL APIs with batching.',
      language: 'typescript',
      code: `import { createGraphQLServer, createLoader, defineResolver } from '@stardust/graphql';

const userLoader = createLoader<string, User>(async (ids) => {
  return db.users.findMany({ id: { in: ids } });
});

const resolvers = {
  Query: {
    user: defineResolver({
      auth: 'authenticated',
      resolve: async (_, { id }) => userLoader.load(id),
    }),
  },
  Post: {
    author: defineResolver({
      resolve: (post) => userLoader.load(post.authorId),
    }),
  },
};

const server = createGraphQLServer({
  typeDefs,
  resolvers,
  plugins: [apolloStudio(), rateLimit({ max: 100 })],
  context: ({ req }) => ({ user: req.user, loaders: { user: userLoader } }),
});`,
    },
  },
  {
    name: 'testing',
    fullName: '@stardust/testing',
    description:
      'Testing utilities and helpers for unit, integration, and end-to-end tests. Includes factories, fixtures, mock builders, database seeding, and HTTP test clients.',
    layer: 'developer',
    version: '0.1.0',
    installCommand: 'pnpm add -D @stardust/testing',
    repoPath: 'packages/testing',
    tags: ['testing', 'mocks', 'factories', 'fixtures', 'vitest', 'e2e'],
    apiSummary: [
      {
        kind: 'function',
        name: 'createFactory',
        signature: 'function createFactory<T>(defaults: Partial<T> | (() => Partial<T>)): Factory<T>',
        description: 'Creates a test data factory with overridable defaults.',
      },
      {
        kind: 'function',
        name: 'mockService',
        signature: 'function mockService<T>(service: new (...args: unknown[]) => T): MockService<T>',
        description: 'Creates a type-safe mock of a service class.',
      },
      {
        kind: 'function',
        name: 'createTestClient',
        signature: 'function createTestClient(app: App): TestClient',
        description: 'Creates an HTTP test client for integration tests.',
      },
      {
        kind: 'function',
        name: 'seed',
        signature: 'function seed(db: Database, data: SeedData): Promise<void>',
        description: 'Seeds a test database with fixture data.',
      },
    ],
    quickExample: {
      title: 'Test factories and mocks',
      description: 'Write clean tests with factories and typed mocks.',
      language: 'typescript',
      code: `import { createFactory, mockService, createTestClient } from '@stardust/testing';
import { describe, it, expect, beforeEach } from 'vitest';

const userFactory = createFactory<User>(() => ({
  id: randomUuid(),
  email: \`user-\${Date.now()}@example.com\`,
  name: 'Test User',
  createdAt: new Date(),
}));

const mockMailer = mockService(Mailer);

describe('UserService', () => {
  let service: UserService;

  beforeEach(() => {
    service = new UserService(mockMailer);
  });

  it('sends welcome email on signup', async () => {
    const user = userFactory.build({ email: 'alice@example.com' });
    await service.signup(user);

    expect(mockMailer.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'alice@example.com', template: 'welcome' })
    );
  });
});`,
    },
  },
  {
    name: 'cli',
    fullName: '@stardust/cli',
    description:
      'CLI framework for building command-line tools. Provides argument parsing, interactive prompts, progress indicators, table formatting, and plugin architecture.',
    layer: 'developer',
    version: '0.1.0',
    installCommand: 'pnpm add @stardust/cli',
    repoPath: 'packages/cli',
    tags: ['cli', 'terminal', 'prompts', 'commands', 'plugins', 'oclif'],
    apiSummary: [
      {
        kind: 'function',
        name: 'createCLI',
        signature: 'function createCLI(config: CLIConfig): CLI',
        description: 'Creates a CLI application with commands, flags, and help generation.',
      },
      {
        kind: 'function',
        name: 'defineCommand',
        signature: 'function defineCommand(config: CommandConfig): Command',
        description: 'Defines a CLI command with flags, args, and a run handler.',
      },
      {
        kind: 'function',
        name: 'prompt',
        signature: 'function prompt(questions: Question[]): Promise<Answers>',
        description: 'Displays interactive prompts for user input.',
      },
      {
        kind: 'function',
        name: 'spinner',
        signature: 'function spinner(text: string): Spinner',
        description: 'Creates a terminal spinner for indicating progress.',
      },
    ],
    quickExample: {
      title: 'Building a CLI tool',
      description: 'Create interactive CLI tools with typed commands.',
      language: 'typescript',
      code: `import { createCLI, defineCommand, prompt, spinner } from '@stardust/cli';

const deploy = defineCommand({
  name: 'deploy',
  description: 'Deploy your application',
  flags: {
    env: { type: 'string', default: 'production', description: 'Target environment' },
    dryRun: { type: 'boolean', default: false, description: 'Preview without deploying' },
  },
  run: async ({ flags }) => {
    const { confirm } = await prompt([
      { type: 'confirm', name: 'confirm', message: \`Deploy to \${flags.env}?\` },
    ]);

    if (!confirm) return;

    const spin = spinner('Building application...');
    spin.start();
    await build();
    spin.succeed('Build complete');

    if (!flags.dryRun) {
      spin.start('Deploying...');
      await deploy(flags.env);
      spin.succeed('Deployed successfully!');
    }
  },
});

const cli = createCLI({ name: 'myapp', version: '1.0.0', commands: [deploy] });
cli.run(process.argv.slice(2));`,
    },
  },
];

export const packagesByName = Object.fromEntries(packages.map((p) => [p.name, p]));

export const packagesByLayer = packages.reduce<Record<string, PackageDoc[]>>(
  (acc, pkg) => {
    if (!acc[pkg.layer]) acc[pkg.layer] = [];
    acc[pkg.layer]!.push(pkg);
    return acc;
  },
  {}
);

export const layerLabels: Record<string, string> = {
  core: 'Core',
  infrastructure: 'Infrastructure',
  application: 'Application',
  developer: 'Developer Tools',
};

export const layerColors: Record<string, string> = {
  core: '#6366f1',
  infrastructure: '#0ea5e9',
  application: '#10b981',
  developer: '#f59e0b',
};
