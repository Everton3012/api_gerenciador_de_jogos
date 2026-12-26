import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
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
import { UserRole } from '../users/enums';
import { CACHE_KEYS, CACHE_TTL_MS } from '../common/constants/cache.constants';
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

    const slug = this.normalizeSlug(createGameDto.slug ?? createGameDto.name);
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
      rules: createGameDto.rules ?? null,
      isActive: true,
      createdById: currentUser.id,
    });

    return this.gamesRepository.save(game);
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

    return buildPaginatedResult(games, total, page, limit);
  }

  async findOne(id: string, lang?: string): Promise<Game> {
    const cacheKey = CACHE_KEYS.GAME_BY_ID(id);
    const cached = await this.cacheManager.get<Game>(cacheKey);

    if (cached) {
      return cached;
    }

    const game = await this.gamesRepository.findOne({
      where: { id, deletedAt: IsNull() },
    });

    if (!game) {
      throw new NotFoundException(
        this.i18n.translate('games.GAME_NOT_FOUND', { lang, args: { id } }),
      );
    }

    await this.cacheManager.set(cacheKey, game, CACHE_TTL_MS.GAMES_DETAIL);
    return game;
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

    this.assertOwnerOrAdmin(game, currentUser, lang);

    const minPlayers = updateGameDto.minPlayers ?? game.minPlayers;
    const maxPlayers = updateGameDto.maxPlayers ?? game.maxPlayers;
    const minTeams = updateGameDto.minTeams ?? game.minTeams;
    const maxTeams = updateGameDto.maxTeams ?? game.maxTeams;

    this.validateRanges(minPlayers, maxPlayers, minTeams, maxTeams, lang);

    let nextSlug = game.slug;
    if (updateGameDto.slug !== undefined) {
      nextSlug = this.normalizeSlug(updateGameDto.slug);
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
    });

    const saved = await this.gamesRepository.save(updatedEntity);
    await this.cacheManager.del(CACHE_KEYS.GAME_BY_ID(id));

    return saved;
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

    this.assertOwnerOrAdmin(game, currentUser, lang);

    await this.gamesRepository.softDelete(id);
    await this.cacheManager.del(CACHE_KEYS.GAME_BY_ID(id));
  }

  private assertOwnerOrAdmin(
    game: Game,
    currentUser: User,
    lang?: string,
  ): void {
    const isAdmin = currentUser.role === UserRole.ADMIN;
    const isOwner =
      game.createdById !== null && game.createdById === currentUser.id;

    if (!isAdmin && !isOwner) {
      throw new ForbiddenException(
        this.i18n.translate('auth.ACCESS_DENIED', { lang }),
      );
    }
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

  private normalizeSlug(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }
}
