import { resolveDatabaseConnectionConfig } from './database-ssl.util';

describe('resolveDatabaseConnectionConfig', () => {
  it('auto-enables SSL and strips sslmode=require for Supabase pooler when rejectUnauthorized is false', () => {
    const res = resolveDatabaseConnectionConfig({
      DATABASE_URL:
        'postgresql://postgres.abc:secret@aws-0-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=require',
      VERCEL: '1',
    });

    expect(res.ssl).toEqual({ rejectUnauthorized: false });
    expect(res.url).not.toContain('sslmode=');
    expect(res.poolMax).toBe(3);
  });

  it('auto-enables SSL for Supabase host even without sslmode query param or DATABASE_SSL', () => {
    const res = resolveDatabaseConnectionConfig({
      DATABASE_URL:
        'postgresql://postgres.abc:secret@aws-0-sa-east-1.pooler.supabase.com:6543/postgres',
    });

    expect(res.ssl).toEqual({ rejectUnauthorized: false });
    expect(res.poolMax).toBe(10);
  });

  it('preserves strict TLS when DATABASE_SSL_REJECT_UNAUTHORIZED=true', () => {
    const res = resolveDatabaseConnectionConfig({
      DATABASE_URL:
        'postgresql://u:p@aws-0-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=verify-full',
      DATABASE_SSL: 'true',
      DATABASE_SSL_REJECT_UNAUTHORIZED: 'true',
      DATABASE_POOL_MAX: '5',
    });

    expect(res.ssl).toEqual({ rejectUnauthorized: true });
    expect(res.url).toContain('sslmode=verify-full');
    expect(res.poolMax).toBe(5);
  });

  it('disables SSL on local PostgreSQL when DATABASE_SSL is unset or false', () => {
    const res = resolveDatabaseConnectionConfig({
      DATABASE_URL:
        'postgresql://postgres:postgres@localhost:5432/api_jogos_dev',
      DATABASE_SSL: 'false',
    });

    expect(res.ssl).toBe(false);
    expect(res.poolMax).toBe(10);
  });
});
