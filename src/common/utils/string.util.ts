import { randomBytes } from 'node:crypto';

export function normalizeSlug(value: string, maxLength = 120): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength);
}

export function generateCode(prefix: string, bytes = 3): string {
  return `${prefix}-${randomBytes(bytes).toString('hex').toUpperCase()}`;
}
