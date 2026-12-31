import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { Cache } from 'cache-manager';
import { I18nService } from 'nestjs-i18n';
import type { Repository } from 'typeorm';
import { UsersService } from './users.service';
import type { User } from './entities/user.entity';
import { UserPlan, UserProvider, UserRole } from './enums';
import { CACHE_KEYS, CACHE_TTL_MS } from '../common/constants/cache.constants';

describe('UsersService', () => {
  let service: UsersService;
  let repo: {
    findOne: jest.Mock;
    findAndCount: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    softDelete: jest.Mock;
    remove: jest.Mock;
    merge: jest.Mock;
  };
  let cacheManager: { get: jest.Mock; set: jest.Mock; del: jest.Mock };
  let i18n: { translate: jest.Mock };

  const baseUser: User = {
    id: 'user-1',
    name: 'João',
    email: 'joao@example.com',
    password: 'hashed-password',
    provider: UserProvider.LOCAL,
    providerId: null,
    avatarUrl: null,
    username: null,
    isProfilePublic: true,
    emailVerified: false,
    isActive: true,
    role: UserRole.USER,
    plan: UserPlan.FREE,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    repo = {
      findOne: jest.fn(),
      findAndCount: jest.fn(),
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(async (data) => Promise.resolve(data)),
      softDelete: jest.fn().mockResolvedValue(undefined),
      remove: jest.fn().mockResolvedValue(undefined),
      merge: jest.fn((target, src) => ({ ...target, ...src })),
    };
    cacheManager = {
      get: jest.fn().mockResolvedValue(undefined),
      set: jest.fn().mockResolvedValue(undefined),
      del: jest.fn().mockResolvedValue(undefined),
    };
    i18n = {
      translate: jest.fn((key: string) => key),
    };

    service = new UsersService(
      repo as unknown as Repository<User>,
      i18n as unknown as I18nService,
      cacheManager as unknown as Cache,
    );
  });

  it('normalizes email and invalidates users:all on create', async () => {
    repo.findOne.mockResolvedValue(null);
    repo.save.mockResolvedValue({ ...baseUser, email: 'joao@example.com' });

    await service.create({
      name: 'João',
      email: '  JOAO@Example.COM  ',
      password: 'Password123!',
    });

    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'joao@example.com' }),
    );
    expect(cacheManager.del).toHaveBeenCalledWith(CACHE_KEYS.USERS_ALL);
  });

  it('throws ConflictException when creating duplicate email', async () => {
    repo.findOne.mockResolvedValue(baseUser);
    await expect(
      service.create({
        name: 'João',
        email: 'joao@example.com',
        password: 'Password123!',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('returns paginated users in findAll', async () => {
    repo.findAndCount.mockResolvedValue([[baseUser], 25]);
    const result = await service.findAll({ page: 2, limit: 10 });

    expect(repo.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 10, take: 10 }),
    );
    expect(result.meta).toEqual({
      total: 25,
      page: 2,
      limit: 10,
      totalPages: 3,
    });
  });

  it('caches findOne with TTL in milliseconds', async () => {
    repo.findOne.mockResolvedValue(baseUser);
    const result = await service.findOne(baseUser.id);

    expect(result.id).toBe(baseUser.id);
    expect(cacheManager.set).toHaveBeenCalledWith(
      CACHE_KEYS.USER_BY_ID(baseUser.id),
      baseUser,
      CACHE_TTL_MS.USER_DETAIL,
    );
  });

  it('throws NotFoundException when user does not exist', async () => {
    repo.findOne.mockResolvedValue(null);
    await expect(service.findOne('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('invalidates user AND plan caches after changePlan', async () => {
    repo.findOne.mockResolvedValue(baseUser);

    await service.changePlan(baseUser.id, UserPlan.PRO);

    expect(cacheManager.del).toHaveBeenCalledWith(
      CACHE_KEYS.USER_BY_ID(baseUser.id),
    );
    expect(cacheManager.del).toHaveBeenCalledWith(CACHE_KEYS.USERS_ALL);
    expect(cacheManager.del).toHaveBeenCalledWith(
      CACHE_KEYS.USER_PLAN(baseUser.id),
    );
    expect(cacheManager.del).toHaveBeenCalledWith(
      CACHE_KEYS.USER_UPGRADE_OPTIONS(baseUser.id),
    );
  });

  it('checks actingUserRole (not target user role) in upgradeToEnterprise', async () => {
    await expect(
      service.upgradeToEnterprise(baseUser.id, UserRole.USER),
    ).rejects.toBeInstanceOf(BadRequestException);

    repo.findOne.mockResolvedValue(baseUser);
    const upgraded = await service.upgradeToEnterprise(
      baseUser.id,
      UserRole.ADMIN,
    );
    expect(upgraded.plan).toBe(UserPlan.ENTERPRISE);
  });

  it('does not mutate cached user object on update failure', async () => {
    const cachedUser = { ...baseUser };
    repo.findOne.mockResolvedValue(cachedUser);
    repo.save.mockRejectedValueOnce(new Error('DB write failed'));

    await expect(
      service.update(baseUser.id, { name: 'Updated Name' }),
    ).rejects.toThrow('DB write failed');

    expect(cachedUser.name).toBe('João');
    expect(cacheManager.del).not.toHaveBeenCalled();
  });

  it('forwards actorId to AuditService on changePlan', async () => {
    const auditMock = { log: jest.fn().mockResolvedValue(undefined) };
    const serviceWithAudit = new UsersService(
      repo as unknown as Repository<User>,
      i18n as unknown as I18nService,
      cacheManager as unknown as Cache,
      auditMock as never,
    );
    repo.findOne.mockResolvedValue(baseUser);

    await serviceWithAudit.changePlan(
      baseUser.id,
      UserPlan.PRO,
      'pt-br',
      'admin-99',
    );

    expect(auditMock.log).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'admin-99',
        action: 'users.plan_changed',
        resourceId: baseUser.id,
      }),
    );
  });
});
