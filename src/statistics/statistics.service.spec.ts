import { ForbiddenException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import { StatisticsService } from './statistics.service';
import type { UserGame } from '../library/entities/user-game.entity';
import { LibraryStatus } from '../library/enums/library-status.enum';
import type { Match } from '../matches/entities/match.entity';
import { MatchStatus } from '../matches/enums';
import type { Tournament } from '../tournaments/entities/tournament.entity';
import type { TournamentParticipant } from '../tournaments/entities/tournament-participant.entity';
import type { PlansService } from '../plans/plans.service';
import type { User } from '../users/entities/user.entity';
import { UserPlan, UserProvider, UserRole } from '../users/enums';
import { GameCategory } from '../games/enums';

describe('StatisticsService', () => {
  let service: StatisticsService;
  let userGamesRepo: { find: jest.Mock };
  let matchesRepo: { count: jest.Mock; createQueryBuilder: jest.Mock };
  let tournamentsRepo: { count: jest.Mock };
  let participantsRepo: { count: jest.Mock };
  let plansService: {
    countMatchesThisMonth: jest.Mock;
    countTournamentsThisMonth: jest.Mock;
    validateFeatureAccess: jest.Mock;
  };

  const user: User = {
    id: 'user-1',
    name: 'Player One',
    email: 'p1@example.com',
    password: null,
    provider: UserProvider.LOCAL,
    providerId: null,
    avatarUrl: null,
    username: null,
    isProfilePublic: true,
    emailVerified: true,
    isActive: true,
    role: UserRole.USER,
    plan: UserPlan.PRO,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const sampleMatches = [
    {
      id: 'm1',
      status: MatchStatus.FINISHED,
      isDraw: false,
      winnerTeamId: 't1',
      game: { id: 'g1', name: 'Valorant', category: GameCategory.ESPORT },
      teams: [
        { id: 't1', players: [{ id: 'user-1' }] },
        { id: 't2', players: [{ id: 'user-2' }] },
      ],
    },
    {
      id: 'm2',
      status: MatchStatus.FINISHED,
      isDraw: true,
      winnerTeamId: null,
      game: { id: 'g2', name: 'Xadrez', category: GameCategory.BOARD },
      teams: [
        { id: 't3', players: [{ id: 'user-1' }] },
        { id: 't4', players: [{ id: 'user-2' }] },
      ],
    },
  ];

  beforeEach(() => {
    const qb = {
      innerJoin: jest.fn().mockReturnThis(),
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue(sampleMatches),
    };

    userGamesRepo = {
      find: jest.fn().mockResolvedValue([
        {
          id: 'ug1',
          status: LibraryStatus.PLAYING,
          isFavorite: true,
          playtimeMinutes: 180,
          personalRating: 5,
          game: { id: 'g1', name: 'Valorant', category: GameCategory.ESPORT },
        },
        {
          id: 'ug2',
          status: LibraryStatus.BACKLOG,
          isFavorite: false,
          playtimeMinutes: 0,
          personalRating: 3,
          game: { id: 'g2', name: 'Xadrez', category: GameCategory.BOARD },
        },
      ]),
    };
    matchesRepo = {
      count: jest.fn().mockResolvedValue(2),
      createQueryBuilder: jest.fn().mockReturnValue(qb),
    };
    tournamentsRepo = { count: jest.fn().mockResolvedValue(1) };
    participantsRepo = { count: jest.fn().mockResolvedValue(3) };
    plansService = {
      countMatchesThisMonth: jest.fn().mockResolvedValue(2),
      countTournamentsThisMonth: jest.fn().mockResolvedValue(1),
      validateFeatureAccess: jest.fn().mockResolvedValue(undefined),
    };

    service = new StatisticsService(
      userGamesRepo as unknown as Repository<UserGame>,
      matchesRepo as unknown as Repository<Match>,
      tournamentsRepo as unknown as Repository<Tournament>,
      participantsRepo as unknown as Repository<TournamentParticipant>,
      plansService as unknown as PlansService,
    );
  });

  it('computes overview statistics across library, matches, tournaments, and plan usage', async () => {
    const overview = await service.getMyOverview(user);

    expect(overview.library).toMatchObject({
      total: 2,
      favorites: 1,
      totalPlaytimeMinutes: 180,
      averageRating: 4,
    });
    expect(overview.matches).toEqual({
      created: 2,
      participated: 2,
      finished: 2,
      wins: 1,
      draws: 1,
      losses: 0,
      winRate: 50,
    });
    expect(overview.tournaments).toEqual({ created: 1, participated: 3 });
    expect(overview.planUsage).toEqual({
      matchesThisMonth: 2,
      tournamentsThisMonth: 1,
    });
  });

  it('blocks advanced stats when plan lacks advancedStats feature', async () => {
    plansService.validateFeatureAccess.mockRejectedValueOnce(
      new ForbiddenException('plans.FEATURE_NOT_AVAILABLE'),
    );

    await expect(service.getMyAdvancedStats(user)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(plansService.validateFeatureAccess).toHaveBeenCalledWith(
      user.id,
      'advancedStats',
      undefined,
    );
  });

  it('returns per-category and per-game breakdown for Pro/Enterprise users', async () => {
    const advanced = await service.getMyAdvancedStats(user);

    expect(advanced.byCategory).toEqual({ esport: 1, board: 1 });
    expect(advanced.byGame).toHaveLength(2);
    expect(advanced.byGame[0]).toMatchObject({
      gameId: 'g1',
      wins: 1,
      winRate: 100,
      playtimeMinutes: 180,
    });
  });
});
