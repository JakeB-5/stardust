# Stardust ✦

> A Modern Full-Stack TypeScript Development Platform

Stardust is a comprehensive, batteries-included TypeScript monorepo that provides everything you need to build production-ready web applications. Instead of piecing together dozens of libraries, Stardust gives you a unified, type-safe, and cohesive developer experience where all packages share the same conventions, dependency injection container, and lifecycle management.

## Why Stardust?

The TypeScript ecosystem is rich but fragmented. Building a production app requires choosing and integrating:
- An HTTP framework (Express? Fastify? Hono?)
- A database toolkit (Prisma? Drizzle? TypeORM?)
- Auth (NextAuth? Passport? Custom?)
- Validation (Zod? Yup? Joi?)
- Caching, queuing, real-time, logging, metrics...

Each library has its own patterns, configuration style, and quirks. Stardust solves this by providing **one cohesive platform** where every piece is designed to work together.

## Packages

### Layer 0: Foundation
| Package | Description |
|---------|------------|
| [`@stardust/core`](./packages/core) | DI container, lifecycle management, configuration |
| [`@stardust/validation`](./packages/validation) | Schema validation and data transformation |
| [`@stardust/crypto`](./packages/crypto) | Cryptographic utilities (hashing, encryption, JWT) |
| [`@stardust/logging`](./packages/logging) | Structured logging with multiple transports |

### Layer 1: Infrastructure
| Package | Description |
|---------|------------|
| [`@stardust/http`](./packages/http) | HTTP server with middleware pipeline |
| [`@stardust/router`](./packages/router) | Type-safe routing with OpenAPI generation |
| [`@stardust/db`](./packages/db) | Query builder, migrations, connection pooling |
| [`@stardust/cache`](./packages/cache) | Multi-layer caching (memory, Redis, filesystem) |
| [`@stardust/queue`](./packages/queue) | Job queue with scheduling and retries |
| [`@stardust/events`](./packages/events) | Event bus with pub/sub and event sourcing |

### Layer 2: Features
| Package | Description |
|---------|------------|
| [`@stardust/auth`](./packages/auth) | JWT, OAuth2, sessions, RBAC |
| [`@stardust/realtime`](./packages/realtime) | WebSocket server with rooms and presence |
| [`@stardust/storage`](./packages/storage) | File storage (local, S3, GCS) |
| [`@stardust/mail`](./packages/mail) | Email with templates and providers |
| [`@stardust/graphql`](./packages/graphql) | Code-first GraphQL server |
| [`@stardust/ratelimit`](./packages/ratelimit) | Rate limiting middleware |
| [`@stardust/metrics`](./packages/metrics) | Application metrics and health checks |
| [`@stardust/ai`](./packages/ai) | AI provider abstraction (OpenAI, Anthropic) |

### Layer 3: Developer Tools
| Package | Description |
|---------|------------|
| [`@stardust/cli`](./packages/cli) | CLI framework for building command-line tools |
| [`@stardust/testing`](./packages/testing) | Test utilities, fixtures, and mocking |
| [`@stardust/ui`](./packages/ui) | React component library |

### Example Applications
| App | Description |
|-----|------------|
| [`api-starter`](./apps/api-starter) | REST API starter template |
| [`web-starter`](./apps/web-starter) | React web application template |
| [`admin-dashboard`](./apps/admin-dashboard) | Full admin dashboard |
| [`docs-site`](./apps/docs-site) | Documentation website |

## Quick Start

```bash
# Clone the repository
git clone https://github.com/sungwon/stardust.git
cd stardust

# Install dependencies
pnpm install

# Build all packages
pnpm build

# Run the example API
pnpm --filter api-starter dev

# Run tests
pnpm test
```

## Usage Example

```typescript
import { Container, LifecycleManager } from '@stardust/core';
import { HttpServer } from '@stardust/http';
import { Router } from '@stardust/router';
import { s } from '@stardust/validation';
import { Logger } from '@stardust/logging';
import { DatabaseClient } from '@stardust/db';
import { AuthService } from '@stardust/auth';

// Create DI container
const container = new Container();

// Register services
container.register('logger', () => new Logger({ level: 'info' }));
container.register('db', () => new DatabaseClient({ url: 'postgres://...' }));
container.register('auth', () => new AuthService({ secret: 'your-secret' }));

// Define validation schemas
const CreateUserSchema = s.object({
  name: s.string().min(2).max(100),
  email: s.string().email(),
  age: s.number().int().positive().optional(),
});

// Create router with type-safe routes
const router = new Router();

router.post('/users', {
  body: CreateUserSchema,
  handler: async (ctx) => {
    const user = ctx.body; // Fully typed!
    const db = container.resolve('db');
    const result = await db.insert('users', user);
    return ctx.json(result, 201);
  },
});

// Start server
const server = new HttpServer({ port: 3000 });
server.use(router.routes());

const lifecycle = new LifecycleManager();
lifecycle.register(server);
await lifecycle.start();
```

## Architecture

Stardust follows a layered architecture where each layer only depends on layers below it:

```
┌─────────────────────────────────────────────┐
│             Applications (Layer 4)           │
│   api-starter  web-starter  admin-dashboard  │
├─────────────────────────────────────────────┤
│           Developer Tools (Layer 3)          │
│         cli    testing    ui                 │
├─────────────────────────────────────────────┤
│              Features (Layer 2)              │
│  auth  realtime  storage  mail  graphql      │
│  ratelimit  metrics  ai                      │
├─────────────────────────────────────────────┤
│           Infrastructure (Layer 1)           │
│    http  router  db  cache  queue  events    │
├─────────────────────────────────────────────┤
│             Foundation (Layer 0)             │
│     core  validation  crypto  logging        │
└─────────────────────────────────────────────┘
```

### Key Design Principles

- **Dependency Injection**: All services use constructor injection via the core container
- **Provider Pattern**: Pluggable backends for database, cache, storage, mail
- **Middleware Pipeline**: Unified middleware architecture across HTTP, GraphQL, and WebSocket
- **Event-Driven**: Cross-package communication via the event bus
- **Schema-First**: All I/O boundaries validated via schemas
- **Zero Config Defaults**: Sensible defaults with full customization available

## Tech Stack

- **Runtime**: Node.js 20+ (Bun compatible)
- **Package Manager**: pnpm with workspaces
- **Build System**: Turborepo + tsup
- **Testing**: Vitest
- **Linting/Formatting**: Biome
- **Language**: TypeScript 5.7+ (strict mode)

## Development

```bash
# Install dependencies
pnpm install

# Build everything
pnpm build

# Run all tests
pnpm test

# Run tests for a specific package
pnpm --filter @stardust/core test

# Type check
pnpm typecheck

# Lint
pnpm lint

# Dev mode (watch)
pnpm dev
```

## Project Structure

```
stardust/
├── packages/           # Library packages (@stardust/*)
│   ├── core/          # DI, lifecycle, config
│   ├── validation/    # Schema validation
│   ├── crypto/        # Cryptographic utilities
│   ├── logging/       # Structured logging
│   ├── http/          # HTTP server
│   ├── router/        # Routing
│   ├── db/            # Database toolkit
│   ├── cache/         # Caching
│   ├── queue/         # Job queue
│   ├── events/        # Event bus
│   ├── auth/          # Authentication
│   ├── realtime/      # WebSocket
│   ├── storage/       # File storage
│   ├── mail/          # Email
│   ├── graphql/       # GraphQL
│   ├── ratelimit/     # Rate limiting
│   ├── metrics/       # Metrics
│   ├── ai/            # AI providers
│   ├── cli/           # CLI framework
│   ├── testing/       # Test utilities
│   └── ui/            # React components
├── apps/              # Example applications
│   ├── api-starter/   # REST API template
│   ├── web-starter/   # Web app template
│   ├── admin-dashboard/ # Admin panel
│   └── docs-site/     # Documentation
├── turbo.json         # Turborepo config
├── biome.json         # Biome config
└── tsconfig.base.json # Shared TypeScript config
```

## Contributing

Contributions are welcome! Please read our contributing guidelines before submitting PRs.

## License

MIT License - see [LICENSE](./LICENSE) for details.

---

Built with ❤️ by the Stardust community
