import { loadConfig } from './config.js';

const valid = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
  JWT_SECRET: 'test-only-jwt-secret-0000000000000000',
  DATA_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
};

describe('loadConfig', () => {
  it('defaults to paper execution, demo mode off and the web origin', () => {
    const config = loadConfig(valid);
    expect(config.executionMode).toBe('paper');
    expect(config.demoMode).toBe(false);
    expect(config.webOrigin).toBe('http://localhost:3000');
    expect(config.port).toBe(3001);
  });

  it('accepts a 64 character hex encryption key', () => {
    const config = loadConfig({ ...valid, DATA_ENCRYPTION_KEY: 'ab'.repeat(32) });
    expect(config.dataEncryptionKey).toHaveLength(32);
  });

  const iolOrders = {
    EXECUTION_MODE: 'iol-sim',
    IOL_SEND_ORDERS: 'true',
    IOL_API_BASE_URL: 'https://api.invertironline.com',
    IOL_USERNAME: 'test-only-user',
    IOL_PASSWORD: 'test-only-password',
  };

  it.each(['IOL_SEND_ORDERS', 'IOL_API_BASE_URL', 'IOL_USERNAME', 'IOL_PASSWORD'])(
    'refuses iol-sim without %s',
    (name) => {
      expect(() => loadConfig({ ...valid, ...iolOrders, [name]: '' })).toThrow(
        /EXECUTION_MODE=iol-sim sends real orders/,
      );
    },
  );

  it('enables real orders only with the mode, the switch and the credentials', () => {
    const config = loadConfig({ ...valid, ...iolOrders });

    expect(config.executionMode).toBe('iol-sim');
    // The demo round-up follows the IOL demo account; the old iol-sim path queues.
    expect(config.marketHours).toBe('always');
    expect(
      loadConfig({ ...valid, ...iolOrders, ROUNDUP_EXECUTION: 'paper' }).marketHours,
    ).toBe('byma');
    expect(config.maxOrderCents).toBe(1_000_000_000n);
  });

  it('stays on paper however IOL_SEND_ORDERS is set', () => {
    const config = loadConfig({ ...valid, ...iolOrders, EXECUTION_MODE: 'paper' });

    expect(config.executionMode).toBe('paper');
  });

  it('reads the per order ceiling as whole cents', () => {
    expect(loadConfig({ ...valid, IOL_MAX_ORDER_CENTS: '500' }).maxOrderCents).toBe(500n);
    for (const bad of ['1.5', '-1', '0', 'lots']) {
      expect(() => loadConfig({ ...valid, IOL_MAX_ORDER_CENTS: bad })).toThrow(
        'IOL_MAX_ORDER_CENTS',
      );
    }
  });

  it.each(['DATABASE_URL', 'JWT_SECRET', 'DATA_ENCRYPTION_KEY'])(
    'requires %s',
    (name) => {
      expect(() => loadConfig({ ...valid, [name]: '' })).toThrow(name);
    },
  );

  it('rejects a key of the wrong size without printing it', () => {
    const key = Buffer.alloc(16, 7).toString('base64');
    let message = '';
    try {
      loadConfig({ ...valid, DATA_ENCRYPTION_KEY: key });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('DATA_ENCRYPTION_KEY');
    expect(message).not.toContain(key);
  });

  it('uses IOL quotes only when all its credentials are present', () => {
    const iol = {
      IOL_API_BASE_URL: 'https://api.invertironline.com',
      IOL_USERNAME: 'test-only-user',
      IOL_PASSWORD: 'test-only-password',
    };
    expect(loadConfig(valid).iol).toBeUndefined();
    expect(loadConfig({ ...valid, ...iol, IOL_PASSWORD: '' }).iol).toBeUndefined();
    expect(loadConfig({ ...valid, ...iol }).iol).toEqual({
      baseUrl: iol.IOL_API_BASE_URL,
      username: iol.IOL_USERNAME,
      password: iol.IOL_PASSWORD,
    });
  });

  it('keeps the market open unless BYMA hours are asked for', () => {
    expect(loadConfig(valid).marketHours).toBe('always');
    expect(loadConfig({ ...valid, MARKET_HOURS: 'byma' }).marketHours).toBe('byma');
  });
});
