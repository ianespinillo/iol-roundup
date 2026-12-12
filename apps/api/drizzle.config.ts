import { defineConfig } from 'drizzle-kit';

// Only used to generate migrations (`pnpm --filter api db:generate`).
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
});
