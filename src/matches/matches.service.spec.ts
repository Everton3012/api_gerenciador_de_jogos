import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { Cache } from 'cache-manager';
import { I18nService } from 'nestjs-i18n';
import type { DataSource, Repository } from 'typeorm';
import { MatchesService } from './matches.service';
import type { Match } from './entities/match.entity';
import type { Team } from './entities/team.entity';
import type { User } from '../users/entities/user.entity';
import type { PlansService } from '../plans/plans.service';
import type { GamesService } from '../games/games.service';
import { MatchStatus, TeamFormationMode } from './enums';
import { UserPlan, UserProvider, UserRole } from '../users/enums';
import { GameCategory, ScoringType } from '../games/enums';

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

describe('MatchesService', () => {
  let service: MatchesService;
  let matchesRepo: {
    create: jest.Mock;
    save: jest.Mock;
    findAndCount: jest.Mock;
    findOne: jest.Mock;
    remove: jest.Mock;
  };
  let teamsRepo: Record<string, jest.Mock>;
  let usersRepo: { findBy: jest.Mock };
  let plansService: {
    countMatchesThisMonth: jest.Mock;
    validateMatchCreation: jest.Mock;
  };
  let gamesService: { findOne: jest.Mock };
  let manager: {
    findOne: jest.Mock;
    count: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let dataSource: { transaction: jest.Mock };
  let cacheManager: { get: jest.Mock; set: jest.Mock; del: jest.Mock };
  let i18n: { translate: jest.Mock };

  const owner = makeUser('u1');
  const otherUser = makeUser('u2');
  const admin = makeUser('admin', UserRole.ADMIN);

  const defaultGame = {
    id: 'game-uuid-1',
    name: 'Futebol Society',
    category: GameCategory.SPORT,
    scoringType: ScoringType.GOALS,
    minPlayers: 2,
    maxPlayers: 10,
    minTeams: 2,
    maxTeams: 4,
    allowDraw: true,
  };

  beforeEach(() => {
    matchesRepo = {
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(async (data) =>
        Promise.resolve({ id: data.id ?? 'match-1', ...data }),
      ),
      findAndCount: jest.fn(),
      findOne: jest.fn(),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    teamsRepo = {};
    usersRepo = { findBy: jest.fn() };
    plansService = {
      countMatchesThisMonth: jest.fn().mockResolvedValue(0),
      validateMatchCreation: jest.fn().mockResolvedValue(undefined),
    };
    gamesService = {
      findOne: jest.fn().mockResolvedValue(defaultGame),
    };
    manager = {
      findOne: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn((_entity, data) => ({ ...data })),
      save: jest.fn(async (_entity, data) => {
        if (Array.isArray(data)) {
          return Promise.resolve(
            data.map((item) => ({
              id: item.id ?? `id-${Math.random()}`,
              ...item,
            })),
          );
        }
        return Promise.resolve({
          id: data.id ?? `id-${Math.random()}`,
          ...data,
        });
      }),
    };
    dataSource = {
      transaction: jest.fn(async (cb) => cb(manager)),
    };
    cacheManager = {
      get: jest.fn().mockResolvedValue(undefined),
      set: jest.fn().mockResolvedValue(undefined),
      del: jest.fn().mockResolvedValue(undefined),
    };
    i18n = {
      translate: jest.fn((key: string) => key),
    };

    service = new MatchesService(
      matchesRepo as unknown as Repository<Match>,
      teamsRepo as unknown as Repository<Team>,
      usersRepo as unknown as Repository<User>,
      plansService as unknown as PlansService,
      gamesService as unknown as GamesService,
      dataSource as unknown as DataSource,
      i18n as unknown as I18nService,
      cacheManager as unknown as Cache,
    );
  });

  it('rejects match creation when players < teamCount', async () => {
    await expect(
      service.create(
        {
          gameId: defaultGame.id,
          teamFormationMode: TeamFormationMode.RANDOM,
          teamCount: 3,
          players: ['u1', 'u2'],
        },
        owner,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects match creation violating game min/max player or team rules', async () => {
    gamesService.findOne.mockResolvedValue({
      ...defaultGame,
      minPlayers: 4,
      maxPlayers: 6,
      minTeams: 2,
      maxTeams: 2,
    });

    await expect(
      service.create(
        {
          gameId: defaultGame.id,
          teamFormationMode: TeamFormationMode.MANUAL,
          teamCount: 3,
          players: ['u1', 'u2', 'u3', 'u4'],
        },
        owner,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.create(
        {
          gameId: defaultGame.id,
          teamFormationMode: TeamFormationMode.MANUAL,
          teamCount: 2,
          players: ['u1', 'u2'],
        },
        owner,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('validates plan match limit before creating match', async () => {
    usersRepo.findBy.mockResolvedValue([owner, otherUser]);
    plansService.countMatchesThisMonth.mockResolvedValue(10);
    plansService.validateMatchCreation.mockRejectedValueOnce(
      new ForbiddenException('plans.MATCH_LIMIT_REACHED'),
    );

    await expect(
      service.create(
        {
          gameId: defaultGame.id,
          teamFormationMode: TeamFormationMode.MANUAL,
          teamCount: 2,
          players: ['u1', 'u2'],
        },
        owner,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('blocks non-owner non-admin from updating a match', async () => {
    matchesRepo.findOne.mockResolvedValue({
      id: 'm1',
      createdById: owner.id,
      status: MatchStatus.WAITING_TEAMS,
    });

    await expect(
      service.update('m1', { status: MatchStatus.FINISHED }, otherUser),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects invalid status transitions (e.g. finished -> in_progress)', async () => {
    matchesRepo.findOne.mockResolvedValue({
      id: 'm1',
      createdById: owner.id,
      status: MatchStatus.FINISHED,
    });

    await expect(
      service.update('m1', { status: MatchStatus.IN_PROGRESS }, admin),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates manual teams inside a transaction without password fields', async () => {
    const p1 = makeUser('u1');
    const p2 = makeUser('u2');
    manager.findOne.mockResolvedValue({
      id: 'm1',
      createdById: owner.id,
      teamFormationMode: TeamFormationMode.MANUAL,
      teamCount: 2,
      status: MatchStatus.WAITING_TEAMS,
      players: [p1, p2],
    });

    const teams = await service.createTeamsManual(
      'm1',
      {
        teams: [
          { name: 'Alpha', players: ['u1'] },
          { name: 'Beta', players: ['u2'] },
        ],
      },
      owner,
    );

    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(teams).toHaveLength(2);
    expect(teams[0].players[0].password).toBeNull();
    expect(manager.save).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: MatchStatus.IN_PROGRESS }),
    );
  });

  it('balances random teams via round-robin (5 players into 3 teams => 2, 2, 1)', async () => {
    const players = ['p1', 'p2', 'p3', 'p4', 'p5'].map((id) => makeUser(id));
    manager.findOne.mockResolvedValue({
      id: 'm2',
      createdById: owner.id,
      teamFormationMode: TeamFormationMode.RANDOM,
      teamCount: 3,
      status: MatchStatus.WAITING_TEAMS,
      players,
    });

    const teams = await service.createTeamsRandom('m2', owner, 'fixed-seed');
    expect(teams.map((t) => t.players.length)).toEqual([2, 2, 1]);

    manager.findOne.mockResolvedValue({
      id: 'm2',
      createdById: owner.id,
      teamFormationMode: TeamFormationMode.RANDOM,
      teamCount: 3,
      status: MatchStatus.WAITING_TEAMS,
      players,
    });
    const teamsAgain = await service.createTeamsRandom(
      'm2',
      owner,
      'fixed-seed',
    );
    expect(teamsAgain.map((t) => t.players.map((p) => p.id))).toEqual(
      teams.map((t) => t.players.map((p) => p.id)),
    );
  });

  it('records match result winner and enforces game allowDraw rule', async () => {
    const teamA = { id: 'team-a', name: 'Time A', score: null, players: [] };
    const teamB = { id: 'team-b', name: 'Time B', score: null, players: [] };

    const match = {
      id: 'm-res',
      createdById: owner.id,
      status: MatchStatus.IN_PROGRESS,
      game: { ...defaultGame, allowDraw: false },
      teams: [teamA, teamB],
      winnerTeamId: null,
      isDraw: false,
      finishedAt: null,
    };

    manager.findOne.mockResolvedValue(match);

    await expect(
      service.recordResult(
        'm-res',
        {
          scores: [
            { teamId: 'team-a', score: 2 },
            { teamId: 'team-b', score: 2 },
          ],
        },
        owner,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    matchesRepo.findOne.mockResolvedValue({
      ...match,
      status: MatchStatus.FINISHED,
      winnerTeamId: 'team-a',
    });

    const result = await service.recordResult(
      'm-res',
      {
        scores: [
          { teamId: 'team-a', score: 3 },
          { teamId: 'team-b', score: 1 },
        ],
      },
      owner,
    );

    expect(match.winnerTeamId).toBe('team-a');
    expect(match.isDraw).toBe(false);
    expect(match.status).toBe(MatchStatus.FINISHED);
    expect(result.winnerTeamId).toBe('team-a');
  });

  it('rejects createTeamsRandom when mode is manual', async () => {
    manager.findOne.mockResolvedValue({
      id: 'm3',
      createdById: owner.id,
      teamFormationMode: TeamFormationMode.MANUAL,
      teamCount: 2,
      status: MatchStatus.WAITING_TEAMS,
      players: [owner, otherUser],
    });

    await expect(service.createTeamsRandom('m3', owner)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
