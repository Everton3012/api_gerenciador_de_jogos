export type ValidatedEnv = Record<string, unknown>;

const VALID_NODE_ENVS = new Set(['development', 'production', 'test']);

function readEnvValue(value: unknown): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return '__INVALID__';
}

export function validateEnv(config: Record<string, unknown>): ValidatedEnv {
  const errors: string[] = [];

  const nodeEnv =
    typeof config.NODE_ENV === 'string' && config.NODE_ENV.trim()
      ? config.NODE_ENV.trim()
      : 'development';

  if (!VALID_NODE_ENVS.has(nodeEnv)) {
    errors.push('NODE_ENV must be one of: development, production, test');
  }

  const databaseUrl =
    typeof config.DATABASE_URL === 'string' ? config.DATABASE_URL.trim() : '';
  if (!databaseUrl) {
    errors.push('DATABASE_URL is required');
  }

  const jwtSecret =
    typeof config.JWT_SECRET === 'string' ? config.JWT_SECRET.trim() : '';
  if (!jwtSecret) {
    errors.push('JWT_SECRET is required');
  } else if (nodeEnv === 'production' && jwtSecret.length < 32) {
    errors.push('JWT_SECRET must be at least 32 characters in production');
  }

  const jwtRefreshSecret =
    typeof config.JWT_REFRESH_SECRET === 'string'
      ? config.JWT_REFRESH_SECRET.trim()
      : '';
  if (nodeEnv === 'production' && jwtRefreshSecret.length < 32) {
    errors.push(
      'JWT_REFRESH_SECRET must be at least 32 characters in production',
    );
  }
  if (jwtSecret && jwtRefreshSecret && jwtSecret === jwtRefreshSecret) {
    errors.push('JWT_REFRESH_SECRET must differ from JWT_SECRET');
  }

  const rawPort = readEnvValue(config.PORT);
  if (rawPort !== undefined) {
    const port = Number(rawPort);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      errors.push('PORT must be an integer between 1 and 65535');
    }
  }

  for (const numericKey of ['THROTTLE_TTL', 'THROTTLE_LIMIT'] as const) {
    const raw = readEnvValue(config[numericKey]);
    if (raw !== undefined) {
      const parsed = Number(raw);
      if (!Number.isInteger(parsed) || parsed < 1) {
        errors.push(`${numericKey} must be a positive integer`);
      }
    }
  }

  for (const boolKey of [
    'DATABASE_SSL',
    'DATABASE_MIGRATIONS_RUN',
    'BILLING_SANDBOX_MODE',
  ] as const) {
    const raw = readEnvValue(config[boolKey]);
    if (raw !== undefined) {
      const normalized = raw.toLowerCase();
      if (normalized !== 'true' && normalized !== 'false') {
        errors.push(`${boolKey} must be "true" or "false"`);
      }
    }
  }

  if (errors.length > 0) {
    throw new Error(
      `Invalid environment configuration:\n- ${errors.join('\n- ')}`,
    );
  }

  return {
    ...config,
    NODE_ENV: nodeEnv,
  };
}
