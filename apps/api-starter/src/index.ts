/**
 * api-starter - Main Entry Point
 *
 * Bootstraps the Stardust HTTP server with all routes, middleware,
 * and services configured.
 */

import { Container, Lifetime } from '@stardust/core';
import { HttpServer } from '@stardust/http';
import { createLogger } from '@stardust/logging';
import { appConfig } from './config.js';
import { registerRoutes } from './routes/index.js';
import { errorHandler } from './middleware/error.js';
import { requestLogger } from './middleware/logging.js';
import { UserService } from './services/user-service.js';
import { PostService } from './services/post-service.js';
import { AuthService } from './services/auth-service.js';

const logger = createLogger('api-starter');

async function bootstrap(): Promise<void> {
  logger.info('Starting api-starter server', { env: appConfig.env });

  // Build DI container
  const container = new Container();
  container.register('config', { value: appConfig });
  container.register('logger', { value: logger });
  container.register(UserService, {
    factory: () => new UserService(),
    lifetime: Lifetime.Singleton,
  });
  container.register(PostService, {
    factory: () => new PostService(),
    lifetime: Lifetime.Singleton,
  });
  container.register(AuthService, {
    factory: (c) => new AuthService(c.resolve(UserService)),
    lifetime: Lifetime.Singleton,
  });

  // Create HTTP server
  const server = new HttpServer({
    port: appConfig.port,
    host: appConfig.host,
  });

  // Global middleware
  server.use(requestLogger(logger));

  // Register all routes
  registerRoutes(server, container);

  // Error handler (must be last)
  server.use(errorHandler(logger));

  // Start listening
  await server.listen();
  logger.info(`Server running at http://${appConfig.host}:${appConfig.port}`);

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}, shutting down gracefully`);
    await server.close();
    logger.info('Server closed');
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
