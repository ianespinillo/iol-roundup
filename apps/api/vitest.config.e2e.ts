import { defineConfig } from 'vitest/config';
import { testEnv } from './test/env.js';

// HTTP tests against the PostgreSQL test database.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.e2e-spec.ts'],
    env: testEnv,
    globalSetup: ['./test/global-setup.ts'],
    // Every file shares one database.
    fileParallelism: false,
  },
});
