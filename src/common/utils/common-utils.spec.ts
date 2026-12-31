import { ForbiddenException } from '@nestjs/common';
import type { I18nService } from 'nestjs-i18n';
import type { User } from '../../users/entities/user.entity';
import { UserPlan, UserProvider, UserRole } from '../../users/enums';
import { assertOwnerOrAdmin } from './ownership.util';
import { generateCode, normalizeSlug } from './string.util';
import {
  normalizeLowercase,
  normalizeUppercase,
  parseBooleanQuery,
  trimString,
} from './transform.util';

function makeUser(id: string, role: UserRole = UserRole.USER): User {
  return {
    id,
    name: `User ${id}`,
    email: `${id}@example.com`,
    password: null,
    provider: UserProvider.LOCAL,
    providerId: null,
    avatarUrl: null,
    username: null,
    isProfilePublic: true,
    emailVerified: true,
    isActive: true,
    role,
    plan: UserPlan.FREE,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe('Common Utils (DRY helpers)', () => {
  const i18n = {
    translate: jest.fn((key: string) => key),
  } as unknown as I18nService;

  it('assertOwnerOrAdmin allows owner and admin, rejects others', () => {
    expect(() => assertOwnerOrAdmin('u1', makeUser('u1'), i18n)).not.toThrow();
    expect(() =>
      assertOwnerOrAdmin('u1', makeUser('admin-1', UserRole.ADMIN), i18n),
    ).not.toThrow();
    expect(() => assertOwnerOrAdmin('u1', makeUser('u2'), i18n)).toThrow(
      ForbiddenException,
    );
    expect(() => assertOwnerOrAdmin(null, makeUser('u2'), i18n)).toThrow(
      ForbiddenException,
    );
  });

  it('normalizeSlug removes accents/symbols, falls back on empty, and respects maxLength', () => {
    expect(normalizeSlug('  Futebol de Salão (2027)!  ')).toBe(
      'futebol-de-salao-2027',
    );
    expect(normalizeSlug('a'.repeat(200), 20)).toHaveLength(20);
    expect(normalizeSlug('🎮!!!')).toMatch(/^item-[a-f0-9]{8}$/);
  });

  it('generateCode creates uppercase prefixed hex codes', () => {
    expect(generateCode('TRN', 3)).toMatch(/^TRN-[A-F0-9]{6}$/);
    expect(generateCode('TKT', 6)).toMatch(/^TKT-[A-F0-9]{12}$/);
  });

  it('transform helpers normalize values safely', () => {
    expect(trimString({ value: '  abc  ' })).toBe('abc');
    expect(trimString({ value: 42 })).toBe(42);
    expect(normalizeLowercase({ value: '  TeSt@Example.COM ' })).toBe(
      'test@example.com',
    );
    expect(normalizeUppercase({ value: '  promo20 ' })).toBe('PROMO20');
    expect(parseBooleanQuery({ value: 'true' })).toBe(true);
    expect(parseBooleanQuery({ value: 'false' })).toBe(false);
    expect(parseBooleanQuery({ value: 'other' })).toBe('other');
  });
});
