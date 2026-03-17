/**
 * api-starter - Route Registration
 *
 * Central registration of all application routes on the HTTP server.
 */

import type { HttpServer } from '@stardust/http';
import type { IContainer } from '@stardust/core';
import { userRoutes } from './users.js';
import { postRoutes } from './posts.js';
import { authRoutes } from './auth.js';
import { healthRoutes } from './health.js';
import { UserService } from '../services/user-service.js';
import { PostService } from '../services/post-service.js';
import { AuthService } from '../services/auth-service.js';

export function registerRoutes(server: HttpServer, container: IContainer): void {
  const userService = container.resolve(UserService);
  const postService = container.resolve(PostService);
  const authService = container.resolve(AuthService);

  // Mount route groups
  healthRoutes(server);
  authRoutes(server, authService);
  userRoutes(server, userService, authService);
  postRoutes(server, postService, authService);
}
