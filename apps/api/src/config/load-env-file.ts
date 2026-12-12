import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Loads the repository `.env` for the runnable entry points (server and CLIs).
 * Variables already set in the environment win. `ENV_FILE=none` skips it.
 */
export function loadEnvFile(): void {
  if (process.env.ENV_FILE === 'none') return;
  // apps/api/{src,dist}/config/ -> repository root
  const path = fileURLToPath(new URL('../../../../.env', import.meta.url));
  if (existsSync(path)) process.loadEnvFile(path);
}
