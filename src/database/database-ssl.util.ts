const CLOUD_POSTGRES_HOST_SUFFIXES = [
  '.supabase.co',
  '.supabase.com',
  '.neon.tech',
  '.render.com',
  '.rlwy.net',
  '.railway.app',
];

export interface ResolvedDatabaseConfig {
  url: string;
  ssl: false | { rejectUnauthorized: boolean };
  poolMax: number;
}

function isCloudPostgresHost(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return CLOUD_POSTGRES_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
  } catch {
    return false;
  }
}

function stripSslModeParam(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.searchParams.has('sslmode')) {
      return rawUrl;
    }
    parsed.searchParams.delete('sslmode');
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function resolveDatabaseConnectionConfig(
  env: Record<string, string | undefined>,
): ResolvedDatabaseConfig {
  const rawUrl = env.DATABASE_URL?.trim() ?? '';
  const explicitSsl = env.DATABASE_SSL?.trim().toLowerCase();
  const rejectUnauthorized =
    env.DATABASE_SSL_REJECT_UNAUTHORIZED?.trim().toLowerCase() === 'true';

  const urlRequestsSsl =
    /[?&]sslmode=(require|prefer|verify-ca|verify-full)/i.test(rawUrl);
  const useSsl =
    explicitSsl === 'true' ||
    (explicitSsl !== 'false' &&
      (urlRequestsSsl || isCloudPostgresHost(rawUrl)));

  // No pg@8.18+, ?sslmode=require na connectionString sobrescreve { rejectUnauthorized: false } com verify-full,
  // quebrando certificados do Supavisor/poolers gerenciados. Removemos sslmode quando rejectUnauthorized=false.
  const url =
    useSsl && !rejectUnauthorized ? stripSslModeParam(rawUrl) : rawUrl;

  const defaultPoolMax = env.VERCEL ? 3 : 10;
  const parsedPoolMax = Number(env.DATABASE_POOL_MAX);
  const poolMax =
    Number.isInteger(parsedPoolMax) && parsedPoolMax > 0
      ? parsedPoolMax
      : defaultPoolMax;

  return {
    url,
    ssl: useSsl ? { rejectUnauthorized } : false,
    poolMax,
  };
}
