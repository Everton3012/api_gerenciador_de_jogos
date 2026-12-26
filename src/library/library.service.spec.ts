import { ConflictException, NotFoundException } from '@nestjs/common';
import { I18nService } from 'nestjs-i18n';
import type { Repository } from 'typeorm';
import { LibraryService } from './library.service';
import type { UserGame } from './entities/user-game.entity';
import type { GamesService } from '../games/games.service';
import type { User } from '../users/entities/user.entity';
import { LibraryStatus } from './enums/library-status.enum';
import { UserPlan, UserProvider, UserRole } from '../users/enums';

function makeUser(id: string): User {
  return {
    id,
    name: `User ${id}`,
    email: `${id}@example.com`,
    password: null,
    provider: UserProvider.LOCAL,
    providerId: null,
    avatarUrl: null,
    emailVerified: true,
    isActive: true,
    role: UserRole.USER,
    plan: UserPlan.FREE,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe('LibraryService', () => {
  let service: LibraryService;
  let repo: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    remove: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let gamesService: { findOne: jest.Mock };
  let i18n: { translate: jest.Mock };

  const userA = makeUser('user-a');
  const userB = makeUser('user-b');
  const game = { id: 'game-1', name: 'Valorant' };

  beforeEach(() => {
    repo = {
      findOne: jest.fn(),
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(async (data) => ({ id: data.id ?? 'entry-1', ...data })),
      remove: jest.fn().mockResolvedValue(undefined),
      createQueryBuilder: jest.fn(),
    };
    gamesService = {
      findOne: jest.fn().mockResolvedValue(game),
    };
    i18n = {
      translate: jest.fn((key: string) => key),
    };

    service = new LibraryService(
      repo as unknown as Repository<UserGame>,
      gamesService as unknown as GamesService,
      i18n as unknown as I18nService,
    );
  });

  it('adds a game to user library and sets startedAt/completedAt when completed', async () => {
    repo.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: 'entry-1',
      userId: userA.id,
      gameId: game.id,
      status: LibraryStatus.COMPLETED,
      progressPercent: 100,
    });

    const result = await service.add(
      { gameId: game.id, status: LibraryStatus.COMPLETED, personalRating: 5 },
      userA,
    );

    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: userA.id,
        gameId: game.id,
        progressPercent: 100,
        startedAt: expect.any(Date),
        completedAt: expect.any(Date),
      }),
    );
    expect(result.status).toBe(LibraryStatus.COMPLETED);
  });

  it('rejects duplicate game in same user library with ConflictException', async () => {
    repo.findOne.mockResolvedValueOnce({ id: 'existing' });

    await expect(
      service.add({ gameId: game.id }, userA),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('isolates library items strictly by userId (User B cannot access User A entry)', async () => {
    repo.findOne.mockImplementation(async ({ where }) => {
      if (where.id === 'entry-1' && where.userId === userA.id) {
        return { id: 'entry-1', userId: userA.id, gameId: game.id };
      }
      return null;
    });

    await expect(service.findOne('entry-1', userA)).resolves.toMatchObject({
      id: 'entry-1',
    });
    await expect(service.findOne('entry-1', userB)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      service.update('entry-1', { isFavorite: true }, userB),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.remove('entry-1', userB)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('auto-populates completedAt and progressPercent=100 on transition to completed', async () => {
    const existing = {
      id: 'entry-1',
      userId: userA.id,
      gameId: game.id,
      status: LibraryStatus.PLAYING,
      platform: 'PC',
      personalRating: null,
      playtimeMinutes: 60,
      progressPercent: 40,
      isFavorite: false,
      notes: null,
      startedAt: new Date('2026-01-01'),
      completedAt: null,
    };
    repo.findOne.mockResolvedValueOnce(existing).mockResolvedValueOnce({
      ...existing,
      status: LibraryStatus.COMPLETED,
      progressPercent: 100,
    });

    await service.update(
      'entry-1',
      { status: LibraryStatus.COMPLETED, personalRating: 5 },
      userA,
    );

    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        status: LibraryStatus.COMPLETED,
        progressPercent: 100,
        completedAt: expect.any(Date),
      }),
    );
  });
});
