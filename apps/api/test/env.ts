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
  // The planning 5.1 coverage tests need the bounded card; the demo runtime
  // defaults to the unlimited one.
  CARD_DEMO_UNLIMITED: 'false',
  // The tests never send a real round-up order.
  ROUNDUP_EXECUTION: 'paper',
  WEB_ORIGIN: 'http://localhost:3000',
  ENV_FILE: 'none',
  // Never reach IOL from a test, whatever the shell has exported.
  IOL_API_BASE_URL: '',
  IOL_USERNAME: '',
  IOL_PASSWORD: '',
  MARKET_HOURS: 'always',
  IOL_SEND_ORDERS: '',
  IOL_MAX_ORDER_CENTS: '',
  // Never reach an LLM or the MCP server from a test either.
  LLM_PROVIDER: '',
  LLM_API_KEY: '',
  LLM_MODEL: '',
  IOL_MCP_TOKEN: '',
  IOL_MCP_ALLOWED_TOOLS: '',
};
