import { resolveCorsOrigins } from './cors.config';

describe('resolveCorsOrigins', () => {
  it('always includes Nuxt dev origin http://localhost:3001 in development even when CORS_ORIGIN is set', () => {
    const result = resolveCorsOrigins({
      NODE_ENV: 'development',
      CORS_ORIGIN: 'http://localhost:3000,http://localhost:5173',
      FRONTEND_URL: 'http://localhost:5173',
    });

    expect(result.origins).toContain('http://localhost:3001');
    expect(result.origins).toContain('http://localhost:3000');
    expect(result.origins).toContain('http://localhost:5173');
    expect(result.origins).toContain('http://127.0.0.1:3001');
    expect(result.missingInProduction).toBe(false);
  });

  it('uses only CORS_ORIGIN and FRONTEND_URL in production', () => {
    const result = resolveCorsOrigins({
      NODE_ENV: 'production',
      CORS_ORIGIN: 'https://app.exemplo.com, https://admin.exemplo.com',
      FRONTEND_URL: 'https://jogos.exemplo.com',
    });

    expect(result.origins).toEqual([
      'https://app.exemplo.com',
      'https://admin.exemplo.com',
      'https://jogos.exemplo.com',
    ]);
    expect(result.origins).not.toContain('http://localhost:3001');
    expect(result.missingInProduction).toBe(false);
  });

  it('flags missingInProduction when neither CORS_ORIGIN nor FRONTEND_URL is set in production', () => {
    const result = resolveCorsOrigins({
      NODE_ENV: 'production',
    });

    expect(result.origins).toEqual([]);
    expect(result.missingInProduction).toBe(true);
  });
});
