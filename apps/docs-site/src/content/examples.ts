// Real-world code examples using Stardust packages

import type { ExampleDoc } from '../types';

export const examples: ExampleDoc[] = [
  {
    id: 'full-stack-api',
    title: 'Full-Stack REST API',
    description:
      'Build a production-ready REST API with authentication, rate limiting, database access, caching, structured logging, and metrics.',
    packages: ['core', 'http', 'auth', 'db', 'cache', 'ratelimit', 'logging', 'metrics'],
    difficulty: 'advanced',
    language: 'typescript',
    code: `import { createRouter, route } from '@stardust/router';
import { AuthMiddleware } from '@stardust/auth';
import { createDatabase, Repository, transaction } from '@stardust/db';
import { createCache, cached } from '@stardust/cache';
import { createRateLimiter, rateLimit } from '@stardust/ratelimit';
import { createLogger, withContext } from '@stardust/logging';
import { createMetrics, counter, histogram } from '@stardust/metrics';
import { ok, err } from '@stardust/core';
import { z } from 'zod';

// Initialize infrastructure
const db = createDatabase({ driver: 'postgresql', url: process.env.DATABASE_URL! });
const cache = createCache({ backend: 'redis', url: process.env.REDIS_URL! });
const logger = createLogger({ level: 'info', format: 'json' });
const auth = new AuthMiddleware({ secret: process.env.JWT_SECRET! });
const limiter = createRateLimiter({
  algorithm: 'sliding-window',
  redis: process.env.REDIS_URL!,
  windowMs: 60_000,
  max: 100,
  keyGenerator: (req) => req.user?.id ?? req.ip,
});

// Metrics
const requestCounter = counter('api_requests_total', 'Total API requests', ['method', 'route', 'status']);
const requestDuration = histogram('api_request_duration_seconds', 'Request duration', [0.01, 0.05, 0.1, 0.5, 1]);

// Repository
interface Post { id: string; title: string; content: string; authorId: string; publishedAt: Date | null; }
const posts = new Repository<Post>(db, 'posts');

// Router
const router = createRouter({ prefix: '/api/v1' });

const listPosts = route({
  method: 'GET',
  path: '/posts',
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    published: z.coerce.boolean().optional(),
  }),
  response: z.object({
    posts: z.array(z.object({ id: z.string(), title: z.string(), publishedAt: z.date().nullable() })),
    total: z.number(),
    page: z.number(),
  }),
  handler: async ({ query, req }) => {
    const log = withContext(logger, { requestId: req.headers['x-request-id'], route: 'GET /posts' });
    const start = Date.now();

    try {
      const cacheKey = \`posts:list:\${JSON.stringify(query)}\`;
      const result = await cached(cacheKey, async () => {
        const [postList, total] = await Promise.all([
          posts.find(
            query.published !== undefined ? { publishedAt: query.published ? { not: null } : null } : {},
            { limit: query.limit, offset: (query.page - 1) * query.limit, orderBy: { publishedAt: 'desc' } }
          ),
          posts.count(query.published !== undefined ? { publishedAt: query.published ? { not: null } : null } : {}),
        ]);
        return { posts: postList, total, page: query.page };
      }, 60);

      requestCounter.inc({ method: 'GET', route: '/posts', status: 200 });
      log.info('Listed posts', { count: result.posts.length });
      return result;
    } finally {
      requestDuration.observe((Date.now() - start) / 1000, { method: 'GET' });
    }
  },
});

const createPost = route({
  method: 'POST',
  path: '/posts',
  body: z.object({
    title: z.string().min(1).max(200),
    content: z.string().min(1),
    publish: z.boolean().default(false),
  }),
  response: z.object({ id: z.string(), title: z.string() }),
  handler: async ({ body, req }) => {
    const log = withContext(logger, { userId: req.user.id, route: 'POST /posts' });

    const post = await transaction(db, async (trx) => {
      const newPost = await posts.create({
        title: body.title,
        content: body.content,
        authorId: req.user.id,
        publishedAt: body.publish ? new Date() : null,
      }, trx);

      await cache.invalidatePattern('posts:list:*');
      log.info('Post created', { postId: newPost.id });
      return newPost;
    });

    return { id: post.id, title: post.title };
  },
});

router.register(listPosts, createPost);
router.use(auth.required(), rateLimit(limiter));`,
  },
  {
    id: 'event-driven-notifications',
    title: 'Event-Driven Notification System',
    description:
      'Build a notification system where user actions emit events, background workers process them, and emails/push notifications are sent asynchronously.',
    packages: ['events', 'queue', 'mail', 'logging', 'db'],
    difficulty: 'intermediate',
    language: 'typescript',
    code: `import { createEventBus, defineEvent } from '@stardust/events';
import { createQueue, createWorker } from '@stardust/queue';
import { createMailer } from '@stardust/mail';
import { createLogger, withContext } from '@stardust/logging';
import { createDatabase, Repository } from '@stardust/db';
import { z } from 'zod';

const logger = createLogger({ level: 'info', format: 'json' });
const db = createDatabase({ driver: 'postgresql', url: process.env.DATABASE_URL! });
const mailer = createMailer({ provider: 'resend', apiKey: process.env.RESEND_API_KEY!, from: 'app@example.com' });

// Define typed events
const UserSignedUp = defineEvent('user.signed_up', z.object({
  userId: z.string(),
  email: z.string().email(),
  name: z.string(),
  plan: z.enum(['free', 'pro', 'enterprise']),
}));

const OrderCompleted = defineEvent('order.completed', z.object({
  orderId: z.string(),
  userId: z.string(),
  total: z.number(),
  items: z.array(z.object({ name: z.string(), qty: z.number(), price: z.number() })),
}));

const PasswordResetRequested = defineEvent('auth.password_reset_requested', z.object({
  userId: z.string(),
  email: z.string().email(),
  resetToken: z.string(),
  expiresAt: z.date(),
}));

// Job queue for email delivery (decoupled from event handlers)
interface EmailJob {
  type: 'welcome' | 'order_receipt' | 'password_reset';
  to: string;
  data: Record<string, unknown>;
}

const emailQueue = createQueue<EmailJob>('notifications:email', {
  redis: process.env.REDIS_URL!,
  defaultJobOptions: { attempts: 3, backoff: { type: 'exponential', delay: 2000 } },
});

// Event handlers: translate events into jobs
const bus = createEventBus({ redis: process.env.REDIS_URL! });

bus.on(UserSignedUp, async (event) => {
  const log = withContext(logger, { userId: event.userId, event: 'user.signed_up' });
  log.info('User signed up, queuing welcome email');

  await emailQueue.add({
    type: 'welcome',
    to: event.email,
    data: { name: event.name, plan: event.plan },
  });

  // Also track in analytics
  await bus.emit(defineEvent('analytics.track', z.object({ event: z.string(), userId: z.string(), props: z.record(z.unknown()) })), {
    event: 'user_signup',
    userId: event.userId,
    props: { plan: event.plan },
  });
});

bus.on(OrderCompleted, async (event) => {
  const log = withContext(logger, { orderId: event.orderId, userId: event.userId });
  log.info('Order completed, queuing receipt email');

  await emailQueue.add({
    type: 'order_receipt',
    to: event.userId, // will be resolved to email in worker
    data: { orderId: event.orderId, total: event.total, items: event.items },
  });
});

bus.on(PasswordResetRequested, async (event) => {
  await emailQueue.add({
    type: 'password_reset',
    to: event.email,
    data: { resetToken: event.resetToken, expiresAt: event.expiresAt },
  }, { priority: 10 }); // High priority
});

// Email worker
const emailWorker = createWorker(emailQueue, async (job) => {
  const log = withContext(logger, { jobId: job.id, type: job.data.type });

  switch (job.data.type) {
    case 'welcome':
      await mailer.sendTemplate({ to: job.data.to, template: 'welcome', data: job.data.data });
      break;
    case 'order_receipt':
      await mailer.sendTemplate({ to: job.data.to, template: 'order_receipt', data: job.data.data });
      break;
    case 'password_reset':
      await mailer.sendTemplate({ to: job.data.to, template: 'password_reset', data: job.data.data });
      break;
  }

  log.info('Email sent successfully');
});

emailWorker.on('failed', (job, error) => {
  logger.error('Email job failed', { jobId: job?.id, error: error.message });
});`,
  },
  {
    id: 'realtime-dashboard',
    title: 'Real-Time Analytics Dashboard',
    description:
      'Build a live dashboard that streams metrics updates to connected clients using WebSockets, with Redis pub/sub for horizontal scaling.',
    packages: ['realtime', 'metrics', 'cache', 'auth'],
    difficulty: 'intermediate',
    language: 'typescript',
    code: `import { createRealtimeServer } from '@stardust/realtime';
import { createMetrics, gauge, counter } from '@stardust/metrics';
import { createCache } from '@stardust/cache';
import { createJwt, verifyJwt } from '@stardust/auth';

const cache = createCache({ backend: 'redis', url: process.env.REDIS_URL! });

// Business metrics
const activeUsers = gauge('dashboard_active_users', 'Currently active users');
const pageViews = counter('dashboard_page_views_total', 'Page views', ['page']);
const conversionRate = gauge('dashboard_conversion_rate', 'Current conversion rate');
const revenue = gauge('dashboard_revenue_today', 'Revenue today in cents');

// Real-time server
const rt = createRealtimeServer({
  redis: process.env.REDIS_URL!,
  auth: async (token) => {
    const result = verifyJwt<{ sub: string; roles: string[] }>(token, process.env.JWT_SECRET!);
    if (!result.ok) throw new Error('Invalid token');
    return { id: result.value.sub, roles: result.value.roles };
  },
});

// Dashboard channel: only for users with 'analytics:read' permission
rt.namespace('/dashboard', {
  auth: (socket) => socket.user.roles.includes('analytics:read'),

  async onConnect(socket) {
    console.log(\`Dashboard client connected: \${socket.user.id}\`);

    // Send current snapshot immediately on connect
    const snapshot = await cache.get<DashboardSnapshot>('dashboard:snapshot');
    if (snapshot) {
      socket.emit('snapshot', snapshot);
    }

    // Subscribe to live updates
    socket.join('dashboard:live');
  },

  async onDisconnect(socket) {
    console.log(\`Dashboard client disconnected: \${socket.user.id}\`);
  },
});

// Metrics aggregation job (runs every 5 seconds)
async function collectAndBroadcast() {
  const snapshot: DashboardSnapshot = {
    timestamp: new Date().toISOString(),
    activeUsers: await getActiveUserCount(),
    pageViewsLastHour: await getPageViewsLastHour(),
    conversionRate: await getConversionRate(),
    revenueToday: await getRevenueToday(),
    topPages: await getTopPages(5),
    recentEvents: await getRecentEvents(10),
  };

  // Update gauges
  activeUsers.set(snapshot.activeUsers);
  conversionRate.set(snapshot.conversionRate);
  revenue.set(snapshot.revenueToday);

  // Cache snapshot for new connections
  await cache.set('dashboard:snapshot', snapshot, 30);

  // Broadcast to all connected dashboard clients
  rt.to('dashboard:live').emit('update', snapshot);
}

setInterval(collectAndBroadcast, 5000);
collectAndBroadcast(); // Initial collection

interface DashboardSnapshot {
  timestamp: string;
  activeUsers: number;
  pageViewsLastHour: number;
  conversionRate: number;
  revenueToday: number;
  topPages: Array<{ path: string; views: number }>;
  recentEvents: Array<{ type: string; userId: string; timestamp: string }>;
}`,
  },
  {
    id: 'ai-search',
    title: 'AI-Powered Semantic Search',
    description:
      'Implement semantic search over documents using embeddings, vector similarity, and streaming AI-generated summaries.',
    packages: ['ai', 'db', 'cache', 'http', 'validation'],
    difficulty: 'advanced',
    language: 'typescript',
    code: `import { createAIClient, embed, streamChat, defineTool } from '@stardust/ai';
import { createDatabase, Repository } from '@stardust/db';
import { createCache, cached } from '@stardust/cache';
import { validate, schemas } from '@stardust/validation';
import { z } from 'zod';

const ai = createAIClient({ provider: 'openai', apiKey: process.env.OPENAI_API_KEY!, model: 'gpt-4o' });
const db = createDatabase({ driver: 'postgresql', url: process.env.DATABASE_URL! });
const cache = createCache({ backend: 'redis', url: process.env.REDIS_URL! });

interface Document {
  id: string;
  title: string;
  content: string;
  embedding: number[];
  metadata: Record<string, unknown>;
}

const docs = new Repository<Document>(db, 'documents');

// Index a document with embeddings
async function indexDocument(title: string, content: string, metadata = {}) {
  const [embedding] = await embed(ai, [content]);

  return docs.upsert({
    title,
    content,
    embedding,
    metadata,
  }, { conflictKey: 'title' });
}

// Semantic search using vector similarity (pgvector)
async function semanticSearch(query: string, limit = 10): Promise<Document[]> {
  const cacheKey = \`search:\${Buffer.from(query).toString('base64')}\`;

  return cached(cacheKey, async () => {
    const [queryEmbedding] = await embed(ai, [query]);

    // Raw SQL for vector similarity (cosine distance)
    return db.raw<Document[]>(\`
      SELECT id, title, content, metadata,
             1 - (embedding <=> $1::vector) AS similarity
      FROM documents
      ORDER BY embedding <=> $1::vector
      LIMIT $2
    \`, [JSON.stringify(queryEmbedding), limit]);
  }, 300); // Cache for 5 minutes
}

// AI search tool for function calling
const searchDocsTool = defineTool(
  'search_documents',
  z.object({ query: z.string(), limit: z.number().int().min(1).max(20).default(5) }),
  async ({ query, limit }) => {
    const results = await semanticSearch(query, limit);
    return results.map(d => ({ id: d.id, title: d.title, excerpt: d.content.slice(0, 200) }));
  }
);

// Streaming search with AI summary
async function* streamSearchResults(userQuery: string) {
  // First, yield semantic results
  const results = await semanticSearch(userQuery, 5);
  yield { type: 'results' as const, data: results };

  // Then stream an AI-generated summary
  const context = results.map(r => \`Title: \${r.title}\\nContent: \${r.content.slice(0, 500)}\`).join('\\n\\n---\\n\\n');

  const messages = [
    {
      role: 'system' as const,
      content: 'You are a helpful assistant. Answer the user\\'s question based on the provided documents. Be concise and cite sources by title.',
    },
    {
      role: 'user' as const,
      content: \`Question: \${userQuery}\\n\\nDocuments:\\n\${context}\`,
    },
  ];

  for await (const chunk of streamChat(ai, messages, { tools: [searchDocsTool] })) {
    yield { type: 'summary_chunk' as const, data: chunk };
  }
}

// HTTP endpoint
app.get('/api/search', async (req, res) => {
  const queryResult = validate(z.object({ q: z.string().min(1) }), req.query);
  if (!queryResult.ok) return res.status(400).json({ error: 'Query required' });

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');

  for await (const event of streamSearchResults(queryResult.value.q)) {
    res.write(\`data: \${JSON.stringify(event)}\\n\\n\`);
  }

  res.end();
});`,
  },
  {
    id: 'auth-system',
    title: 'Complete Authentication System',
    description:
      'Full auth system with JWT, refresh tokens, OAuth2 (Google/GitHub), MFA, and session management.',
    packages: ['auth', 'crypto', 'db', 'cache', 'mail', 'validation'],
    difficulty: 'advanced',
    language: 'typescript',
    code: `import { createJwt, verifyJwt, OAuthProvider } from '@stardust/auth';
import { bcrypt, randomBytes, hash } from '@stardust/crypto';
import { createDatabase, Repository, transaction } from '@stardust/db';
import { createCache } from '@stardust/cache';
import { createMailer } from '@stardust/mail';
import { validate } from '@stardust/validation';
import { ok, err, StardustError } from '@stardust/core';
import { z } from 'zod';

const db = createDatabase({ driver: 'postgresql', url: process.env.DATABASE_URL! });
const cache = createCache({ backend: 'redis', url: process.env.REDIS_URL! });
const mailer = createMailer({ provider: 'resend', apiKey: process.env.RESEND_API_KEY!, from: 'auth@example.com' });

interface User { id: string; email: string; passwordHash: string | null; mfaSecret: string | null; }
interface RefreshToken { id: string; userId: string; tokenHash: string; expiresAt: Date; }

const users = new Repository<User>(db, 'users');
const refreshTokens = new Repository<RefreshToken>(db, 'refresh_tokens');

// Token generation
function generateTokenPair(userId: string) {
  const accessToken = createJwt({ sub: userId }, { secret: process.env.JWT_SECRET!, expiresIn: '15m' });
  const refreshToken = Buffer.from(randomBytes(32)).toString('hex');
  return { accessToken, refreshToken };
}

// Signup
async function signup(email: string, password: string) {
  const existing = await users.findOne({ email });
  if (existing) return err(new StardustError('EMAIL_TAKEN', 'Email already registered'));

  const passwordHash = await bcrypt.hash(password);
  const verifyToken = Buffer.from(randomBytes(32)).toString('hex');

  const user = await transaction(db, async (trx) => {
    const newUser = await users.create({ email, passwordHash }, trx);
    await cache.set(\`verify:\${verifyToken}\`, newUser.id, 86400);
    return newUser;
  });

  await mailer.sendTemplate({
    to: email,
    template: 'verify_email',
    data: { verifyUrl: \`https://app.example.com/verify?token=\${verifyToken}\` },
  });

  return ok(user);
}

// Login with MFA support
async function login(email: string, password: string, mfaCode?: string) {
  const user = await users.findOne({ email });
  if (!user?.passwordHash) return err(new StardustError('INVALID_CREDENTIALS', 'Invalid email or password'));

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) return err(new StardustError('INVALID_CREDENTIALS', 'Invalid email or password'));

  // Check MFA if enabled
  if (user.mfaSecret) {
    if (!mfaCode) return err(new StardustError('MFA_REQUIRED', 'MFA code required'));
    const mfaValid = await verifyTOTP(user.mfaSecret, mfaCode);
    if (!mfaValid) return err(new StardustError('INVALID_MFA', 'Invalid MFA code'));
  }

  const { accessToken, refreshToken } = generateTokenPair(user.id);

  await refreshTokens.create({
    userId: user.id,
    tokenHash: await hash(refreshToken),
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
  });

  return ok({ accessToken, refreshToken, user: { id: user.id, email: user.email } });
}

// Refresh access token
async function refreshAccessToken(token: string) {
  const tokenHash = await hash(token);
  const record = await refreshTokens.findOne({ tokenHash });

  if (!record || record.expiresAt < new Date()) {
    return err(new StardustError('INVALID_TOKEN', 'Refresh token is invalid or expired'));
  }

  const { accessToken, refreshToken: newRefreshToken } = generateTokenPair(record.userId);

  await transaction(db, async (trx) => {
    await refreshTokens.delete({ id: record.id }, trx); // Rotate token
    await refreshTokens.create({
      userId: record.userId,
      tokenHash: await hash(newRefreshToken),
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    }, trx);
  });

  return ok({ accessToken, refreshToken: newRefreshToken });
}

// OAuth2 with Google
const googleOAuth = new OAuthProvider('google', {
  clientId: process.env.GOOGLE_CLIENT_ID!,
  clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
  redirectUri: 'https://app.example.com/auth/google/callback',
  scopes: ['openid', 'email', 'profile'],
});

async function handleGoogleCallback(code: string) {
  const profile = await googleOAuth.exchange(code);

  let user = await users.findOne({ email: profile.email });
  if (!user) {
    user = await users.create({ email: profile.email, passwordHash: null });
  }

  const { accessToken, refreshToken } = generateTokenPair(user.id);
  return ok({ accessToken, refreshToken });
}`,
  },
  {
    id: 'cli-tool',
    title: 'Database Migration CLI',
    description:
      'Build a CLI tool for managing database migrations with interactive prompts, colored output, and progress tracking.',
    packages: ['cli', 'db', 'logging', 'validation'],
    difficulty: 'intermediate',
    language: 'typescript',
    code: `import { createCLI, defineCommand, prompt, spinner, table } from '@stardust/cli';
import { createDatabase, migrate } from '@stardust/db';
import { createLogger } from '@stardust/logging';
import { validate } from '@stardust/validation';
import { z } from 'zod';
import * as path from 'path';

const logger = createLogger({ level: 'info', format: 'pretty' });

function getDb() {
  return createDatabase({ driver: 'postgresql', url: process.env.DATABASE_URL! });
}

// List migrations command
const listCommand = defineCommand({
  name: 'list',
  description: 'List all migrations and their status',
  flags: {
    pending: { type: 'boolean', default: false, description: 'Show only pending migrations' },
  },
  run: async ({ flags }) => {
    const db = getDb();
    const spin = spinner('Loading migrations...');
    spin.start();

    try {
      const allMigrations = await db.getMigrations();
      spin.stop();

      const filtered = flags.pending ? allMigrations.filter(m => m.status === 'pending') : allMigrations;

      table(filtered, [
        { header: 'Name', key: 'name' },
        { header: 'Status', key: 'status', color: (v) => v === 'applied' ? 'green' : 'yellow' },
        { header: 'Applied At', key: 'appliedAt', format: (v) => v ? new Date(v).toLocaleString() : '-' },
      ]);

      console.log(\`\\n\${filtered.length} migration(s) shown.\`);
    } catch (error) {
      spin.fail('Failed to load migrations');
      logger.error('Migration list failed', { error });
      process.exit(1);
    }
  },
});

// Run migrations command
const upCommand = defineCommand({
  name: 'up',
  description: 'Run pending migrations',
  flags: {
    steps: { type: 'number', description: 'Number of migrations to run (default: all pending)' },
    dryRun: { type: 'boolean', default: false, description: 'Show what would run without executing' },
    yes: { type: 'boolean', default: false, description: 'Skip confirmation prompt' },
  },
  run: async ({ flags }) => {
    const db = getDb();
    const pending = await db.getPendingMigrations();

    if (pending.length === 0) {
      console.log('✓ No pending migrations.');
      return;
    }

    const toRun = flags.steps ? pending.slice(0, flags.steps) : pending;

    console.log(\`\\nPending migrations (\${toRun.length}):\`);
    toRun.forEach((m, i) => console.log(\`  \${i + 1}. \${m.name}\`));

    if (flags.dryRun) {
      console.log('\\nDry run - no changes made.');
      return;
    }

    if (!flags.yes) {
      const { confirm } = await prompt([{
        type: 'confirm',
        name: 'confirm',
        message: \`Run \${toRun.length} migration(s)?\`,
        default: true,
      }]);
      if (!confirm) { console.log('Aborted.'); return; }
    }

    const spin = spinner('Running migrations...');
    spin.start();

    try {
      for (const migration of toRun) {
        spin.text = \`Applying: \${migration.name}\`;
        await migrate(db, migration.path);
        logger.info('Migration applied', { name: migration.name });
      }
      spin.succeed(\`Applied \${toRun.length} migration(s) successfully.\`);
    } catch (error) {
      spin.fail(\`Migration failed: \${error instanceof Error ? error.message : String(error)}\`);
      process.exit(1);
    }
  },
});

// Rollback command
const downCommand = defineCommand({
  name: 'down',
  description: 'Roll back the last applied migration',
  flags: {
    steps: { type: 'number', default: 1, description: 'Number of migrations to roll back' },
    yes: { type: 'boolean', default: false, description: 'Skip confirmation prompt' },
  },
  run: async ({ flags }) => {
    const db = getDb();
    const applied = await db.getAppliedMigrations();
    const toRollback = applied.slice(-flags.steps);

    if (toRollback.length === 0) { console.log('Nothing to roll back.'); return; }

    console.log('\\nWill roll back:');
    toRollback.reverse().forEach((m) => console.log(\`  - \${m.name}\`));

    if (!flags.yes) {
      const { confirm } = await prompt([{
        type: 'confirm', name: 'confirm',
        message: \`Roll back \${toRollback.length} migration(s)? This cannot be undone.\`,
        default: false,
      }]);
      if (!confirm) { console.log('Aborted.'); return; }
    }

    const spin = spinner('Rolling back...');
    spin.start();
    for (const m of toRollback) {
      await db.rollback(m);
      spin.text = \`Rolled back: \${m.name}\`;
    }
    spin.succeed(\`Rolled back \${toRollback.length} migration(s).\`);
  },
});

const cli = createCLI({
  name: 'migrate',
  version: '1.0.0',
  description: 'Database migration CLI for Stardust apps',
  commands: [listCommand, upCommand, downCommand],
});

cli.run(process.argv.slice(2));`,
  },
];
