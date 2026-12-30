import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { I18nService } from 'nestjs-i18n';
import type { Repository } from 'typeorm';
import type { GamesService } from '../games/games.service';
import type { User } from '../users/entities/user.entity';
import { UserPlan, UserProvider, UserRole } from '../users/enums';
import { CollectionsService } from './collections.service';
import type { CollectionItem } from './entities/collection-item.entity';
import type { Collection } from './entities/collection.entity';

function makeUser(id: string): User {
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
    role: UserRole.USER,
    plan: UserPlan.FREE,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe('CollectionsService', () => {
  let service: CollectionsService;
  let collectionsRepo: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    remove: jest.Mock;
    findAndCount: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let itemsRepo: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    remove: jest.Mock;
  };
  let gamesService: { findOne: jest.Mock };
  let qb: {
    leftJoin: jest.Mock;
    addSelect: jest.Mock;
    leftJoinAndSelect: jest.Mock;
    loadRelationCountAndMap: jest.Mock;
    where: jest.Mock;
    orderBy: jest.Mock;
    addOrderBy: jest.Mock;
    skip: jest.Mock;
    take: jest.Mock;
    getOne: jest.Mock;
    getManyAndCount: jest.Mock;
  };

  beforeEach(() => {
    qb = {
      leftJoin: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      loadRelationCountAndMap: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getOne: jest.fn(),
      getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
    };

    collectionsRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((d) => ({ ...d })),
      save: jest.fn(async (d) => ({ id: 'col-1', ...d })),
      remove: jest.fn().mockResolvedValue(undefined),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
      createQueryBuilder: jest.fn(() => qb),
    };
    itemsRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((d) => ({ ...d })),
      save: jest.fn(async (d) => ({ id: 'item-1', ...d })),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    gamesService = {
      findOne: jest.fn().mockResolvedValue({ id: 'g-1', name: 'FIFA' }),
    };

    service = new CollectionsService(
      collectionsRepo as unknown as Repository<Collection>,
      itemsRepo as unknown as Repository<CollectionItem>,
      gamesService as unknown as GamesService,
      { translate: (k: string) => k } as unknown as I18nService,
    );
  });

  it('auto-generates slug and blocks duplicate slug for same user', async () => {
    qb.getOne.mockResolvedValueOnce({
      id: 'col-1',
      slug: 'co-op-de-sexta',
      userId: 'u1',
      isPublic: true,
    });
    const created = await service.create(
      { name: 'Co-op de Sexta', isPublic: true },
      makeUser('u1'),
    );
    expect(created.slug).toBe('co-op-de-sexta');

    collectionsRepo.findOne.mockResolvedValueOnce({ id: 'existing' });
    await expect(
      service.create({ name: 'Co-op de Sexta' }, makeUser('u1')),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('hides private collections from non-owners', async () => {
    qb.getOne.mockResolvedValueOnce({
      id: 'col-priv',
      userId: 'u1',
      isPublic: false,
    });
    await expect(
      service.findOne('col-priv', makeUser('u2')),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
