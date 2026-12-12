import { eq } from 'drizzle-orm';
import { loadEnvFile } from '../config/load-env-file.js';
import { createDb, createPool, type Db } from './db.js';
import { runMigrations } from './migrate.js';
import { users } from './schema.js';
import { seedMerchants } from './seed.js';

// Usage: node dist/db/cli.js migrate | seed | make-admin <email>
loadEnvFile();

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const [command, argument] = process.argv.slice(2);

async function withDb(run: (db: Db) => Promise<void>): Promise<void> {
  const pool = createPool(url as string);
  try {
    await run(createDb(pool));
  } finally {
    await pool.end();
  }
}

switch (command) {
  case 'migrate':
    await runMigrations(url);
    console.log('Migrations applied.');
    break;
  case 'seed':
    await withDb(async (db) => {
      console.log(`Seeded ${await seedMerchants(db)} merchants.`);
    });
    break;
  case 'make-admin':
    if (!argument) throw new Error('Usage: make-admin <email>');
    await withDb(async (db) => {
      const updated = await db
        .update(users)
        .set({ role: 'ADMIN' })
        .where(eq(users.email, argument.toLowerCase()))
        .returning({ id: users.id });
      if (updated.length === 0) throw new Error('No user with that email');
      console.log('Admin role granted.');
    });
    break;
  default:
    throw new Error('Unknown command. Use migrate, seed or make-admin.');
}
