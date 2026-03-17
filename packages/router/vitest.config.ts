import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@stardust/validation': path.resolve(__dirname, '../validation/src/index.ts'),
      '@stardust/core': path.resolve(__dirname, '../core/src/index.ts'),
      '@stardust/http': path.resolve(__dirname, '../http/src/index.ts'),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['src/__tests__/**/*.test.ts'],
    testTimeout: 10000,
  },
});
