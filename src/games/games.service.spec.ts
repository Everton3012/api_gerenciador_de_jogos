import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Cache } from 'cache-manager';
import { I18nService } from 'nestjs-i18n';
import type { Repository } from 'typeorm';
import { GamesService } from './games.service';
import type { Game } from './entities/game.entity';
import type { User } from '../users/entities/user.entity';
import { GameCategory, ScoringType } from './enums';
import { RuleType } from '../common/dto/structured-rule.dto';
import { UserPlan, UserProvider, UserRole } from '../users/enums';
import { CACHE_KEYS, CACHE_TTL_MS } from '../common/constants/cache.constants';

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

describe('GamesService', () => {
  let service: GamesService;
  let repo: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    softDelete: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let cacheManager: { get: jest.Mock; set: jest.Mock; del: jest.Mock };
  let i18n: { translate: jest.Mock };

  const owner = makeUser('u1');
  const other = makeUser('u2');
  const admin = makeUser('admin', UserRole.ADMIN);

  const baseGame: Game = {
    id: 'game-1',
    name: 'Beach Tennis',
    slug: 'beach-tennis',
    description: 'Duplas na areia',
    category: GameCategory.SPORT,
    scoringType: ScoringType.SETS,
    minPlayers: 2,
    maxPlayers: 4,
    minTeams: 2,
    maxTeams: 2,
    allowDraw: false,
    rules: [
      {
        type: RuleType.NUMBER,
        name: 'Sets para vencer',
        rule: 2,
        unit: 'sets',
      },
    ],
    isActive: true,
    createdBy: owner,
    createdById: owner.id,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    repo = {
      findOne: jest.fn(),
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(async (data) => ({ id: 'game-1', ...data })),
      softDelete: jest.fn().mockResolvedValue(undefined),
      createQueryBuilder: jest.fn(),
    };
    cacheManager = {
      get: jest.fn().mockResolvedValue(undefined),
      set: jest.fn().mockResolvedValue(undefined),
      del: jest.fn().mockResolvedValue(undefined),
    };
    i18n = {
      translate: jest.fn((key: string) => key),
    };

    service = new GamesService(
      repo as unknown as Repository<Game>,
      i18n as unknown as I18nService,
      cacheManager as unknown as Cache,
    );
  });

  it('generates normalized slug and creates game', async () => {
    repo.findOne.mockResolvedValue(null);

    const created = await service.create(
      {
        name: 'Vôlei de Praia!',
        category: GameCategory.SPORT,
        scoringType: ScoringType.SETS,
        minPlayers: 2,
        maxPlayers: 4,
      },
      owner,
    );

    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        slug: 'volei-de-praia',
        createdById: owner.id,
      }),
    );
    expect(created.slug).toBe('volei-de-praia');
  });

  it('rejects duplicate slug on create', async () => {
    repo.findOne.mockResolvedValue(baseGame);

    await expect(
      service.create(
        {
          name: 'Beach Tennis',
          category: GameCategory.SPORT,
          scoringType: ScoringType.SETS,
        },
        owner,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects invalid min/max player and team ranges', async () => {
    await expect(
      service.create(
        {
          name: 'Invalid Players',
          category: GameCategory.OTHER,
          scoringType: ScoringType.POINTS,
          minPlayers: 6,
          maxPlayers: 4,
        },
        owner,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.create(
        {
          name: 'Invalid Teams',
          category: GameCategory.OTHER,
          scoringType: ScoringType.POINTS,
          minTeams: 4,
          maxTeams: 2,
        },
        owner,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('caches findOne with millisecond TTL and throws when missing', async () => {
    repo.findOne.mockResolvedValueOnce(baseGame);
    const game = await service.findOne(baseGame.id);

    expect(game.id).toBe(baseGame.id);
    expect(cacheManager.set).toHaveBeenCalledWith(
      CACHE_KEYS.GAME_BY_ID(baseGame.id),
      baseGame,
      CACHE_TTL_MS.GAMES_DETAIL,
    );

    repo.findOne.mockResolvedValueOnce(null);
    await expect(service.findOne('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('allows owner to update and invalidates cache, blocks other user and system game edits', async () => {
    repo.findOne.mockResolvedValue(baseGame);

    await expect(
      service.update(baseGame.id, { name: 'Hack' }, other),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const systemGame = { ...baseGame, createdById: null };
    repo.findOne.mockResolvedValueOnce(systemGame);
    await expect(
      service.update(baseGame.id, { name: 'Hack' }, owner),
    ).rejects.toBeInstanceOf(ForbiddenException);

    repo.findOne.mockResolvedValueOnce(systemGame);
    await service.update(baseGame.id, { name: 'Admin Edit' }, admin);
    expect(cacheManager.del).toHaveBeenCalledWith(
      CACHE_KEYS.GAME_BY_ID(baseGame.id),
    );
  });

  it('soft-deletes game and invalidates cache', async () => {
    repo.findOne.mockResolvedValue(baseGame);

    await service.remove(baseGame.id, owner);

    expect(repo.softDelete).toHaveBeenCalledWith(baseGame.id);
    expect(cacheManager.del).toHaveBeenCalledWith(
      CACHE_KEYS.GAME_BY_ID(baseGame.id),
    );
  });

  it('returns supported structured rule types and normalizes legacy JSON rules on read', async () => {
    const types = service.getRuleTypes();
    expect(types.map((t) => t.type)).toEqual([
      RuleType.NUMBER,
      RuleType.TEXT,
      RuleType.BOOLEAN,
      RuleType.LIST,
    ]);

    repo.findOne.mockResolvedValueOnce({
      ...baseGame,
      rules: { pointsToWin: 12 } as unknown as Game['rules'],
    });
    const loaded = await service.findOne(baseGame.id);
    expect(loaded.rules).toEqual([
      { type: RuleType.NUMBER, name: 'pointsToWin', rule: 12 },
    ]);
  });
});
