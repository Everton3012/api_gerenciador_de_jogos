import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { Cache } from 'cache-manager';
import { I18nService } from 'nestjs-i18n';
import type { DataSource, Repository } from 'typeorm';
import { TournamentsService } from './tournaments.service';
import type { Tournament } from './entities/tournament.entity';
import type { TournamentParticipant } from './entities/tournament-participant.entity';
import type { TournamentMatch } from './entities/tournament-match.entity';
import type { GamesService } from '../games/games.service';
import type { PlansService } from '../plans/plans.service';
import type { User } from '../users/entities/user.entity';
import {
  ParticipantPaymentStatus,
  TournamentFormat,
  TournamentMatchStatus,
  TournamentStatus,
} from './enums';
import type { MercadoPagoProvider } from '../billing/providers/mercado-pago.provider';
import { RuleType } from '../common/dto/structured-rule.dto';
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

describe('TournamentsService', () => {
  let service: TournamentsService;
  let tournamentsRepo: {
    create: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
    remove: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let participantsRepo: {
    create: jest.Mock;
    save: jest.Mock;
    remove: jest.Mock;
  };
  let matchesRepo: Record<string, jest.Mock>;
  let gamesService: { findOne: jest.Mock };
  let plansService: {
    countTournamentsThisMonth: jest.Mock;
    validateTournamentCreation: jest.Mock;
    validateFeatureAccess: jest.Mock;
    getUserPlan: jest.Mock;
  };
  let manager: {
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
  };
  let dataSource: { transaction: jest.Mock };
  let cacheManager: { get: jest.Mock; set: jest.Mock; del: jest.Mock };
  let i18n: { translate: jest.Mock };

  const owner = makeUser('u1');
  const game = {
    id: 'game-1',
    name: 'Futebol Society',
    category: GameCategory.SPORT,
    scoringType: ScoringType.GOALS,
    allowDraw: true,
  };

  beforeEach(() => {
    tournamentsRepo = {
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(async (data) => ({ id: data.id ?? 't1', ...data })),
      findOne: jest.fn(),
      remove: jest.fn().mockResolvedValue(undefined),
      createQueryBuilder: jest.fn(),
    };
    participantsRepo = {
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(async (data) => ({ id: data.id ?? 'p1', ...data })),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    matchesRepo = {};
    gamesService = {
      findOne: jest.fn().mockResolvedValue(game),
    };
    plansService = {
      countTournamentsThisMonth: jest.fn().mockResolvedValue(0),
      validateTournamentCreation: jest.fn().mockResolvedValue(undefined),
      validateFeatureAccess: jest.fn().mockResolvedValue(undefined),
      getUserPlan: jest.fn().mockResolvedValue({ id: 'free' }),
    };
    manager = {
      findOne: jest.fn(),
      create: jest.fn((_entity, data) => ({ ...data })),
      save: jest.fn(async (_entity, data) => {
        if (Array.isArray(data)) {
          return data.map((item) => ({
            id: item.id ?? `m-${Math.random().toString(36).slice(2, 8)}`,
            ...item,
          }));
        }
        return {
          id: data.id ?? `m-${Math.random().toString(36).slice(2, 8)}`,
          ...data,
        };
      }),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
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

    service = new TournamentsService(
      tournamentsRepo as unknown as Repository<Tournament>,
      participantsRepo as unknown as Repository<TournamentParticipant>,
      matchesRepo as unknown as Repository<TournamentMatch>,
      gamesService as unknown as GamesService,
      plansService as unknown as PlansService,
      dataSource as unknown as DataSource,
      i18n as unknown as I18nService,
      cacheManager as unknown as Cache,
    );
  });

  it('validates plan limit and knockoutMode feature when creating knockout tournament', async () => {
    plansService.validateFeatureAccess.mockRejectedValueOnce(
      new ForbiddenException('plans.FEATURE_NOT_AVAILABLE'),
    );

    await expect(
      service.create(
        {
          name: 'Copa Mata-Mata',
          gameId: game.id,
          format: TournamentFormat.KNOCKOUT,
        },
        owner,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    expect(plansService.validateTournamentCreation).toHaveBeenCalledWith(
      owner.id,
      0,
      undefined,
    );
    expect(plansService.validateFeatureAccess).toHaveBeenCalledWith(
      owner.id,
      'knockoutMode',
      undefined,
    );
  });

  it('generates round-robin matches for 4 participants in league format (6 matches)', async () => {
    const participants = ['p1', 'p2', 'p3', 'p4'].map((id) => ({
      id,
      name: `Team ${id}`,
      userId: null,
      seed: null,
    }));
    const tournament = {
      id: 't1',
      name: 'Liga 4',
      format: TournamentFormat.LEAGUE,
      status: TournamentStatus.REGISTRATION_OPEN,
      createdById: owner.id,
      participants,
      matches: [],
    };
    manager.findOne.mockResolvedValue(tournament);
    tournamentsRepo.findOne.mockResolvedValue({
      ...tournament,
      status: TournamentStatus.IN_PROGRESS,
    });

    await service.start('t1', owner);

    const savedMatches = manager.save.mock.calls
      .filter(
        ([entity]) => entity !== undefined && entity.name === 'TournamentMatch',
      )
      .flatMap(([, data]) => (Array.isArray(data) ? data : [data]));
    expect(savedMatches).toHaveLength(6);
    expect(tournament.status).toBe(TournamentStatus.IN_PROGRESS);
  });

  it('creates automatic bye for odd knockout participants and advances rounds on result', async () => {
    const p1 = { id: 'p1', name: 'Alpha', userId: null, seed: 1 };
    const p2 = { id: 'p2', name: 'Beta', userId: null, seed: 2 };
    const p3 = { id: 'p3', name: 'Gamma', userId: null, seed: 3 };
    const tournament = {
      id: 't2',
      name: 'KO 3',
      format: TournamentFormat.KNOCKOUT,
      status: TournamentStatus.REGISTRATION_OPEN,
      createdById: owner.id,
      participants: [p1, p2, p3],
      matches: [],
    };
    manager.findOne.mockResolvedValue(tournament);
    tournamentsRepo.findOne.mockResolvedValue(tournament);

    await service.start('t2', owner);

    const createdMatches = manager.save.mock.calls
      .filter(([entity]) => entity.name === 'TournamentMatch')
      .flatMap(
        ([, data]) =>
          (Array.isArray(data) ? data : [data]) as TournamentMatch[],
      );

    expect(createdMatches).toHaveLength(2);
    expect(createdMatches.some((m) => m.participantBId === null)).toBe(true);
    expect(
      createdMatches.some(
        (m) =>
          m.participantBId === null &&
          m.status === TournamentMatchStatus.FINISHED &&
          m.winnerId === 'p3',
      ),
    ).toBe(true);

    // Finalizar confronto p1 x p2 deve gerar a final (round 2) entre p1 e p3
    const pendingMatch: TournamentMatch = {
      ...createdMatches.find(
        (m) => m.status === TournamentMatchStatus.PENDING,
      )!,
      id: 'match-r1',
    };
    const byeMatch: TournamentMatch = {
      ...createdMatches.find(
        (m) => m.status === TournamentMatchStatus.FINISHED,
      )!,
      id: 'match-bye',
    };

    manager.save.mockClear();
    const inProgressTournament = {
      ...tournament,
      game,
      status: TournamentStatus.IN_PROGRESS,
      matches: [pendingMatch, byeMatch],
    };
    manager.findOne.mockResolvedValue(inProgressTournament);
    tournamentsRepo.findOne.mockResolvedValue(inProgressTournament);

    const updatedTournament = await service.recordMatchResult(
      't2',
      'match-r1',
      { scoreA: 2, scoreB: 1 },
      owner,
    );

    expect(updatedTournament.id).toBe('t2');

    const nextRoundCalls = manager.save.mock.calls
      .filter(([entity]) => entity.name === 'TournamentMatch')
      .flatMap(
        ([, data]) =>
          (Array.isArray(data) ? data : [data]) as TournamentMatch[],
      );

    expect(nextRoundCalls.some((m) => m.round === 2)).toBe(true);
    const finalMatch = nextRoundCalls.find((m) => m.round === 2)!;
    expect([finalMatch.participantAId, finalMatch.participantBId]).toEqual([
      'p1',
      'p3',
    ]);
  });

  it('rejects draws in knockout tournaments', async () => {
    manager.findOne.mockResolvedValue({
      id: 't3',
      format: TournamentFormat.KNOCKOUT,
      status: TournamentStatus.IN_PROGRESS,
      createdById: owner.id,
      game,
      participants: [],
      matches: [
        {
          id: 'm1',
          round: 1,
          matchOrder: 1,
          participantAId: 'p1',
          participantBId: 'p2',
          status: TournamentMatchStatus.PENDING,
        },
      ],
    });

    await expect(
      service.recordMatchResult('t3', 'm1', { scoreA: 1, scoreB: 1 }, owner),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects recording match results when tournament is not in progress', async () => {
    manager.findOne.mockResolvedValue({
      id: 't3',
      format: TournamentFormat.LEAGUE,
      status: TournamentStatus.REGISTRATION_OPEN,
      createdById: owner.id,
      game,
      participants: [],
      matches: [],
    });

    await expect(
      service.recordMatchResult('t3', 'm1', { scoreA: 1, scoreB: 0 }, owner),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('computes league standings ordered by points, wins, and scoreDiff', async () => {
    tournamentsRepo.findOne.mockResolvedValue({
      id: 't4',
      pointsForWin: 3,
      pointsForDraw: 1,
      pointsForLoss: 0,
      participants: [
        { id: 'p1', name: 'Alpha' },
        { id: 'p2', name: 'Beta' },
        { id: 'p3', name: 'Gamma' },
      ],
      matches: [
        {
          status: TournamentMatchStatus.FINISHED,
          participantAId: 'p1',
          participantBId: 'p2',
          scoreA: 3,
          scoreB: 0,
          winnerId: 'p1',
          isDraw: false,
        },
        {
          status: TournamentMatchStatus.FINISHED,
          participantAId: 'p2',
          participantBId: 'p3',
          scoreA: 1,
          scoreB: 1,
          winnerId: null,
          isDraw: true,
        },
      ],
    });

    const standings = await service.getStandings('t4');

    expect(standings[0]).toMatchObject({
      participantId: 'p1',
      points: 3,
      wins: 1,
      scoreDiff: 3,
    });
    expect(standings[1]).toMatchObject({
      participantId: 'p3',
      points: 1,
      draws: 1,
      scoreDiff: 0,
    });
    expect(standings[2]).toMatchObject({
      participantId: 'p2',
      points: 1,
      draws: 1,
      losses: 1,
      scoreDiff: -3,
    });
  });

  it('breaks points tie using head-to-head result before scoreDiff', async () => {
    tournamentsRepo.findOne.mockResolvedValue({
      id: 't5',
      pointsForWin: 3,
      pointsForDraw: 1,
      pointsForLoss: 0,
      participants: [
        { id: 'p1', name: 'Alpha' },
        { id: 'p2', name: 'Beta' },
        { id: 'p3', name: 'Gamma' },
      ],
      matches: [
        // Alpha vence Beta no confronto direto (1x0)
        {
          status: TournamentMatchStatus.FINISHED,
          participantAId: 'p1',
          participantBId: 'p2',
          scoreA: 1,
          scoreB: 0,
          winnerId: 'p1',
          isDraw: false,
        },
        // Beta goleia Gamma (5x0), ficando com saldo melhor que Alpha (+4 vs +1)
        {
          status: TournamentMatchStatus.FINISHED,
          participantAId: 'p2',
          participantBId: 'p3',
          scoreA: 5,
          scoreB: 0,
          winnerId: 'p2',
          isDraw: false,
        },
      ],
    });

    const standings = await service.getStandings('t5');
    // Mesmo ambos com 3 pontos e Beta com saldo +4 vs +1, Alpha fica à frente pelo confronto direto
    expect(standings[0].participantId).toBe('p1');
    expect(standings[1].participantId).toBe('p2');
  });

  it('rejects tournament creation when endDate is before or equal to startDate', async () => {
    await expect(
      service.create(
        {
          name: 'Copa Datas Inválidas',
          gameId: game.id,
          startDate: '2027-02-10T18:00:00.000Z',
          endDate: '2027-02-09T18:00:00.000Z',
        },
        owner,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('generates Mercado Pago entry checkout session for pending paid participant', async () => {
    const mpMock = {
      createCheckoutSession: jest.fn().mockResolvedValue({
        externalSubscriptionId: 'mp_sbx_entry',
        checkoutUrl: 'http://localhost:3001/billing/checkout?ref=entry_abc',
        isSandbox: true,
      }),
    };

    const serviceWithMp = new TournamentsService(
      tournamentsRepo as unknown as Repository<Tournament>,
      participantsRepo as unknown as Repository<TournamentParticipant>,
      matchesRepo as unknown as Repository<TournamentMatch>,
      gamesService as unknown as GamesService,
      plansService as unknown as PlansService,
      dataSource as unknown as DataSource,
      i18n as unknown as I18nService,
      cacheManager as unknown as Cache,
      undefined,
      mpMock as unknown as MercadoPagoProvider,
    );

    const player = makeUser('player-paid');
    tournamentsRepo.findOne.mockResolvedValueOnce({
      id: 't-paid',
      name: 'Copa Premiada',
      status: TournamentStatus.REGISTRATION_OPEN,
      entryFeeCents: 2500,
      participants: [
        {
          id: 'part-1',
          userId: player.id,
          paymentStatus: ParticipantPaymentStatus.PENDING_PAYMENT,
          entryPaymentReference: 'entry_abc123',
        },
      ],
    });

    const checkout = await serviceWithMp.createEntryCheckout('t-paid', player);
    expect(checkout).toEqual({
      participantId: 'part-1',
      tournamentId: 't-paid',
      entryPaymentReference: 'entry_abc123',
      amountCents: 2500,
      currency: 'BRL',
      isSandbox: true,
      checkoutUrl: 'http://localhost:3001/billing/checkout?ref=entry_abc',
    });
    expect(mpMock.createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        itemTitle: 'Inscrição: Copa Premiada',
        externalReference: 'entry_abc123',
        amountCents: 2500,
      }),
    );
  });

  it('stores structured customRules and applies plan platformFeePercent on tournament creation', async () => {
    plansService.getUserPlan.mockResolvedValueOnce({
      id: 'basic',
      platformFeePercent: 8,
    });
    tournamentsRepo.findOne.mockResolvedValueOnce({
      id: 't-rules',
      platformFeePercent: 8,
      customRules: [
        {
          type: RuleType.NUMBER,
          name: 'Tolerância de W.O.',
          rule: 15,
          unit: 'min',
        },
      ],
    });

    const created = await service.create(
      {
        name: 'Copa Regras Estruturadas',
        gameId: game.id,
        customRules: [
          {
            type: RuleType.NUMBER,
            name: '  Tolerância de W.O.  ',
            rule: 15,
            unit: 'min',
          },
        ],
      },
      owner,
    );

    expect(tournamentsRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        platformFeePercent: 8,
        customRules: [
          {
            type: RuleType.NUMBER,
            name: 'Tolerância de W.O.',
            rule: 15,
            unit: 'min',
          },
        ],
      }),
    );
    expect(created.platformFeePercent).toBe(8);
  });

  it('rejects correcting score of an automatic knockout BYE match', async () => {
    manager.findOne.mockResolvedValueOnce({
      id: 't-bye',
      format: TournamentFormat.KNOCKOUT,
      status: TournamentStatus.IN_PROGRESS,
      createdById: owner.id,
      game,
      matches: [
        {
          id: 'm-bye',
          round: 1,
          matchOrder: 1,
          participantAId: 'p1',
          participantBId: null,
          winnerId: 'p1',
          status: TournamentMatchStatus.FINISHED,
        },
      ],
    });

    await expect(
      service.correctMatchResult(
        't-bye',
        'm-bye',
        { scoreA: 0, scoreB: 1 },
        owner,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
