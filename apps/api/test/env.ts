/** Environment of every test run. Keys here are dummy values, for tests only. */
export const testEnv = {
  DATABASE_URL:
    process.env.TEST_DATABASE_URL ??
    // Local development database from infra/docker-compose.yml.
    'postgresql://ioluser:iolpassword@localhost:5432/iol_roundup_test',
  JWT_SECRET: 'test-only-jwt-secret-not-for-real-use-000',
  DATA_ENCRYPTION_KEY: Buffer.from('test-only-data-encryption-key!!!').toString(
    'base64',
  ),
  EXECUTION_MODE: 'paper',
  DEMO_MODE: 'true',
  WEB_ORIGIN: 'http://localhost:3000',
  ENV_FILE: 'none',
};
