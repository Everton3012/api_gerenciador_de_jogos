import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { I18nService } from 'nestjs-i18n';
import { Tournament } from './entities/tournament.entity';
import { TournamentParticipant } from './entities/tournament-participant.entity';
import { TournamentMatch } from './entities/tournament-match.entity';
import { CreateTournamentDto } from './dto/create-tournament.dto';
import { UpdateTournamentDto } from './dto/update-tournament.dto';
import { AddParticipantDto } from './dto/add-participant.dto';
import { RecordTournamentMatchResultDto } from './dto/record-tournament-match-result.dto';
import {
  FilterTournamentsQueryDto,
  TournamentSortBy,
} from './dto/filter-tournaments-query.dto';
import { SortOrder } from '../common/dto/sort-order.enum';
import {
  ParticipantPaymentStatus,
  TournamentFormat,
  TournamentMatchStatus,
  TournamentStatus,
} from './enums';
import { User } from '../users/entities/user.entity';
import { UserPlan, UserRole } from '../users/enums';
import { MercadoPagoProvider } from '../billing/providers/mercado-pago.provider';
import { GamesService } from '../games/games.service';
import { NotificationType } from '../notifications/enums/notification-type.enum';
import { NotificationsService } from '../notifications/notifications.service';
import { PlansService } from '../plans/plans.service';
import { CACHE_KEYS, CACHE_TTL_MS } from '../common/constants/cache.constants';
import { normalizeStructuredRules } from '../common/dto/structured-rule.dto';
import { assertOwnerOrAdmin } from '../common/utils/ownership.util';
import { generateCode } from '../common/utils/string.util';
import {
  buildPaginatedResult,
  type PaginatedResult,
} from '../common/dto/pagination-query.dto';

export interface StandingEntry {
  participantId: string;
  name: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  scoreFor: number;
  scoreAgainst: number;
  scoreDiff: number;
  points: number;
}

export interface TournamentEntryCheckoutResponse {
  participantId: string;
  tournamentId: string;
  entryPaymentReference: string;
  amountCents: number;
  currency: string;
  isSandbox: boolean;
  checkoutUrl: string;
}

const ALLOWED_STATUS_TRANSITIONS: Record<TournamentStatus, TournamentStatus[]> =
  {
    [TournamentStatus.DRAFT]: [
      TournamentStatus.REGISTRATION_OPEN,
      TournamentStatus.CANCELLED,
    ],
    [TournamentStatus.REGISTRATION_OPEN]: [
      TournamentStatus.IN_PROGRESS,
      TournamentStatus.CANCELLED,
    ],
    [TournamentStatus.IN_PROGRESS]: [
      TournamentStatus.FINISHED,
      TournamentStatus.CANCELLED,
    ],
    [TournamentStatus.FINISHED]: [],
    [TournamentStatus.CANCELLED]: [],
  };

@Injectable()
export class TournamentsService {
  constructor(
    @InjectRepository(Tournament)
    private readonly tournamentsRepository: Repository<Tournament>,
    @InjectRepository(TournamentParticipant)
    private readonly participantsRepository: Repository<TournamentParticipant>,
    @InjectRepository(TournamentMatch)
    private readonly tournamentMatchesRepository: Repository<TournamentMatch>,
    private readonly gamesService: GamesService,
    private readonly plansService: PlansService,
    private readonly dataSource: DataSource,
    private readonly i18n: I18nService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
    @Optional() private readonly notificationsService?: NotificationsService,
    @Optional() private readonly mercadoPagoProvider?: MercadoPagoProvider,
  ) {}

  async create(
    dto: CreateTournamentDto,
    currentUser: User,
    lang?: string,
  ): Promise<Tournament> {
    const game = await this.gamesService.findOne(dto.gameId, lang);

    const tournamentsThisMonth =
      await this.plansService.countTournamentsThisMonth(currentUser.id);
    await this.plansService.validateTournamentCreation(
      currentUser.id,
      tournamentsThisMonth,
      lang,
    );

    const format = dto.format ?? TournamentFormat.LEAGUE;
    if (format === TournamentFormat.KNOCKOUT) {
      await this.plansService.validateFeatureAccess(
        currentUser.id,
        'knockoutMode',
        lang,
      );
    }

    if (dto.sponsors && dto.sponsors.length > 0) {
      await this.plansService.validateFeatureAccess(
        currentUser.id,
        'customSponsors',
        lang,
      );
    }

    this.validateDateRange(dto.startDate, dto.endDate, lang);

    const entryFeeCents = dto.entryFeeCents ?? 0;
    const ownerPlan = await this.plansService.getUserPlan(currentUser.id, lang);
    const platformFeePercent =
      ownerPlan.platformFeePercent ??
      this.resolvePlatformFeePercent(ownerPlan.id);

    const tournament = this.tournamentsRepository.create({
      name: dto.name.trim(),
      description: dto.description?.trim() ?? null,
      gameId: game.id,
      format,
      status: TournamentStatus.REGISTRATION_OPEN,
      maxParticipants: dto.maxParticipants ?? 16,
      pointsForWin: dto.pointsForWin ?? 3,
      pointsForDraw: dto.pointsForDraw ?? 1,
      pointsForLoss: dto.pointsForLoss ?? 0,
      startDate: dto.startDate ? new Date(dto.startDate) : null,
      endDate: dto.endDate ? new Date(dto.endDate) : null,
      sponsors: dto.sponsors ?? null,
      customRules: normalizeStructuredRules(dto.customRules),
      entryFeeCents,
      platformFeePercent,
      inviteCode: generateCode('TRN', 3),
      createdById: currentUser.id,
    });

    const saved = await this.tournamentsRepository.save(tournament);
    return this.findOne(saved.id, lang);
  }

  async findAll(
    filter: FilterTournamentsQueryDto = {},
  ): Promise<PaginatedResult<Tournament>> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const skip = (page - 1) * limit;

    const qb = this.tournamentsRepository
      .createQueryBuilder('tournament')
      .leftJoinAndSelect('tournament.game', 'game');

    if (filter.gameId) {
      qb.andWhere('tournament.gameId = :gameId', { gameId: filter.gameId });
    }

    if (filter.format) {
      qb.andWhere('tournament.format = :format', { format: filter.format });
    }

    if (filter.status) {
      qb.andWhere('tournament.status = :status', { status: filter.status });
    }

    if (filter.search?.trim()) {
      const term = `%${filter.search.trim()}%`;
      qb.andWhere(
        '(tournament.name ILIKE :term OR tournament.description ILIKE :term)',
        { term },
      );
    }

    const sortColumnMap: Record<TournamentSortBy, string> = {
      [TournamentSortBy.CREATED_AT]: 'tournament.createdAt',
      [TournamentSortBy.NAME]: 'tournament.name',
      [TournamentSortBy.START_DATE]: 'tournament.startDate',
    };
    const sortColumn =
      sortColumnMap[filter.sortBy ?? TournamentSortBy.CREATED_AT];
    const sortOrder = filter.sortOrder ?? SortOrder.DESC;

    const [tournaments, total] = await qb
      .orderBy(sortColumn, sortOrder)
      .skip(skip)
      .take(limit)
      .getManyAndCount();

    return buildPaginatedResult(tournaments, total, page, limit);
  }

  async findOne(id: string, lang?: string): Promise<Tournament> {
    const cacheKey = CACHE_KEYS.TOURNAMENT_BY_ID(id);
    const cached = await this.cacheManager.get<Tournament>(cacheKey);

    if (cached) {
      return cached;
    }

    const tournament = await this.tournamentsRepository.findOne({
      where: { id },
      relations: ['game', 'participants', 'matches'],
      relationLoadStrategy: 'query',
    });

    if (!tournament) {
      throw new NotFoundException(
        this.i18n.translate('tournaments.TOURNAMENT_NOT_FOUND', {
          lang,
          args: { id },
        }),
      );
    }

    await this.cacheManager.set(
      cacheKey,
      tournament,
      CACHE_TTL_MS.TOURNAMENT_DETAIL,
    );
    return tournament;
  }

  async update(
    id: string,
    dto: UpdateTournamentDto,
    currentUser: User,
    lang?: string,
  ): Promise<Tournament> {
    const tournament = await this.tournamentsRepository.findOne({
      where: { id },
    });

    if (!tournament) {
      throw new NotFoundException(
        this.i18n.translate('tournaments.TOURNAMENT_NOT_FOUND', {
          lang,
          args: { id },
        }),
      );
    }

    assertOwnerOrAdmin(tournament.createdById, currentUser, this.i18n, lang);

    if (dto.status && dto.status !== tournament.status) {
      const allowed = ALLOWED_STATUS_TRANSITIONS[tournament.status] ?? [];
      if (!allowed.includes(dto.status)) {
        throw new BadRequestException(
          this.i18n.translate('tournaments.INVALID_STATUS_TRANSITION', {
            lang,
            args: { from: tournament.status, to: dto.status },
          }),
        );
      }
    }

    if (dto.sponsors && dto.sponsors.length > 0) {
      await this.plansService.validateFeatureAccess(
        currentUser.id,
        'customSponsors',
        lang,
      );
    }

    const nextStartDate =
      dto.startDate !== undefined
        ? dto.startDate
        : tournament.startDate?.toISOString();
    const nextEndDate =
      dto.endDate !== undefined
        ? dto.endDate
        : tournament.endDate?.toISOString();
    this.validateDateRange(nextStartDate, nextEndDate, lang);

    const updated = this.tournamentsRepository.create({
      ...tournament,
      name: dto.name !== undefined ? dto.name.trim() : tournament.name,
      description:
        dto.description !== undefined
          ? dto.description.trim()
          : tournament.description,
      status: dto.status ?? tournament.status,
      maxParticipants: dto.maxParticipants ?? tournament.maxParticipants,
      startDate:
        dto.startDate !== undefined
          ? new Date(dto.startDate)
          : tournament.startDate,
      endDate:
        dto.endDate !== undefined ? new Date(dto.endDate) : tournament.endDate,
      sponsors: dto.sponsors !== undefined ? dto.sponsors : tournament.sponsors,
      customRules:
        dto.customRules !== undefined
          ? normalizeStructuredRules(dto.customRules)
          : tournament.customRules,
      entryFeeCents:
        dto.entryFeeCents !== undefined
          ? dto.entryFeeCents
          : tournament.entryFeeCents,
    });

    await this.tournamentsRepository.save(updated);
    await this.cacheManager.del(CACHE_KEYS.TOURNAMENT_BY_ID(id));

    return this.findOne(id, lang);
  }

  async remove(id: string, currentUser: User, lang?: string): Promise<void> {
    const tournament = await this.tournamentsRepository.findOne({
      where: { id },
    });

    if (!tournament) {
      throw new NotFoundException(
        this.i18n.translate('tournaments.TOURNAMENT_NOT_FOUND', {
          lang,
          args: { id },
        }),
      );
    }

    assertOwnerOrAdmin(tournament.createdById, currentUser, this.i18n, lang);

    await this.tournamentsRepository.remove(tournament);
    await this.cacheManager.del(CACHE_KEYS.TOURNAMENT_BY_ID(id));
  }

  async addParticipant(
    tournamentId: string,
    dto: AddParticipantDto,
    currentUser: User,
    lang?: string,
  ): Promise<TournamentParticipant> {
    const tournament = await this.tournamentsRepository.findOne({
      where: { id: tournamentId },
      relations: ['participants'],
    });

    if (!tournament) {
      throw new NotFoundException(
        this.i18n.translate('tournaments.TOURNAMENT_NOT_FOUND', {
          lang,
          args: { id: tournamentId },
        }),
      );
    }

    if (tournament.status !== TournamentStatus.REGISTRATION_OPEN) {
      throw new BadRequestException(
        this.i18n.translate('tournaments.REGISTRATION_CLOSED', { lang }),
      );
    }

    const participants = tournament.participants ?? [];
    if (participants.length >= tournament.maxParticipants) {
      throw new BadRequestException(
        this.i18n.translate('tournaments.TOURNAMENT_FULL', { lang }),
      );
    }

    const isOwnerOrAdmin =
      tournament.createdById === currentUser.id ||
      currentUser.role === UserRole.ADMIN;
    const participantUserId = isOwnerOrAdmin
      ? (dto.userId ?? null)
      : currentUser.id;
    const normalizedName = dto.name.trim();

    const duplicate = participants.some(
      (p) =>
        p.name.toLowerCase() === normalizedName.toLowerCase() ||
        (participantUserId !== null && p.userId === participantUserId),
    );
    if (duplicate) {
      throw new ConflictException(
        this.i18n.translate('tournaments.PARTICIPANT_ALREADY_REGISTERED', {
          lang,
        }),
      );
    }

    const isPaidEntry = (tournament.entryFeeCents ?? 0) > 0;
    const paymentStatus = isPaidEntry
      ? isOwnerOrAdmin
        ? ParticipantPaymentStatus.CONFIRMED
        : ParticipantPaymentStatus.PENDING_PAYMENT
      : ParticipantPaymentStatus.FREE;

    const participant = this.participantsRepository.create({
      tournamentId,
      name: normalizedName,
      userId: participantUserId,
      seed: isOwnerOrAdmin ? (dto.seed ?? null) : null,
      paymentStatus,
      entryPaymentReference:
        paymentStatus === ParticipantPaymentStatus.PENDING_PAYMENT
          ? `entry_${randomUUID().slice(0, 12)}`
          : null,
    });

    const saved = await this.participantsRepository.save(participant);
    await this.cacheManager.del(CACHE_KEYS.TOURNAMENT_BY_ID(tournamentId));

    return saved;
  }

  async joinByInviteCode(
    inviteCode: string,
    name: string | undefined,
    currentUser: User,
    lang?: string,
  ): Promise<TournamentParticipant> {
    const normalized = inviteCode.trim().toUpperCase();
    const tournament = await this.tournamentsRepository.findOne({
      where: { inviteCode: normalized },
    });

    if (!tournament) {
      throw new NotFoundException(
        this.i18n.translate('tournaments.INVALID_INVITE_CODE', { lang }),
      );
    }

    return this.addParticipant(
      tournament.id,
      { name: name?.trim() || currentUser.name },
      currentUser,
      lang,
    );
  }

  async confirmParticipantPayment(
    tournamentId: string,
    participantId: string,
    currentUser: User,
    lang?: string,
  ): Promise<TournamentParticipant> {
    const tournament = await this.tournamentsRepository.findOne({
      where: { id: tournamentId },
      relations: ['participants'],
    });

    if (!tournament) {
      throw new NotFoundException(
        this.i18n.translate('tournaments.TOURNAMENT_NOT_FOUND', {
          lang,
          args: { id: tournamentId },
        }),
      );
    }

    assertOwnerOrAdmin(tournament.createdById, currentUser, this.i18n, lang);

    const participant = (tournament.participants ?? []).find(
      (p) => p.id === participantId,
    );
    if (!participant) {
      throw new NotFoundException(
        this.i18n.translate('tournaments.PARTICIPANT_NOT_FOUND', {
          lang,
          args: { id: participantId },
        }),
      );
    }

    if (
      participant.paymentStatus !== ParticipantPaymentStatus.PENDING_PAYMENT
    ) {
      throw new BadRequestException(
        this.i18n.translate('tournaments.PAYMENT_NOT_PENDING', { lang }),
      );
    }

    participant.paymentStatus = ParticipantPaymentStatus.CONFIRMED;
    const saved = await this.participantsRepository.save(participant);
    await this.cacheManager.del(CACHE_KEYS.TOURNAMENT_BY_ID(tournamentId));

    if (saved.userId) {
      await this.notificationsService
        ?.notify({
          userId: saved.userId,
          type: NotificationType.SYSTEM,
          title: 'Inscrição confirmada!',
          body: `Sua inscrição em ${tournament.name} foi confirmada pelo organizador.`,
          actionUrl: `/tournaments/${tournamentId}`,
        })
        .catch(() => {});
    }

    return saved;
  }

  async createEntryCheckout(
    tournamentId: string,
    currentUser: User,
    lang?: string,
    returnUrl?: string,
  ): Promise<TournamentEntryCheckoutResponse> {
    if (!this.mercadoPagoProvider) {
      throw new ServiceUnavailableException(
        this.i18n.translate('tournaments.ENTRY_CHECKOUT_UNAVAILABLE', { lang }),
      );
    }

    const tournament = await this.tournamentsRepository.findOne({
      where: { id: tournamentId },
      relations: ['participants'],
    });

    if (!tournament) {
      throw new NotFoundException(
        this.i18n.translate('tournaments.TOURNAMENT_NOT_FOUND', {
          lang,
          args: { id: tournamentId },
        }),
      );
    }

    if (tournament.status !== TournamentStatus.REGISTRATION_OPEN) {
      throw new BadRequestException(
        this.i18n.translate('tournaments.REGISTRATION_CLOSED', { lang }),
      );
    }

    const participant = (tournament.participants ?? []).find(
      (p) => p.userId === currentUser.id,
    );

    if (!participant) {
      throw new NotFoundException(
        this.i18n.translate('tournaments.NOT_REGISTERED_IN_TOURNAMENT', {
          lang,
        }),
      );
    }

    if (
      (tournament.entryFeeCents ?? 0) <= 0 ||
      participant.paymentStatus !== ParticipantPaymentStatus.PENDING_PAYMENT
    ) {
      throw new BadRequestException(
        this.i18n.translate('tournaments.PAYMENT_NOT_PENDING', { lang }),
      );
    }

    let reference = participant.entryPaymentReference;
    if (!reference) {
      reference = `entry_${randomUUID().slice(0, 12)}`;
      participant.entryPaymentReference = reference;
      await this.participantsRepository.save(participant);
      await this.cacheManager.del(CACHE_KEYS.TOURNAMENT_BY_ID(tournamentId));
    }

    const session = await this.mercadoPagoProvider.createCheckoutSession({
      planId: tournament.id,
      planName: tournament.name,
      itemTitle: `Inscrição: ${tournament.name}`,
      amountCents: tournament.entryFeeCents,
      currency: 'BRL',
      payerEmail: currentUser.email,
      externalReference: reference,
      returnBaseUrl: returnUrl,
    });

    return {
      participantId: participant.id,
      tournamentId: tournament.id,
      entryPaymentReference: reference,
      amountCents: tournament.entryFeeCents,
      currency: 'BRL',
      isSandbox: session.isSandbox,
      checkoutUrl: session.checkoutUrl,
    };
  }

  async removeParticipant(
    tournamentId: string,
    participantId: string,
    currentUser: User,
    lang?: string,
  ): Promise<void> {
    const tournament = await this.tournamentsRepository.findOne({
      where: { id: tournamentId },
      relations: ['participants'],
    });

    if (!tournament) {
      throw new NotFoundException(
        this.i18n.translate('tournaments.TOURNAMENT_NOT_FOUND', {
          lang,
          args: { id: tournamentId },
        }),
      );
    }

    assertOwnerOrAdmin(tournament.createdById, currentUser, this.i18n, lang);

    if (
      tournament.status !== TournamentStatus.DRAFT &&
      tournament.status !== TournamentStatus.REGISTRATION_OPEN
    ) {
      throw new BadRequestException(
        this.i18n.translate('tournaments.CANNOT_MODIFY_PARTICIPANTS', { lang }),
      );
    }

    const participant = (tournament.participants ?? []).find(
      (p) => p.id === participantId,
    );
    if (!participant) {
      throw new NotFoundException(
        this.i18n.translate('tournaments.PARTICIPANT_NOT_FOUND', {
          lang,
          args: { id: participantId },
        }),
      );
    }

    await this.participantsRepository.remove(participant);
    await this.cacheManager.del(CACHE_KEYS.TOURNAMENT_BY_ID(tournamentId));
  }

  async checkInParticipant(
    tournamentId: string,
    currentUser: User,
    lang?: string,
  ): Promise<TournamentParticipant> {
    const tournament = await this.tournamentsRepository.findOne({
      where: { id: tournamentId },
      relations: ['participants'],
    });

    if (!tournament) {
      throw new NotFoundException(
        this.i18n.translate('tournaments.TOURNAMENT_NOT_FOUND', {
          lang,
          args: { id: tournamentId },
        }),
      );
    }

    if (tournament.status !== TournamentStatus.REGISTRATION_OPEN) {
      throw new BadRequestException(
        this.i18n.translate('tournaments.REGISTRATION_CLOSED', { lang }),
      );
    }

    const participant = (tournament.participants ?? []).find(
      (p) => p.userId === currentUser.id,
    );

    if (!participant) {
      throw new NotFoundException(
        this.i18n.translate('tournaments.NOT_REGISTERED_IN_TOURNAMENT', {
          lang,
        }),
      );
    }

    if (
      participant.paymentStatus === ParticipantPaymentStatus.PENDING_PAYMENT ||
      participant.paymentStatus === ParticipantPaymentStatus.REFUNDED
    ) {
      throw new BadRequestException(
        this.i18n.translate('tournaments.PAYMENT_REQUIRED_FOR_CHECKIN', {
          lang,
        }),
      );
    }

    if (!participant.checkedInAt) {
      participant.checkedInAt = new Date();
      await this.participantsRepository.save(participant);
      await this.cacheManager.del(CACHE_KEYS.TOURNAMENT_BY_ID(tournamentId));
    }

    return participant;
  }

  async start(
    tournamentId: string,
    currentUser: User,
    lang?: string,
  ): Promise<Tournament> {
    let startedName = '';
    let participantUserIds: string[] = [];

    await this.dataSource.transaction(async (manager) => {
      const tournament = await manager.findOne(Tournament, {
        where: { id: tournamentId },
        relations: ['participants', 'matches'],
      });

      if (!tournament) {
        throw new NotFoundException(
          this.i18n.translate('tournaments.TOURNAMENT_NOT_FOUND', {
            lang,
            args: { id: tournamentId },
          }),
        );
      }

      assertOwnerOrAdmin(tournament.createdById, currentUser, this.i18n, lang);

      if (tournament.status !== TournamentStatus.REGISTRATION_OPEN) {
        throw new BadRequestException(
          this.i18n.translate('tournaments.CANNOT_START_TOURNAMENT', { lang }),
        );
      }

      const participants = (tournament.participants ?? []).filter(
        (p) =>
          p.paymentStatus !== ParticipantPaymentStatus.PENDING_PAYMENT &&
          p.paymentStatus !== ParticipantPaymentStatus.REFUNDED,
      );
      if (participants.length < 2) {
        throw new BadRequestException(
          this.i18n.translate('tournaments.NOT_ENOUGH_PARTICIPANTS', { lang }),
        );
      }

      startedName = tournament.name;
      participantUserIds = participants
        .map((p) => p.userId)
        .filter((uid): uid is string => Boolean(uid));

      const generated =
        tournament.format === TournamentFormat.LEAGUE
          ? this.generateLeagueMatches(tournamentId, participants)
          : this.generateKnockoutRound(tournamentId, participants, 1);

      const entitiesToSave = generated.map((draft) =>
        manager.create(TournamentMatch, draft),
      );
      await manager.save(TournamentMatch, entitiesToSave);

      tournament.status = TournamentStatus.IN_PROGRESS;
      await manager.update(
        Tournament,
        { id: tournamentId },
        { status: TournamentStatus.IN_PROGRESS },
      );
    });

    await this.cacheManager.del(CACHE_KEYS.TOURNAMENT_BY_ID(tournamentId));

    if (participantUserIds.length > 0) {
      await this.notificationsService
        ?.notifyMany(
          participantUserIds.map((userId) => ({
            userId,
            type: NotificationType.TOURNAMENT_STARTED,
            title: `Campeonato iniciado: ${startedName}`,
            body: 'Os confrontos já foram gerados. Confira a tabela e prepare-se!',
            actionUrl: `/tournaments/${tournamentId}`,
          })),
        )
        .catch(() => {});
    }

    return this.findOne(tournamentId, lang);
  }

  async recordMatchResult(
    tournamentId: string,
    matchId: string,
    dto: RecordTournamentMatchResultDto,
    currentUser: User,
    lang?: string,
  ): Promise<Tournament> {
    await this.dataSource.transaction(async (manager) => {
      const tournament = await manager.findOne(Tournament, {
        where: { id: tournamentId },
        relations: ['game', 'participants', 'matches'],
      });

      if (!tournament) {
        throw new NotFoundException(
          this.i18n.translate('tournaments.TOURNAMENT_NOT_FOUND', {
            lang,
            args: { id: tournamentId },
          }),
        );
      }

      assertOwnerOrAdmin(tournament.createdById, currentUser, this.i18n, lang);

      if (tournament.status !== TournamentStatus.IN_PROGRESS) {
        throw new BadRequestException(
          this.i18n.translate('tournaments.TOURNAMENT_NOT_IN_PROGRESS', {
            lang,
          }),
        );
      }

      const match = (tournament.matches ?? []).find((m) => m.id === matchId);
      if (!match) {
        throw new NotFoundException(
          this.i18n.translate('tournaments.MATCH_NOT_FOUND', {
            lang,
            args: { id: matchId },
          }),
        );
      }

      if (match.status === TournamentMatchStatus.FINISHED) {
        throw new BadRequestException(
          this.i18n.translate('tournaments.MATCH_ALREADY_FINISHED', { lang }),
        );
      }

      if (!match.participantAId || !match.participantBId) {
        throw new BadRequestException(
          this.i18n.translate('tournaments.CANNOT_MODIFY_BYE_MATCH', { lang }),
        );
      }

      const isDraw = dto.scoreA === dto.scoreB;
      if (isDraw && tournament.format === TournamentFormat.KNOCKOUT) {
        throw new BadRequestException(
          this.i18n.translate('tournaments.KNOCKOUT_DRAW_NOT_ALLOWED', {
            lang,
          }),
        );
      }

      if (isDraw && !tournament.game.allowDraw) {
        throw new BadRequestException(
          this.i18n.translate('tournaments.DRAW_NOT_ALLOWED', { lang }),
        );
      }

      match.scoreA = dto.scoreA;
      match.scoreB = dto.scoreB;
      match.isDraw = isDraw;
      match.winnerId = isDraw
        ? null
        : dto.scoreA > dto.scoreB
          ? match.participantAId
          : match.participantBId;
      match.status = TournamentMatchStatus.FINISHED;
      match.playedAt = new Date();

      const savedMatch = await manager.save(TournamentMatch, match);

      const allMatches = (tournament.matches ?? []).map((m) =>
        m.id === savedMatch.id ? savedMatch : m,
      );

      if (tournament.format === TournamentFormat.LEAGUE) {
        const allFinished = allMatches.every(
          (m) => m.status === TournamentMatchStatus.FINISHED,
        );
        if (allFinished) {
          tournament.status = TournamentStatus.FINISHED;
          await manager.update(
            Tournament,
            { id: tournamentId },
            { status: TournamentStatus.FINISHED },
          );
        }
      } else {
        const roundMatches = allMatches
          .filter((m) => m.round === savedMatch.round)
          .sort((a, b) => a.matchOrder - b.matchOrder);
        const roundFinished = roundMatches.every(
          (m) => m.status === TournamentMatchStatus.FINISHED,
        );

        if (roundFinished) {
          const winnerIds = roundMatches
            .map((m) => m.winnerId)
            .filter((id): id is string => Boolean(id));

          if (winnerIds.length <= 1) {
            tournament.status = TournamentStatus.FINISHED;
            await manager.update(
              Tournament,
              { id: tournamentId },
              { status: TournamentStatus.FINISHED },
            );
          } else {
            const participantsById = new Map(
              (tournament.participants ?? []).map((p) => [p.id, p]),
            );
            const winners = winnerIds
              .map((id) => participantsById.get(id))
              .filter((p): p is TournamentParticipant => Boolean(p));

            const nextRoundMatches = this.generateKnockoutRound(
              tournamentId,
              winners,
              savedMatch.round + 1,
            );
            const nextRoundEntities = nextRoundMatches.map((draft) =>
              manager.create(TournamentMatch, draft),
            );
            await manager.save(TournamentMatch, nextRoundEntities);
          }
        }
      }

      return savedMatch;
    });

    await this.cacheManager.del(CACHE_KEYS.TOURNAMENT_BY_ID(tournamentId));
    return this.findOne(tournamentId, lang);
  }

  async correctMatchResult(
    tournamentId: string,
    matchId: string,
    dto: RecordTournamentMatchResultDto,
    currentUser: User,
    lang?: string,
  ): Promise<Tournament> {
    await this.dataSource.transaction(async (manager) => {
      const tournament = await manager.findOne(Tournament, {
        where: { id: tournamentId },
        relations: ['game', 'matches'],
      });

      if (!tournament) {
        throw new NotFoundException(
          this.i18n.translate('tournaments.TOURNAMENT_NOT_FOUND', {
            lang,
            args: { id: tournamentId },
          }),
        );
      }

      assertOwnerOrAdmin(tournament.createdById, currentUser, this.i18n, lang);

      const matches = tournament.matches ?? [];
      const match = matches.find((m) => m.id === matchId);
      if (!match) {
        throw new NotFoundException(
          this.i18n.translate('tournaments.MATCH_NOT_FOUND', {
            lang,
            args: { id: matchId },
          }),
        );
      }

      if (match.status !== TournamentMatchStatus.FINISHED) {
        throw new BadRequestException(
          this.i18n.translate('tournaments.MATCH_NOT_FINISHED', { lang }),
        );
      }

      if (!match.participantAId || !match.participantBId) {
        throw new BadRequestException(
          this.i18n.translate('tournaments.CANNOT_MODIFY_BYE_MATCH', { lang }),
        );
      }

      if (tournament.format === TournamentFormat.KNOCKOUT) {
        const hasNextRound = matches.some((m) => m.round > match.round);
        if (hasNextRound) {
          throw new BadRequestException(
            this.i18n.translate('tournaments.CANNOT_CORRECT_AFTER_NEXT_ROUND', {
              lang,
            }),
          );
        }
      }

      const isDraw = dto.scoreA === dto.scoreB;
      if (isDraw && tournament.format === TournamentFormat.KNOCKOUT) {
        throw new BadRequestException(
          this.i18n.translate('tournaments.KNOCKOUT_DRAW_NOT_ALLOWED', {
            lang,
          }),
        );
      }

      if (isDraw && !tournament.game.allowDraw) {
        throw new BadRequestException(
          this.i18n.translate('tournaments.DRAW_NOT_ALLOWED', { lang }),
        );
      }

      match.scoreA = dto.scoreA;
      match.scoreB = dto.scoreB;
      match.isDraw = isDraw;
      match.winnerId = isDraw
        ? null
        : dto.scoreA > dto.scoreB
          ? match.participantAId
          : match.participantBId;

      await manager.save(TournamentMatch, match);
    });

    await this.cacheManager.del(CACHE_KEYS.TOURNAMENT_BY_ID(tournamentId));
    return this.findOne(tournamentId, lang);
  }

  async getStandings(
    tournamentId: string,
    lang?: string,
  ): Promise<StandingEntry[]> {
    const tournament = await this.findOne(tournamentId, lang);

    const table = new Map<string, StandingEntry>();
    for (const p of tournament.participants ?? []) {
      table.set(p.id, {
        participantId: p.id,
        name: p.name,
        played: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        scoreFor: 0,
        scoreAgainst: 0,
        scoreDiff: 0,
        points: 0,
      });
    }

    for (const m of tournament.matches ?? []) {
      if (
        m.status !== TournamentMatchStatus.FINISHED ||
        !m.participantAId ||
        !m.participantBId
      ) {
        continue;
      }

      const rowA = table.get(m.participantAId);
      const rowB = table.get(m.participantBId);
      if (!rowA || !rowB) {
        continue;
      }

      const scoreA = m.scoreA ?? 0;
      const scoreB = m.scoreB ?? 0;

      rowA.played += 1;
      rowB.played += 1;
      rowA.scoreFor += scoreA;
      rowA.scoreAgainst += scoreB;
      rowB.scoreFor += scoreB;
      rowB.scoreAgainst += scoreA;

      if (m.isDraw) {
        rowA.draws += 1;
        rowB.draws += 1;
        rowA.points += tournament.pointsForDraw;
        rowB.points += tournament.pointsForDraw;
      } else if (m.winnerId === m.participantAId) {
        rowA.wins += 1;
        rowB.losses += 1;
        rowA.points += tournament.pointsForWin;
        rowB.points += tournament.pointsForLoss;
      } else {
        rowB.wins += 1;
        rowA.losses += 1;
        rowB.points += tournament.pointsForWin;
        rowA.points += tournament.pointsForLoss;
      }
    }

    const h2hPoints = new Map<string, number>();
    const finishedDirectMatches = (tournament.matches ?? []).filter(
      (m) =>
        m.status === TournamentMatchStatus.FINISHED &&
        m.participantAId &&
        m.participantBId,
    );

    const recordH2H = (idA: string, idB: string, pts: number) => {
      const key = `${idA}:${idB}`;
      h2hPoints.set(key, (h2hPoints.get(key) ?? 0) + pts);
    };

    for (const m of finishedDirectMatches) {
      const pA = m.participantAId!;
      const pB = m.participantBId!;
      if (m.isDraw) {
        recordH2H(pA, pB, tournament.pointsForDraw);
        recordH2H(pB, pA, tournament.pointsForDraw);
      } else if (m.winnerId === pA) {
        recordH2H(pA, pB, tournament.pointsForWin);
        recordH2H(pB, pA, tournament.pointsForLoss);
      } else {
        recordH2H(pB, pA, tournament.pointsForWin);
        recordH2H(pA, pB, tournament.pointsForLoss);
      }
    }

    return Array.from(table.values())
      .map((entry) => ({
        ...entry,
        scoreDiff: entry.scoreFor - entry.scoreAgainst,
      }))
      .sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        const h2hDiff =
          (h2hPoints.get(`${b.participantId}:${a.participantId}`) ?? 0) -
          (h2hPoints.get(`${a.participantId}:${b.participantId}`) ?? 0);
        if (h2hDiff !== 0) return h2hDiff;
        return (
          b.wins - a.wins ||
          b.scoreDiff - a.scoreDiff ||
          b.scoreFor - a.scoreFor ||
          a.name.localeCompare(b.name)
        );
      });
  }

  private validateDateRange(
    startDate?: string,
    endDate?: string,
    lang?: string,
  ): void {
    if (startDate && endDate && new Date(endDate) <= new Date(startDate)) {
      throw new BadRequestException(
        this.i18n.translate('tournaments.INVALID_DATE_RANGE', { lang }),
      );
    }
  }

  private resolvePlatformFeePercent(planId: string): number {
    switch (planId) {
      case String(UserPlan.ENTERPRISE):
        return 0;
      case String(UserPlan.PRO):
        return 5;
      case String(UserPlan.BASIC):
        return 8;
      default:
        return 10;
    }
  }

  private generateLeagueMatches(
    tournamentId: string,
    participants: TournamentParticipant[],
  ): Partial<TournamentMatch>[] {
    // Algoritmo round-robin (método do círculo)
    const slots: Array<TournamentParticipant | null> = [...participants];
    if (slots.length % 2 !== 0) {
      slots.push(null);
    }

    const totalRounds = slots.length - 1;
    const half = slots.length / 2;
    const drafts: Partial<TournamentMatch>[] = [];

    for (let round = 0; round < totalRounds; round++) {
      let matchOrder = 1;
      for (let i = 0; i < half; i++) {
        const home = slots[i];
        const away = slots[slots.length - 1 - i];

        if (home && away) {
          drafts.push({
            tournamentId,
            round: round + 1,
            matchOrder: matchOrder++,
            participantAId: home.id,
            participantBId: away.id,
            status: TournamentMatchStatus.PENDING,
            isDraw: false,
          });
        }
      }

      // Rotaciona todos exceto o primeiro elemento
      const last = slots.pop()!;
      slots.splice(1, 0, last);
    }

    return drafts;
  }

  private generateKnockoutRound(
    tournamentId: string,
    participants: TournamentParticipant[],
    round: number,
  ): Partial<TournamentMatch>[] {
    const ordered =
      round === 1
        ? [...participants].sort((a, b) => {
            if (a.seed !== null && b.seed !== null) {
              return a.seed - b.seed;
            }
            if (a.seed !== null) return -1;
            if (b.seed !== null) return 1;
            return a.name.localeCompare(b.name);
          })
        : [...participants];

    const drafts: Partial<TournamentMatch>[] = [];
    let matchOrder = 1;

    for (let i = 0; i < ordered.length; i += 2) {
      const playerA = ordered[i];
      const playerB = ordered[i + 1];

      if (playerB) {
        drafts.push({
          tournamentId,
          round,
          matchOrder: matchOrder++,
          participantAId: playerA.id,
          participantBId: playerB.id,
          status: TournamentMatchStatus.PENDING,
          isDraw: false,
        });
      } else {
        // Participante recebe bye automático para a próxima fase
        drafts.push({
          tournamentId,
          round,
          matchOrder: matchOrder++,
          participantAId: playerA.id,
          participantBId: null,
          winnerId: playerA.id,
          status: TournamentMatchStatus.FINISHED,
          isDraw: false,
          playedAt: new Date(),
        });
      }
    }

    return drafts;
  }
}
