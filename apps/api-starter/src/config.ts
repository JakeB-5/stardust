/**
 * api-starter - Application Configuration
 *
 * Loads and validates configuration from environment variables,
 * providing typed defaults for all settings.
 */

export interface AppConfig {
  env: 'development' | 'test' | 'production';
  port: number;
  host: string;
  name: string;
  version: string;
  jwt: {
    secret: string;
    accessExpiresIn: string;
    refreshExpiresIn: string;
    issuer: string;
  };
  database: {
    host: string;
    port: number;
    name: string;
    user: string;
    password: string;
    ssl: boolean;
    poolMin: number;
    poolMax: number;
  };
  cache: {
    host: string;
    port: number;
    ttl: number;
  };
  rateLimit: {
    windowMs: number;
    max: number;
  };
  cors: {
    origins: string[];
    credentials: boolean;
  };
  log: {
    level: 'debug' | 'info' | 'warn' | 'error';
    format: 'json' | 'pretty';
  };
}

function parseEnvInt(key: string, defaultValue: number): number {
  const val = process.env[key];
  if (!val) return defaultValue;
  const parsed = parseInt(val, 10);
  if (isNaN(parsed)) {
    throw new Error(`Environment variable ${key} must be a valid integer, got: ${val}`);
  }
  return parsed;
}

function parseEnvBool(key: string, defaultValue: boolean): boolean {
  const val = process.env[key];
  if (!val) return defaultValue;
  return val.toLowerCase() === 'true' || val === '1';
}

function parseEnvList(key: string, defaultValue: string[]): string[] {
  const val = process.env[key];
  if (!val) return defaultValue;
  return val.split(',').map((s) => s.trim()).filter(Boolean);
}

function parseEnv(key: string, defaultValue: string): string {
  return process.env[key] ?? defaultValue;
}

function parseEnvRequired(key: string): string {
  const val = process.env[key];
  if (!val) {
    throw new Error(`Required environment variable ${key} is not set`);
  }
  return val;
}

const env = parseEnv('NODE_ENV', 'development') as AppConfig['env'];

export const appConfig: AppConfig = {
  env,
  port: parseEnvInt('PORT', 3000),
  host: parseEnv('HOST', '0.0.0.0'),
  name: parseEnv('APP_NAME', 'api-starter'),
  version: parseEnv('APP_VERSION', '1.0.0'),

  jwt: {
    secret: parseEnv(
      'JWT_SECRET',
      env === 'production'
        ? (() => { throw new Error('JWT_SECRET must be set in production'); })()
        : 'dev-secret-change-in-production',
    ),
    accessExpiresIn: parseEnv('JWT_ACCESS_EXPIRES', '15m'),
    refreshExpiresIn: parseEnv('JWT_REFRESH_EXPIRES', '7d'),
    issuer: parseEnv('JWT_ISSUER', 'api-starter'),
  },

  database: {
    host: parseEnv('DB_HOST', 'localhost'),
    port: parseEnvInt('DB_PORT', 5432),
    name: parseEnv('DB_NAME', 'api_starter'),
    user: parseEnv('DB_USER', 'postgres'),
    password: parseEnv('DB_PASSWORD', ''),
    ssl: parseEnvBool('DB_SSL', false),
    poolMin: parseEnvInt('DB_POOL_MIN', 2),
    poolMax: parseEnvInt('DB_POOL_MAX', 10),
  },

  cache: {
    host: parseEnv('REDIS_HOST', 'localhost'),
    port: parseEnvInt('REDIS_PORT', 6379),
    ttl: parseEnvInt('CACHE_TTL', 300),
  },

  rateLimit: {
    windowMs: parseEnvInt('RATE_LIMIT_WINDOW_MS', 60_000),
    max: parseEnvInt('RATE_LIMIT_MAX', 100),
  },

  cors: {
    origins: parseEnvList('CORS_ORIGINS', ['http://localhost:5173', 'http://localhost:3001']),
    credentials: parseEnvBool('CORS_CREDENTIALS', true),
  },

  log: {
    level: parseEnv('LOG_LEVEL', 'info') as AppConfig['log']['level'],
    format: parseEnv('LOG_FORMAT', env === 'production' ? 'json' : 'pretty') as AppConfig['log']['format'],
  },
};
