import { validateEnv } from './env.validation';

describe('validateEnv', () => {
  const validBase = {
    NODE_ENV: 'development',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/api_jogos_dev',
    JWT_SECRET: 'dev-secret-key',
    JWT_REFRESH_SECRET: 'dev-refresh-secret-key',
    PORT: '3000',
    THROTTLE_TTL: '60000',
    THROTTLE_LIMIT: '100',
    DATABASE_SSL: 'false',
    DATABASE_MIGRATIONS_RUN: 'false',
  };

  it('accepts valid environment configuration', () => {
    const result = validateEnv(validBase);
    expect(result.NODE_ENV).toBe('development');
  });

  it('rejects missing DATABASE_URL and JWT_SECRET', () => {
    expect(() => validateEnv({ NODE_ENV: 'development' })).toThrow(
      /DATABASE_URL is required/,
    );
    expect(() => validateEnv({ DATABASE_URL: validBase.DATABASE_URL })).toThrow(
      /JWT_SECRET is required/,
    );
  });

  it('enforces strong distinct secrets in production', () => {
    expect(() =>
      validateEnv({
        ...validBase,
        NODE_ENV: 'production',
        JWT_SECRET: 'short',
        JWT_REFRESH_SECRET: 'short',
      }),
    ).toThrow(/at least 32 characters/);

    const sameSecret = 'a'.repeat(40);
    expect(() =>
      validateEnv({
        ...validBase,
        NODE_ENV: 'production',
        JWT_SECRET: sameSecret,
        JWT_REFRESH_SECRET: sameSecret,
      }),
    ).toThrow(/JWT_REFRESH_SECRET must differ from JWT_SECRET/);
  });

  it('rejects invalid PORT, THROTTLE_LIMIT, and boolean flags', () => {
    expect(() => validateEnv({ ...validBase, PORT: '99999' })).toThrow(/PORT/);
    expect(() => validateEnv({ ...validBase, THROTTLE_LIMIT: '0' })).toThrow(
      /THROTTLE_LIMIT/,
    );
    expect(() => validateEnv({ ...validBase, DATABASE_SSL: 'yes' })).toThrow(
      /DATABASE_SSL/,
    );
    expect(() => validateEnv({ ...validBase, TRUST_PROXY: '-1' })).toThrow(
      /TRUST_PROXY/,
    );
    expect(() => validateEnv({ ...validBase, DATABASE_POOL_MAX: '0' })).toThrow(
      /DATABASE_POOL_MAX/,
    );
  });

  it('rejects placeholders, sandbox mode, and unsigned MP live mode in production', () => {
    const prodValid = {
      ...validBase,
      NODE_ENV: 'production',
      JWT_SECRET: 'x'.repeat(40),
      JWT_REFRESH_SECRET: 'y'.repeat(40),
      TRUST_PROXY: '1',
      SWAGGER_ENABLED: 'false',
      DATABASE_POOL_MAX: '20',
    };

    expect(() => validateEnv(prodValid)).not.toThrow();

    expect(() =>
      validateEnv({
        ...prodValid,
        JWT_SECRET: 'change-me-to-a-strong-random-secret-value',
      }),
    ).toThrow(/default placeholder/);

    expect(() =>
      validateEnv({
        ...prodValid,
        BILLING_SANDBOX_MODE: 'true',
      }),
    ).toThrow(/BILLING_SANDBOX_MODE/);

    expect(() =>
      validateEnv({
        ...prodValid,
        MERCADO_PAGO_ACCESS_TOKEN: 'APP_USR-live-token',
      }),
    ).toThrow(/MERCADO_PAGO_WEBHOOK_SECRET/);
  });
});
