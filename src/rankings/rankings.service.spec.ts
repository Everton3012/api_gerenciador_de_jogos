import type { Cache } from 'cache-manager';
import type { DataSource } from 'typeorm';
import { TournamentMatch } from '../tournaments/entities/tournament-match.entity';
import { User } from '../users/entities/user.entity';
import { RankingsService } from './rankings.service';

describe('RankingsService', () => {
  it('aggregates tournament match wins/draws/points and orders leaderboard', async () => {
    const qb = {
      innerJoin: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([
        {
          participantAId: 'p1',
          participantBId: 'p2',
          winnerId: 'p1',
          isDraw: false,
          participantA: { userId: 'u1' },
          participantB: { userId: 'u2' },
        },
        {
          participantAId: 'p1',
          participantBId: 'p2',
          winnerId: null,
          isDraw: true,
          participantA: { userId: 'u1' },
          participantB: { userId: 'u2' },
        },
      ]),
    };

    const userRepo = {
      find: jest.fn().mockResolvedValue([
        { id: 'u1', name: 'Alice', username: 'alice', avatarUrl: null },
        { id: 'u2', name: 'Bob', username: 'bob', avatarUrl: null },
      ]),
    };

    const dataSource = {
      getRepository: jest.fn((entity) => {
        if (entity === TournamentMatch) return { createQueryBuilder: () => qb };
        if (entity === User) return userRepo;
        return {};
      }),
    };

    const cacheManager = {
      get: jest.fn().mockResolvedValue(undefined),
      set: jest.fn().mockResolvedValue(undefined),
    };

    const service = new RankingsService(
      dataSource as unknown as DataSource,
      cacheManager as unknown as Cache,
    );

    const result = await service.getRankings({ limit: 10 });

    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      position: 1,
      userId: 'u1',
      points: 4,
      wins: 1,
      draws: 1,
      winRatePercent: 50,
    });
    expect(result[1]).toMatchObject({
      position: 2,
      userId: 'u2',
      points: 1,
      draws: 1,
      losses: 1,
      winRatePercent: 0,
    });
  });
});
