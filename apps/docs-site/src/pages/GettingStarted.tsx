// Getting Started guide: installation, project setup, first app tutorial

import React from 'react';
import { CodeBlock } from '../components/CodeBlock';
import { DocLayout, docsSidebarItems } from '../components/DocLayout';
import { buildTOC } from '../components/TableOfContents';

interface GettingStartedProps {
  onNavigate: (page: string) => void;
}

const tocEntries = buildTOC([
  { id: 'prerequisites', text: 'Prerequisites', level: 2 },
  { id: 'installation', text: 'Installation', level: 2 },
  { id: 'new-project', text: 'New Project Setup', level: 2 },
  { id: 'workspace-config', text: 'Workspace Configuration', level: 3 },
  { id: 'tsconfig', text: 'TypeScript Config', level: 3 },
  { id: 'first-app', text: 'Your First App', level: 2 },
  { id: 'result-types', text: 'Result Types', level: 3 },
  { id: 'http-client', text: 'HTTP Client', level: 3 },
  { id: 'database', text: 'Database Access', level: 3 },
  { id: 'next-steps', text: 'Next Steps', level: 2 },
]);

const code = {
  pnpmInstall: `# Using pnpm (recommended)
pnpm add @stardust/core

# Install multiple packages at once
pnpm add @stardust/core @stardust/http @stardust/auth @stardust/db @stardust/logging

# Install dev tools
pnpm add -D @stardust/testing`,

  pnpmWorkspace: `# pnpm-workspace.yaml
packages:
  - 'apps/*'
  - 'packages/*'`,

  packageJson: `{
  "name": "my-app",
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsup src/index.ts",
    "test": "vitest run"
  },
  "dependencies": {
    "@stardust/core": "^0.1.0",
    "@stardust/http": "^0.1.0",
    "@stardust/auth": "^0.1.0",
    "@stardust/db": "^0.1.0",
    "@stardust/logging": "^0.1.0"
  }
}`,

  tsconfig: `// tsconfig.json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "noUncheckedIndexedAccess": true
  },
  "include": ["src"],
  "exclude": ["node_modules", "dist"]
}`,

  envFile: `# .env
DATABASE_URL=postgresql://user:password@localhost:5432/myapp
JWT_SECRET=your-very-secret-key-change-in-production
REDIS_URL=redis://localhost:6379
LOG_LEVEL=info`,

  firstApp: `// src/index.ts
import { ok, err, StardustError } from '@stardust/core';
import { createLogger, withContext } from '@stardust/logging';

const logger = createLogger({
  level: process.env.LOG_LEVEL ?? 'info',
  format: process.env.NODE_ENV === 'production' ? 'json' : 'pretty',
});

// Result types for explicit error handling
async function divide(a: number, b: number) {
  if (b === 0) {
    return err(new StardustError('DIVISION_BY_ZERO', 'Cannot divide by zero'));
  }
  return ok(a / b);
}

const result = await divide(10, 2);
if (result.ok) {
  logger.info('Result', { value: result.value }); // 5
} else {
  logger.error('Error', { code: result.error.code, message: result.error.message });
}`,

  resultTypes: `import { ok, err, Result, StardustError } from '@stardust/core';

// Define your domain types
interface User {
  id: string;
  email: string;
  name: string;
}

// Functions return Result<T> instead of throwing
async function getUser(id: string): Promise<Result<User>> {
  if (!id) {
    return err(new StardustError('INVALID_PARAM', 'User ID is required'));
  }

  const user = await db.users.findById(id);
  if (!user) {
    return err(new StardustError('NOT_FOUND', \`User \${id} not found\`));
  }

  return ok(user);
}

// Consume Results with full type safety
const result = await getUser('u_123');

// Narrowing with .ok check
if (result.ok) {
  console.log(result.value.name); // User — fully typed
} else {
  console.error(result.error.code); // StardustError
}

// Or use match-like pattern
const name = result.ok ? result.value.name : 'Unknown';`,

  httpClient: `import { createHttpClient } from '@stardust/http';

// Create a configured client
const api = createHttpClient({
  baseUrl: 'https://api.example.com',
  timeout: 10_000,
  retry: {
    attempts: 3,
    backoff: 'exponential',
    retryOn: [429, 500, 502, 503, 504],
  },
  headers: {
    'Accept': 'application/json',
    'X-Api-Key': process.env.API_KEY!,
  },
});

// GET with typed response
interface Post { id: number; title: string; body: string; }
const posts = await api.get<Post[]>('/posts', { params: { _limit: 10 } });
console.log(posts.data); // Post[]

// POST with typed body and response
const newPost = await api.post<Post, Omit<Post, 'id'>>('/posts', {
  title: 'My Post',
  body: 'Post content',
});
console.log(newPost.data.id); // number

// Request interceptors
api.interceptors.request.use((config) => {
  config.headers['X-Request-Id'] = crypto.randomUUID();
  return config;
});`,

  database: `import { createDatabase, Repository, transaction } from '@stardust/db';

const db = createDatabase({
  driver: 'postgresql',
  url: process.env.DATABASE_URL!,
  pool: { min: 2, max: 10 },
});

// Define your entity types
interface Post {
  id: string;
  title: string;
  content: string;
  authorId: string;
  published: boolean;
  createdAt: Date;
}

// Create typed repositories
const posts = new Repository<Post>(db, 'posts');

// CRUD operations
const post = await posts.findById('p_123');
const allPosts = await posts.find({ published: true }, { limit: 20, orderBy: { createdAt: 'desc' } });
const total = await posts.count({ authorId: 'u_456' });

const newPost = await posts.create({
  title: 'Hello World',
  content: 'My first post',
  authorId: 'u_456',
  published: false,
});

await posts.update({ id: newPost.id }, { published: true });
await posts.delete({ id: newPost.id });

// Transactions
await transaction(db, async (trx) => {
  const post = await posts.create({ title: 'Atomic Post', content: '...', authorId: 'u_1', published: true }, trx);
  await audit.create({ action: 'post.created', entityId: post.id }, trx);
  // Both operations succeed or both fail
});`,
};

const styles = {
  content: {
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    color: '#e2e8f0',
    lineHeight: '1.7',
  } as React.CSSProperties,
  h1: {
    fontSize: '32px',
    fontWeight: 800,
    color: '#e2e8f0',
    margin: '0 0 12px',
    letterSpacing: '-0.5px',
  } as React.CSSProperties,
  lead: {
    fontSize: '16px',
    color: '#8892b0',
    marginBottom: '40px',
    lineHeight: '1.6',
  } as React.CSSProperties,
  h2: {
    fontSize: '22px',
    fontWeight: 700,
    color: '#c9d1d9',
    margin: '40px 0 16px',
    letterSpacing: '-0.3px',
    paddingTop: '16px',
    borderTop: '1px solid #1e2540',
  } as React.CSSProperties,
  h3: {
    fontSize: '16px',
    fontWeight: 600,
    color: '#a8b2d8',
    margin: '28px 0 12px',
  } as React.CSSProperties,
  p: {
    fontSize: '14px',
    color: '#8892b0',
    margin: '0 0 16px',
    lineHeight: '1.7',
  } as React.CSSProperties,
  ul: {
    paddingLeft: '20px',
    margin: '0 0 16px',
  } as React.CSSProperties,
  li: {
    fontSize: '14px',
    color: '#8892b0',
    marginBottom: '6px',
    lineHeight: '1.6',
  } as React.CSSProperties,
  code: {
    fontFamily: 'monospace',
    fontSize: '12px',
    background: '#1a2040',
    padding: '2px 6px',
    borderRadius: '4px',
    color: '#818cf8',
    border: '1px solid #252d45',
  } as React.CSSProperties,
  callout: (type: 'info' | 'warning' | 'tip'): React.CSSProperties => ({
    padding: '14px 18px',
    borderRadius: '8px',
    borderLeft: '3px solid',
    borderLeftColor: type === 'warning' ? '#f59e0b' : type === 'tip' ? '#10b981' : '#6366f1',
    background: type === 'warning' ? 'rgba(245,158,11,0.08)' : type === 'tip' ? 'rgba(16,185,129,0.08)' : 'rgba(99,102,241,0.08)',
    marginBottom: '16px',
  }),
  calloutTitle: (type: 'info' | 'warning' | 'tip'): React.CSSProperties => ({
    fontSize: '12px',
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
    color: type === 'warning' ? '#f59e0b' : type === 'tip' ? '#10b981' : '#818cf8',
    marginBottom: '4px',
  }),
  calloutText: {
    fontSize: '13px',
    color: '#8892b0',
    margin: 0,
    lineHeight: '1.6',
  } as React.CSSProperties,
  nextSteps: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '12px',
    marginTop: '16px',
  } as React.CSSProperties,
  nextCard: (h: boolean): React.CSSProperties => ({
    padding: '16px',
    borderRadius: '10px',
    border: '1px solid',
    borderColor: h ? '#3d4f7c' : '#1e2540',
    background: h ? '#161b2e' : '#0d1020',
    cursor: 'pointer',
    transition: 'all 0.15s',
  }),
  nextCardTitle: {
    fontSize: '14px',
    fontWeight: 600,
    color: '#c9d1d9',
    marginBottom: '4px',
  } as React.CSSProperties,
  nextCardDesc: {
    fontSize: '12px',
    color: '#6b7280',
    margin: 0,
  } as React.CSSProperties,
  prereqList: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: '8px',
    margin: '0 0 16px',
  },
  prereqItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    fontSize: '13px',
    color: '#8892b0',
  } as React.CSSProperties,
  prereqCheck: {
    width: '20px',
    height: '20px',
    borderRadius: '50%',
    background: 'rgba(16,185,129,0.15)',
    border: '1px solid rgba(16,185,129,0.3)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '11px',
    color: '#10b981',
    flexShrink: 0,
  } as React.CSSProperties,
};

function Callout({ type, title, children }: { type: 'info' | 'warning' | 'tip'; title: string; children: React.ReactNode }) {
  return (
    <div style={styles.callout(type)}>
      <div style={styles.calloutTitle(type)}>{title}</div>
      <p style={styles.calloutText}>{children}</p>
    </div>
  );
}

function NextCard({ title, desc, page, onNavigate }: { title: string; desc: string; page: string; onNavigate: (p: string) => void }) {
  const [h, setH] = React.useState(false);
  return (
    <div
      style={styles.nextCard(h)}
      onMouseEnter={() => setH(true)}
      onMouseLeave={() => setH(false)}
      onClick={() => onNavigate(page)}
    >
      <div style={styles.nextCardTitle}>{title} →</div>
      <p style={styles.nextCardDesc}>{desc}</p>
    </div>
  );
}

export function GettingStarted({ onNavigate }: GettingStartedProps) {
  return (
    <DocLayout
      tocEntries={tocEntries}
      sidebarItems={docsSidebarItems}
      currentPath="getting-started"
      onNavigate={onNavigate}
    >
      <div style={styles.content}>
        <h1 style={styles.h1}>Getting Started</h1>
        <p style={styles.lead}>
          Get up and running with Stardust in minutes. This guide walks through installation,
          project configuration, and building your first application.
        </p>

        {/* Prerequisites */}
        <h2 id="prerequisites" style={styles.h2}>Prerequisites</h2>
        <p style={styles.p}>Before installing Stardust, make sure you have the following:</p>
        <div style={styles.prereqList}>
          {[
            { label: 'Node.js 20+ (LTS recommended)', note: 'Required for all packages' },
            { label: 'pnpm 9+ or npm 10+', note: 'pnpm recommended for monorepos' },
            { label: 'TypeScript 5.4+', note: 'Required for full type support' },
          ].map(({ label, note }) => (
            <div key={label} style={styles.prereqItem}>
              <div style={styles.prereqCheck}>✓</div>
              <span>
                <strong style={{ color: '#c9d1d9' }}>{label}</strong>
                <span style={{ color: '#4a5568', marginLeft: '8px', fontSize: '12px' }}>— {note}</span>
              </span>
            </div>
          ))}
        </div>

        {/* Installation */}
        <h2 id="installation" style={styles.h2}>Installation</h2>
        <p style={styles.p}>
          Stardust is distributed as individual npm packages. Install only what you need:
        </p>
        <CodeBlock code={code.pnpmInstall} language="bash" />
        <Callout type="tip" title="Tip">
          You don&apos;t need to install all packages upfront. Start with <code style={styles.code}>@stardust/core</code> and add more as you need them.
        </Callout>

        {/* New Project */}
        <h2 id="new-project" style={styles.h2}>New Project Setup</h2>
        <p style={styles.p}>
          Stardust works in any Node.js project. Here&apos;s a minimal setup for a new application.
        </p>

        <h3 id="workspace-config" style={styles.h3}>Workspace Configuration</h3>
        <p style={styles.p}>For monorepos, configure pnpm workspaces:</p>
        <CodeBlock code={code.pnpmWorkspace} language="yaml" title="pnpm-workspace.yaml" />
        <CodeBlock code={code.packageJson} language="json" title="apps/my-app/package.json" />

        <h3 id="tsconfig" style={styles.h3}>TypeScript Config</h3>
        <CodeBlock code={code.tsconfig} language="json" title="tsconfig.json" />
        <Callout type="info" title="Note">
          <code style={styles.code}>noUncheckedIndexedAccess: true</code> is strongly recommended.
          It catches array out-of-bounds access and ensures all indexed values are properly checked.
        </Callout>

        <p style={styles.p}>Create a <code style={styles.code}>.env</code> file for local development:</p>
        <CodeBlock code={code.envFile} language="bash" title=".env" />
        <Callout type="warning" title="Security">
          Never commit <code style={styles.code}>.env</code> files with real secrets to version control.
          Add <code style={styles.code}>.env</code> to your <code style={styles.code}>.gitignore</code>.
        </Callout>

        {/* First App */}
        <h2 id="first-app" style={styles.h2}>Your First App</h2>
        <p style={styles.p}>
          Let&apos;s build a simple app that demonstrates Stardust&apos;s core patterns.
        </p>
        <CodeBlock code={code.firstApp} language="typescript" title="src/index.ts" showLineNumbers />

        <h3 id="result-types" style={styles.h3}>Result Types</h3>
        <p style={styles.p}>
          Stardust uses <code style={styles.code}>Result&lt;T, E&gt;</code> types throughout for explicit,
          type-safe error handling. Instead of throwing exceptions, functions return{' '}
          <code style={styles.code}>Ok&lt;T&gt;</code> or <code style={styles.code}>Err&lt;E&gt;</code>:
        </p>
        <CodeBlock code={code.resultTypes} language="typescript" showLineNumbers />

        <h3 id="http-client" style={styles.h3}>HTTP Client</h3>
        <p style={styles.p}>
          The <code style={styles.code}>@stardust/http</code> package provides a fully typed HTTP client
          with retry, timeout, and interceptor support:
        </p>
        <CodeBlock code={code.httpClient} language="typescript" showLineNumbers />

        <h3 id="database" style={styles.h3}>Database Access</h3>
        <p style={styles.p}>
          Use the <code style={styles.code}>@stardust/db</code> Repository pattern for clean, typed
          data access with built-in transaction support:
        </p>
        <CodeBlock code={code.database} language="typescript" showLineNumbers />

        {/* Next Steps */}
        <h2 id="next-steps" style={styles.h2}>Next Steps</h2>
        <p style={styles.p}>You&apos;re ready to build with Stardust. Explore these resources next:</p>
        <div style={styles.nextSteps}>
          <NextCard title="Browse Packages" desc="Explore all 21 packages with full API docs" page="packages" onNavigate={onNavigate} />
          <NextCard title="API Reference" desc="Detailed API docs for every function and class" page="api-reference" onNavigate={onNavigate} />
          <NextCard title="Code Examples" desc="Real-world examples using multiple packages" page="examples" onNavigate={onNavigate} />
          <NextCard title="GitHub" desc="Source code, issues, and contributing guide" page="github" onNavigate={onNavigate} />
        </div>
      </div>
    </DocLayout>
  );
}
