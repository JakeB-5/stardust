# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**Stardust** is a modern full-stack TypeScript development platform. It provides a comprehensive, batteries-included monorepo of packages that work together seamlessly to build production-ready web applications. Think of it as "the TypeScript ecosystem in a box" — HTTP server, ORM, auth, real-time, queues, UI components, and more — all sharing the same conventions, DI container, and lifecycle management.

## Architecture

Turborepo monorepo with pnpm workspaces. All packages are under `packages/` with the `@stardust/` npm scope. Example applications live under `apps/`.

### Package Dependency Hierarchy

```
Layer 0 (Foundation): core, validation, crypto, logging
Layer 1 (Infrastructure): http, router, db, cache, queue, events
Layer 2 (Features): auth, realtime, storage, mail, graphql, ratelimit, metrics, ai
Layer 3 (Developer Tools): cli, testing, ui
Layer 4 (Applications): apps/api-starter, apps/web-starter, apps/admin-dashboard, apps/docs-site
```

Every package above Layer 0 depends on `@stardust/core` for DI, lifecycle, and configuration.

### Key Design Patterns

- **Dependency Injection**: All services use constructor injection via `@stardust/core` container
- **Provider Pattern**: Database, cache, storage, mail all use pluggable provider interfaces
- **Middleware Pipeline**: HTTP, GraphQL, and WebSocket all share a unified middleware architecture
- **Event-Driven**: Cross-package communication uses the `@stardust/events` bus
- **Schema-First Validation**: All I/O boundaries validated via `@stardust/validation` schemas

## Common Commands

```bash
# Install dependencies
pnpm install

# Build all packages
pnpm build

# Build a specific package
pnpm --filter @stardust/core build

# Run all tests (no cache)
pnpm test --no-cache

# Run tests for a specific package
pnpm --filter @stardust/http test -- --no-cache

# Run a single test file
pnpm --filter @stardust/core vitest run src/__tests__/container.test.ts --no-cache

# Lint and format (Biome)
pnpm lint
pnpm format

# Check types across all packages
pnpm typecheck

# Dev mode with watch
pnpm dev

# Run example API server
pnpm --filter api-starter dev

# Run example web app
pnpm --filter web-starter dev
```

## Tech Stack

- **Runtime**: Node.js 20+ (Bun compatible)
- **Package Manager**: pnpm 9+ with workspaces
- **Build System**: Turborepo for orchestration, tsup for package bundling
- **Testing**: Vitest with @stardust/testing utilities
- **Linting/Formatting**: Biome (replaces ESLint + Prettier)
- **UI Framework**: React 19 with TypeScript
- **Database**: PostgreSQL primary, SQLite for development/testing

## Package Conventions

- Each package has `src/` for source, `src/__tests__/` for tests
- Entry point: `src/index.ts` exports public API
- Each package builds to `dist/` via tsup (CJS + ESM dual output)
- All packages use strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`)
- Minimum test coverage: 80% for core, 70% for others

## Environment Variables

Stardust uses a hierarchical config system: env vars → `.env` files → code defaults. Package-specific vars are prefixed: `STARDUST_DB_*`, `STARDUST_AUTH_*`, `STARDUST_CACHE_*`, etc.
