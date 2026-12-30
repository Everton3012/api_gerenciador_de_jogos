import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, IsNull, Repository } from 'typeorm';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { I18nService } from 'nestjs-i18n';
import { Match } from './entities/match.entity';
import { Team } from './entities/team.entity';
import { User } from '../users/entities/user.entity';
import { CreateMatchDto } from './dto/create-match.dto';
import { CreateTeamsManualDto } from './dto/create-teams-manual.dto';
import { UpdateMatchDto } from './dto/update-match.dto';
import { RecordMatchResultDto } from './dto/record-match-result.dto';
import {
  FilterMatchesQueryDto,
  MatchSortBy,
} from './dto/filter-matches-query.dto';
import { SortOrder } from '../common/dto/sort-order.enum';
import { MatchStatus, TeamFormationMode } from './enums';
import { UserRole } from '../users/enums';
import { PlansService } from '../plans/plans.service';
import { GamesService } from '../games/games.service';
import { CACHE_KEYS, CACHE_TTL_MS } from '../common/constants/cache.constants';
import {
  buildPaginatedResult,
  type PaginatedResult,
} from '../common/dto/pagination-query.dto';

const ALLOWED_STATUS_TRANSITIONS: Record<MatchStatus, MatchStatus[]> = {
  [MatchStatus.PENDING]: [
    MatchStatus.WAITING_TEAMS,
    MatchStatus.IN_PROGRESS,
    MatchStatus.FINISHED,
  ],
  [MatchStatus.WAITING_TEAMS]: [MatchStatus.IN_PROGRESS, MatchStatus.FINISHED],
  [MatchStatus.IN_PROGRESS]: [MatchStatus.FINISHED],
  [MatchStatus.FINISHED]: [],
};

const MATCH_RELATIONS = [
  'game',
  'createdBy',
  'players',
  'teams',
  'teams.players',
  'winnerTeam',
];

@Injectable()
export class MatchesService {
  constructor(
    @InjectRepository(Match)
    private readonly matchesRepository: Repository<Match>,
    @InjectRepository(Team)
    private readonly teamsRepository: Repository<Team>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly plansService: PlansService,
    private readonly gamesService: GamesService,
    private readonly dataSource: DataSource,
    private readonly i18n: I18nService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {}

  async create(
    createMatchDto: CreateMatchDto,
    currentUser: User,
    lang?: string,
  ): Promise<Match> {
    if (createMatchDto.players.length < createMatchDto.teamCount) {
      throw new BadRequestException(
        this.i18n.translate('matches.NOT_ENOUGH_PLAYERS', { lang }),
      );
    }

    const game = await this.gamesService.findOne(createMatchDto.gameId, lang);

    if (
      createMatchDto.teamCount < game.minTeams ||
      createMatchDto.teamCount > game.maxTeams
    ) {
      throw new BadRequestException(
        this.i18n.translate('matches.INVALID_TEAM_COUNT_FOR_GAME', {
          lang,
          args: {
            min: game.minTeams,
            max: game.maxTeams,
            game: game.name,
          },
        }),
      );
    }

    const uniquePlayerIds = Array.from(new Set(createMatchDto.players));

    if (
      uniquePlayerIds.length < game.minPlayers ||
      uniquePlayerIds.length > game.maxPlayers
    ) {
      throw new BadRequestException(
        this.i18n.translate('matches.INVALID_PLAYER_COUNT_FOR_GAME', {
          lang,
          args: {
            min: game.minPlayers,
            max: game.maxPlayers,
            game: game.name,
          },
        }),
      );
    }

    const players = await this.usersRepository.findBy({
      id: In(uniquePlayerIds),
      isActive: true,
      deletedAt: IsNull(),
    });

    if (players.length !== uniquePlayerIds.length) {
      throw new BadRequestException(
        this.i18n.translate('matches.INVALID_PLAYERS', { lang }),
      );
    }

    const matchesThisMonth = await this.plansService.countMatchesThisMonth(
      currentUser.id,
    );
    await this.plansService.validateMatchCreation(
      currentUser.id,
      matchesThisMonth,
      lang,
    );

    const match = this.matchesRepository.create({
      gameId: game.id,
      teamFormationMode: createMatchDto.teamFormationMode,
      teamCount: createMatchDto.teamCount,
      createdById: currentUser.id,
      players,
      status: MatchStatus.WAITING_TEAMS,
      inviteCode: `MCH-${randomBytes(3).toString('hex').toUpperCase()}`,
    });

    const saved = await this.matchesRepository.save(match);
    await this.cacheManager.del(CACHE_KEYS.MATCHES_ALL);

    return this.findOne(saved.id, lang);
  }

  async findAll(
    filter: FilterMatchesQueryDto = {},
    currentUser?: User,
  ): Promise<PaginatedResult<Match>> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {};
    if (filter.gameId) {
      where.gameId = filter.gameId;
    }
    if (filter.status) {
      where.status = filter.status;
    }
    if (filter.mine && currentUser) {
      where.createdById = currentUser.id;
    }

    const sortBy = filter.sortBy ?? MatchSortBy.CREATED_AT;
    const sortOrder = filter.sortOrder ?? SortOrder.DESC;

    const [matches, total] = await this.matchesRepository.findAndCount({
      where,
      relations: MATCH_RELATIONS,
      relationLoadStrategy: 'query',
      order: { [sortBy]: sortOrder },
      skip,
      take: limit,
    });

    return buildPaginatedResult(matches, total, page, limit);
  }

  async findOne(id: string, lang?: string): Promise<Match> {
    const cacheKey = CACHE_KEYS.MATCH_BY_ID(id);
    const cachedMatch = await this.cacheManager.get<Match>(cacheKey);

    if (cachedMatch) {
      return cachedMatch;
    }

    const match = await this.matchesRepository.findOne({
      where: { id },
      relations: MATCH_RELATIONS,
      relationLoadStrategy: 'query',
    });

    if (!match) {
      throw new NotFoundException(
        this.i18n.translate('matches.MATCH_NOT_FOUND', {
          lang,
          args: { id },
        }),
      );
    }

    await this.cacheManager.set(cacheKey, match, CACHE_TTL_MS.MATCH_DETAIL);
    return match;
  }

  async update(
    id: string,
    updateMatchDto: UpdateMatchDto,
    currentUser: User,
    lang?: string,
  ): Promise<Match> {
    const match = await this.matchesRepository.findOne({
      where: { id },
      relations: MATCH_RELATIONS,
    });

    if (!match) {
      throw new NotFoundException(
        this.i18n.translate('matches.MATCH_NOT_FOUND', {
          lang,
          args: { id },
        }),
      );
    }

    this.assertOwnerOrAdmin(match, currentUser, lang);

    if (updateMatchDto.status && updateMatchDto.status !== match.status) {
      const allowed = ALLOWED_STATUS_TRANSITIONS[match.status] ?? [];
      if (!allowed.includes(updateMatchDto.status)) {
        throw new BadRequestException(
          this.i18n.translate('matches.INVALID_STATUS_TRANSITION', {
            lang,
            args: { from: match.status, to: updateMatchDto.status },
          }),
        );
      }
    }

    const updatedEntity = this.matchesRepository.create({
      ...match,
      ...updateMatchDto,
      finishedAt:
        updateMatchDto.status === MatchStatus.FINISHED && !match.finishedAt
          ? new Date()
          : match.finishedAt,
    });
    const saved = await this.matchesRepository.save(updatedEntity);

    await this.invalidateMatchCaches(id);

    return saved;
  }

  async remove(id: string, currentUser: User, lang?: string): Promise<void> {
    const match = await this.matchesRepository.findOne({ where: { id } });

    if (!match) {
      throw new NotFoundException(
        this.i18n.translate('matches.MATCH_NOT_FOUND', {
          lang,
          args: { id },
        }),
      );
    }

    this.assertOwnerOrAdmin(match, currentUser, lang);

    await this.matchesRepository.remove(match);
    await this.invalidateMatchCaches(id);
  }

  async createTeamsManual(
    matchId: string,
    createTeamsDto: CreateTeamsManualDto,
    currentUser: User,
    lang?: string,
  ): Promise<Team[]> {
    const teams = await this.dataSource.transaction(async (manager) => {
      const match = await manager.findOne(Match, {
        where: { id: matchId },
        relations: ['players'],
      });

      if (!match) {
        throw new NotFoundException(
          this.i18n.translate('matches.MATCH_NOT_FOUND', {
            lang,
            args: { id: matchId },
          }),
        );
      }

      this.assertOwnerOrAdmin(match, currentUser, lang);

      if (match.teamFormationMode !== TeamFormationMode.MANUAL) {
        throw new BadRequestException(
          this.i18n.translate('matches.INVALID_FORMATION_MODE', { lang }),
        );
      }

      const existingTeamsCount = await manager.count(Team, {
        where: { match: { id: match.id } },
      });

      if (existingTeamsCount > 0) {
        throw new BadRequestException(
          this.i18n.translate('matches.TEAMS_ALREADY_CREATED', { lang }),
        );
      }

      if (match.status !== MatchStatus.WAITING_TEAMS) {
        throw new BadRequestException(
          this.i18n.translate('matches.MATCH_ALREADY_STARTED', { lang }),
        );
      }

      if (createTeamsDto.teams.length !== match.teamCount) {
        throw new BadRequestException(
          this.i18n.translate('matches.INVALID_TEAM_COUNT', {
            lang,
            args: {
              expected: match.teamCount,
              received: createTeamsDto.teams.length,
            },
          }),
        );
      }

      const allPlayerIds = createTeamsDto.teams.flatMap((team) => team.players);
      const playersById = new Map(match.players.map((p) => [p.id, p]));

      const invalidPlayers = allPlayerIds.filter((id) => !playersById.has(id));
      if (invalidPlayers.length > 0) {
        throw new BadRequestException(
          this.i18n.translate('matches.PLAYERS_NOT_IN_MATCH', { lang }),
        );
      }

      const uniquePlayers = new Set(allPlayerIds);
      if (uniquePlayers.size !== allPlayerIds.length) {
        throw new BadRequestException(
          this.i18n.translate('matches.DUPLICATE_PLAYERS', { lang }),
        );
      }

      if (uniquePlayers.size !== playersById.size) {
        throw new BadRequestException(
          this.i18n.translate('matches.MISSING_PLAYERS', { lang }),
        );
      }

      const teamsToSave = createTeamsDto.teams.map((teamDto) => {
        const teamPlayers = teamDto.players
          .map((playerId) => playersById.get(playerId))
          .filter((player): player is User => Boolean(player));

        return manager.create(Team, {
          name: teamDto.name,
          match,
          players: teamPlayers,
          score: null,
        });
      });

      const createdTeams = await manager.save(Team, teamsToSave);

      match.status = MatchStatus.IN_PROGRESS;
      await manager.save(Match, match);

      return createdTeams;
    });

    await this.invalidateMatchCaches(matchId);
    return teams;
  }

  async createTeamsRandom(
    matchId: string,
    currentUser: User,
    seed?: string,
    lang?: string,
  ): Promise<Team[]> {
    const teams = await this.dataSource.transaction(async (manager) => {
      const match = await manager.findOne(Match, {
        where: { id: matchId },
        relations: ['players'],
      });

      if (!match) {
        throw new NotFoundException(
          this.i18n.translate('matches.MATCH_NOT_FOUND', {
            lang,
            args: { id: matchId },
          }),
        );
      }

      this.assertOwnerOrAdmin(match, currentUser, lang);

      if (match.teamFormationMode !== TeamFormationMode.RANDOM) {
        throw new BadRequestException(
          this.i18n.translate('matches.INVALID_FORMATION_MODE', { lang }),
        );
      }

      const existingTeamsCount = await manager.count(Team, {
        where: { match: { id: match.id } },
      });

      if (existingTeamsCount > 0) {
        throw new BadRequestException(
          this.i18n.translate('matches.TEAMS_ALREADY_CREATED', { lang }),
        );
      }

      if (match.status !== MatchStatus.WAITING_TEAMS) {
        throw new BadRequestException(
          this.i18n.translate('matches.MATCH_ALREADY_STARTED', { lang }),
        );
      }

      if (match.players.length < match.teamCount) {
        throw new BadRequestException(
          this.i18n.translate('matches.NOT_ENOUGH_PLAYERS', { lang }),
        );
      }

      const shuffledPlayers = this.shuffleArray(match.players, seed);

      // Distribuição balanceada em round-robin (ex.: 5 em 3 times -> 2, 2, 1)
      const buckets: User[][] = Array.from(
        { length: match.teamCount },
        () => [],
      );
      shuffledPlayers.forEach((player, index) => {
        buckets[index % match.teamCount].push(player);
      });

      const teamsToSave = buckets.map((bucketPlayers, i) =>
        manager.create(Team, {
          name: `Team ${i + 1}`,
          match,
          players: bucketPlayers,
          score: null,
        }),
      );
      const createdTeams = await manager.save(Team, teamsToSave);

      match.status = MatchStatus.IN_PROGRESS;
      await manager.save(Match, match);

      return createdTeams;
    });

    await this.invalidateMatchCaches(matchId);
    return teams;
  }

  async recordResult(
    matchId: string,
    dto: RecordMatchResultDto,
    currentUser: User,
    lang?: string,
  ): Promise<Match> {
    await this.dataSource.transaction(async (manager) => {
      const match = await manager.findOne(Match, {
        where: { id: matchId },
        relations: ['game', 'teams', 'teams.players'],
      });

      if (!match) {
        throw new NotFoundException(
          this.i18n.translate('matches.MATCH_NOT_FOUND', {
            lang,
            args: { id: matchId },
          }),
        );
      }

      this.assertOwnerOrAdmin(match, currentUser, lang);

      if (
        match.status !== MatchStatus.IN_PROGRESS ||
        !match.teams ||
        match.teams.length < 2
      ) {
        throw new BadRequestException(
          this.i18n.translate('matches.MATCH_NOT_IN_PROGRESS', { lang }),
        );
      }

      const scoresByTeamId = new Map<string, number>();
      for (const item of dto.scores) {
        if (scoresByTeamId.has(item.teamId)) {
          throw new BadRequestException(
            this.i18n.translate('matches.INVALID_RESULT_SCORES', { lang }),
          );
        }
        scoresByTeamId.set(item.teamId, item.score);
      }

      if (
        scoresByTeamId.size !== match.teams.length ||
        match.teams.some((team) => !scoresByTeamId.has(team.id))
      ) {
        throw new BadRequestException(
          this.i18n.translate('matches.INVALID_RESULT_SCORES', { lang }),
        );
      }

      let maxScore = -Infinity;
      let leaders: Team[] = [];

      for (const team of match.teams) {
        const score = scoresByTeamId.get(team.id)!;
        team.score = score;

        if (score > maxScore) {
          maxScore = score;
          leaders = [team];
        } else if (score === maxScore) {
          leaders.push(team);
        }
      }

      const isDraw = leaders.length > 1;
      if (isDraw && !match.game.allowDraw) {
        throw new BadRequestException(
          this.i18n.translate('matches.DRAW_NOT_ALLOWED', {
            lang,
            args: { game: match.game.name },
          }),
        );
      }

      await manager.save(Team, match.teams);

      match.isDraw = isDraw;
      match.winnerTeamId = isDraw ? null : leaders[0].id;
      match.winnerTeam = isDraw ? null : leaders[0];
      match.status = MatchStatus.FINISHED;
      match.finishedAt = new Date();

      await manager.save(Match, match);
    });

    await this.invalidateMatchCaches(matchId);
    return this.findOne(matchId, lang);
  }

  private assertOwnerOrAdmin(
    match: Match,
    currentUser: User,
    lang?: string,
  ): void {
    if (
      match.createdById !== currentUser.id &&
      currentUser.role !== UserRole.ADMIN
    ) {
      throw new ForbiddenException(
        this.i18n.translate('auth.ACCESS_DENIED', { lang }),
      );
    }
  }

  private async invalidateMatchCaches(id: string): Promise<void> {
    await Promise.all([
      this.cacheManager.del(CACHE_KEYS.MATCH_BY_ID(id)),
      this.cacheManager.del(CACHE_KEYS.MATCHES_ALL),
    ]);
  }

  async joinByInviteCode(
    inviteCode: string,
    currentUser: User,
    lang?: string,
  ): Promise<Match> {
    const normalized = inviteCode.trim().toUpperCase();
    const match = await this.matchesRepository.findOne({
      where: { inviteCode: normalized },
      relations: ['game', 'players'],
    });

    if (!match) {
      throw new NotFoundException(
        this.i18n.translate('matches.INVALID_INVITE_CODE', { lang }),
      );
    }

    if (
      match.status !== MatchStatus.PENDING &&
      match.status !== MatchStatus.WAITING_TEAMS
    ) {
      throw new BadRequestException(
        this.i18n.translate('matches.MATCH_ALREADY_STARTED', { lang }),
      );
    }

    const currentPlayers = match.players ?? [];
    if (currentPlayers.some((player) => player.id === currentUser.id)) {
      throw new ConflictException(
        this.i18n.translate('matches.ALREADY_IN_MATCH', { lang }),
      );
    }

    if (currentPlayers.length >= match.game.maxPlayers) {
      throw new BadRequestException(
        this.i18n.translate('matches.MATCH_FULL', { lang }),
      );
    }

    match.players = [...currentPlayers, currentUser];
    await this.matchesRepository.save(match);
    await Promise.all([
      this.cacheManager.del(CACHE_KEYS.MATCH_BY_ID(match.id)),
      this.cacheManager.del(CACHE_KEYS.MATCHES_ALL),
    ]);

    return this.findOne(match.id, lang);
  }

  private shuffleArray<T>(array: T[], seed?: string): T[] {
    const shuffled = [...array];
    const random = seed ? this.createSeededRandom(seed) : Math.random;

    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }

  private createSeededRandom(seed: string): () => number {
    // Hash FNV-1a 32-bit para inicializar o PRNG mulberry32
    let h = 2166136261 >>> 0;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    let state = h >>> 0;

    return () => {
      state += 0x6d2b79f5;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
}
