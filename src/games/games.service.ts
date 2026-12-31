import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { I18nService } from 'nestjs-i18n';
import { Game } from './entities/game.entity';
import { CreateGameDto } from './dto/create-game.dto';
import { UpdateGameDto } from './dto/update-game.dto';
import { FilterGamesQueryDto, GameSortBy } from './dto/filter-games-query.dto';
import { SortOrder } from '../common/dto/sort-order.enum';
import { User } from '../users/entities/user.entity';
import { CACHE_KEYS, CACHE_TTL_MS } from '../common/constants/cache.constants';
import {
  RULE_TYPES_CATALOG,
  normalizeStructuredRules,
  type RuleTypeDefinition,
} from '../common/dto/structured-rule.dto';
import { assertOwnerOrAdmin } from '../common/utils/ownership.util';
import { normalizeSlug } from '../common/utils/string.util';
import {
  buildPaginatedResult,
  type PaginatedResult,
} from '../common/dto/pagination-query.dto';

@Injectable()
export class GamesService {
  constructor(
    @InjectRepository(Game)
    private readonly gamesRepository: Repository<Game>,
    private readonly i18n: I18nService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {}

  async create(
    createGameDto: CreateGameDto,
    currentUser: User,
    lang?: string,
  ): Promise<Game> {
    const minPlayers = createGameDto.minPlayers ?? 2;
    const maxPlayers = createGameDto.maxPlayers ?? 20;
    const minTeams = createGameDto.minTeams ?? 2;
    const maxTeams = createGameDto.maxTeams ?? 2;

    this.validateRanges(minPlayers, maxPlayers, minTeams, maxTeams, lang);

    const slug = normalizeSlug(createGameDto.slug ?? createGameDto.name);
    await this.ensureUniqueSlug(slug, undefined, lang);

    const game = this.gamesRepository.create({
      name: createGameDto.name.trim(),
      slug,
      description: createGameDto.description?.trim() ?? null,
      category: createGameDto.category,
      scoringType: createGameDto.scoringType,
      minPlayers,
      maxPlayers,
      minTeams,
      maxTeams,
      allowDraw: createGameDto.allowDraw ?? true,
      rules: normalizeStructuredRules(createGameDto.rules),
      isActive: true,
      createdById: currentUser.id,
    });

    const saved = await this.gamesRepository.save(game);
    return this.formatGame(saved);
  }

  getRuleTypes(): RuleTypeDefinition[] {
    return RULE_TYPES_CATALOG;
  }

  async findAll(
    filter: FilterGamesQueryDto = {},
  ): Promise<PaginatedResult<Game>> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const skip = (page - 1) * limit;

    const qb = this.gamesRepository
      .createQueryBuilder('game')
      .where('game.isActive = :isActive', { isActive: true })
      .andWhere('game.deletedAt IS NULL');

    if (filter.category) {
      qb.andWhere('game.category = :category', { category: filter.category });
    }

    if (filter.scoringType) {
      qb.andWhere('game.scoringType = :scoringType', {
        scoringType: filter.scoringType,
      });
    }

    if (filter.search?.trim()) {
      const term = `%${filter.search.trim()}%`;
      qb.andWhere('(game.name ILIKE :term OR game.description ILIKE :term)', {
        term,
      });
    }

    const sortColumnMap: Record<GameSortBy, string> = {
      [GameSortBy.NAME]: 'game.name',
      [GameSortBy.CREATED_AT]: 'game.createdAt',
      [GameSortBy.CATEGORY]: 'game.category',
      [GameSortBy.MIN_PLAYERS]: 'game.minPlayers',
    };
    const sortColumn = sortColumnMap[filter.sortBy ?? GameSortBy.NAME];
    const sortOrder = filter.sortOrder ?? SortOrder.ASC;

    const [games, total] = await qb
      .orderBy(sortColumn, sortOrder)
      .skip(skip)
      .take(limit)
      .getManyAndCount();

    return buildPaginatedResult(
      games.map((g) => this.formatGame(g)),
      total,
      page,
      limit,
    );
  }

  async findOne(id: string, lang?: string): Promise<Game> {
    const cacheKey = CACHE_KEYS.GAME_BY_ID(id);
    const cached = await this.cacheManager.get<Game>(cacheKey);

    if (cached) {
      return this.formatGame(cached);
    }

    const game = await this.gamesRepository.findOne({
      where: { id, deletedAt: IsNull() },
    });

    if (!game) {
      throw new NotFoundException(
        this.i18n.translate('games.GAME_NOT_FOUND', { lang, args: { id } }),
      );
    }

    const formatted = this.formatGame(game);
    await this.cacheManager.set(cacheKey, formatted, CACHE_TTL_MS.GAMES_DETAIL);
    return formatted;
  }

  async update(
    id: string,
    updateGameDto: UpdateGameDto,
    currentUser: User,
    lang?: string,
  ): Promise<Game> {
    const game = await this.gamesRepository.findOne({
      where: { id, deletedAt: IsNull() },
    });

    if (!game) {
      throw new NotFoundException(
        this.i18n.translate('games.GAME_NOT_FOUND', { lang, args: { id } }),
      );
    }

    assertOwnerOrAdmin(game.createdById, currentUser, this.i18n, lang);

    const minPlayers = updateGameDto.minPlayers ?? game.minPlayers;
    const maxPlayers = updateGameDto.maxPlayers ?? game.maxPlayers;
    const minTeams = updateGameDto.minTeams ?? game.minTeams;
    const maxTeams = updateGameDto.maxTeams ?? game.maxTeams;

    this.validateRanges(minPlayers, maxPlayers, minTeams, maxTeams, lang);

    let nextSlug = game.slug;
    if (updateGameDto.slug !== undefined) {
      nextSlug = normalizeSlug(updateGameDto.slug);
      await this.ensureUniqueSlug(nextSlug, game.id, lang);
    }

    const updatedEntity = this.gamesRepository.create({
      ...game,
      ...updateGameDto,
      name:
        updateGameDto.name !== undefined
          ? updateGameDto.name.trim()
          : game.name,
      slug: nextSlug,
      description:
        updateGameDto.description !== undefined
          ? updateGameDto.description.trim()
          : game.description,
      rules:
        updateGameDto.rules !== undefined
          ? normalizeStructuredRules(updateGameDto.rules)
          : normalizeStructuredRules(game.rules),
    });

    const saved = await this.gamesRepository.save(updatedEntity);
    await this.cacheManager.del(CACHE_KEYS.GAME_BY_ID(id));

    return this.formatGame(saved);
  }

  async remove(id: string, currentUser: User, lang?: string): Promise<void> {
    const game = await this.gamesRepository.findOne({
      where: { id, deletedAt: IsNull() },
    });

    if (!game) {
      throw new NotFoundException(
        this.i18n.translate('games.GAME_NOT_FOUND', { lang, args: { id } }),
      );
    }

    assertOwnerOrAdmin(game.createdById, currentUser, this.i18n, lang);

    await this.gamesRepository.softDelete(id);
    await this.cacheManager.del(CACHE_KEYS.GAME_BY_ID(id));
  }

  private formatGame(game: Game): Game {
    return {
      ...game,
      rules: normalizeStructuredRules(game.rules),
    };
  }

  private validateRanges(
    minPlayers: number,
    maxPlayers: number,
    minTeams: number,
    maxTeams: number,
    lang?: string,
  ): void {
    if (maxPlayers < minPlayers) {
      throw new BadRequestException(
        this.i18n.translate('games.INVALID_PLAYER_RANGE', { lang }),
      );
    }

    if (maxTeams < minTeams) {
      throw new BadRequestException(
        this.i18n.translate('games.INVALID_TEAM_RANGE', { lang }),
      );
    }
  }

  private async ensureUniqueSlug(
    slug: string,
    ignoreId?: string,
    lang?: string,
  ): Promise<void> {
    const existing = await this.gamesRepository.findOne({ where: { slug } });
    if (existing && existing.id !== ignoreId) {
      throw new ConflictException(
        this.i18n.translate('games.GAME_SLUG_IN_USE', {
          lang,
          args: { slug },
        }),
      );
    }
  }
}
