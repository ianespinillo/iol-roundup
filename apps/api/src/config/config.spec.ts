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

  it('refuses iol-sim until the simulator is confirmed', () => {
    expect(() => loadConfig({ ...valid, EXECUTION_MODE: 'iol-sim' })).toThrow(
      /EXECUTION_MODE=iol-sim/,
    );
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
});
