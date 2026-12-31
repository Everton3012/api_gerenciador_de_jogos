import { randomBytes } from 'node:crypto';

const SENSITIVE_QUERY_KEYS = new Set([
  'token',
  'code',
  'password',
  'secret',
  'access_token',
  'refresh_token',
  'apikey',
  'api_key',
]);

export function normalizeSlug(value: string, maxLength = 120): string {
  const slug = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength);

  if (slug.length > 0) {
    return slug;
  }

  return `item-${randomBytes(4).toString('hex')}`.slice(0, maxLength);
}

export function generateCode(prefix: string, bytes = 3): string {
  return `${prefix}-${randomBytes(bytes).toString('hex').toUpperCase()}`;
}

export function sanitizeLogUrl(rawUrl: string): string {
  const queryIndex = rawUrl.indexOf('?');
  if (queryIndex === -1) {
    return rawUrl;
  }

  const basePath = rawUrl.slice(0, queryIndex);
  const params = new URLSearchParams(rawUrl.slice(queryIndex + 1));
  let changed = false;

  for (const key of Array.from(params.keys())) {
    if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
      params.set(key, 'REDACTED');
      changed = true;
    }
  }

  return changed ? `${basePath}?${params.toString()}` : rawUrl;
}
