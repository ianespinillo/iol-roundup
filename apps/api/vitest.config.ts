import { defineConfig } from 'vitest/config';
import { testEnv } from './test/env.js';

// Unit tests: pure rules, no database.
export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts'],
    env: testEnv,
  },
});
