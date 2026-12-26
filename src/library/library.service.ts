import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { I18nService } from 'nestjs-i18n';
import { UserGame } from './entities/user-game.entity';
import { AddToLibraryDto } from './dto/add-to-library.dto';
import { UpdateLibraryItemDto } from './dto/update-library-item.dto';
import {
  FilterLibraryQueryDto,
  LibrarySortBy,
} from './dto/filter-library-query.dto';
import { LibraryStatus } from './enums/library-status.enum';
import { GamesService } from '../games/games.service';
import { User } from '../users/entities/user.entity';
import { SortOrder } from '../common/dto/sort-order.enum';
import {
  buildPaginatedResult,
  type PaginatedResult,
} from '../common/dto/pagination-query.dto';

@Injectable()
export class LibraryService {
  constructor(
    @InjectRepository(UserGame)
    private readonly userGamesRepository: Repository<UserGame>,
    private readonly gamesService: GamesService,
    private readonly i18n: I18nService,
  ) {}

  async add(
    dto: AddToLibraryDto,
    currentUser: User,
    lang?: string,
  ): Promise<UserGame> {
    const game = await this.gamesService.findOne(dto.gameId, lang);

    const existing = await this.userGamesRepository.findOne({
      where: { userId: currentUser.id, gameId: game.id },
    });

    if (existing) {
      throw new ConflictException(
        this.i18n.translate('library.GAME_ALREADY_IN_LIBRARY', { lang }),
      );
    }

    const status = dto.status ?? LibraryStatus.BACKLOG;
    const now = new Date();
    const progressPercent =
      dto.progressPercent ?? (status === LibraryStatus.COMPLETED ? 100 : 0);

    const entry = this.userGamesRepository.create({
      userId: currentUser.id,
      gameId: game.id,
      status,
      platform: dto.platform?.trim() ?? null,
      personalRating: dto.personalRating ?? null,
      playtimeMinutes: dto.playtimeMinutes ?? 0,
      progressPercent,
      isFavorite: dto.isFavorite ?? false,
      notes: dto.notes?.trim() ?? null,
      startedAt:
        status === LibraryStatus.PLAYING || status === LibraryStatus.COMPLETED
          ? now
          : null,
      completedAt: status === LibraryStatus.COMPLETED ? now : null,
    });

    const saved = await this.userGamesRepository.save(entry);
    return this.findOne(saved.id, currentUser, lang);
  }

  async findAll(
    filter: FilterLibraryQueryDto,
    currentUser: User,
  ): Promise<PaginatedResult<UserGame>> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const skip = (page - 1) * limit;

    const qb = this.userGamesRepository
      .createQueryBuilder('entry')
      .leftJoinAndSelect('entry.game', 'game')
      .where('entry.userId = :userId', { userId: currentUser.id });

    if (filter.status) {
      qb.andWhere('entry.status = :status', { status: filter.status });
    }

    if (filter.isFavorite !== undefined) {
      qb.andWhere('entry.isFavorite = :isFavorite', {
        isFavorite: filter.isFavorite,
      });
    }

    if (filter.platform?.trim()) {
      qb.andWhere('entry.platform ILIKE :platform', {
        platform: `%${filter.platform.trim()}%`,
      });
    }

    if (filter.search?.trim()) {
      qb.andWhere('game.name ILIKE :search', {
        search: `%${filter.search.trim()}%`,
      });
    }

    const sortMap: Record<LibrarySortBy, string> = {
      [LibrarySortBy.UPDATED_AT]: 'entry.updatedAt',
      [LibrarySortBy.CREATED_AT]: 'entry.createdAt',
      [LibrarySortBy.PERSONAL_RATING]: 'entry.personalRating',
      [LibrarySortBy.PLAYTIME_MINUTES]: 'entry.playtimeMinutes',
      [LibrarySortBy.PROGRESS_PERCENT]: 'entry.progressPercent',
    };
    const sortColumn = sortMap[filter.sortBy ?? LibrarySortBy.UPDATED_AT];
    const sortOrder = filter.sortOrder ?? SortOrder.DESC;

    const [items, total] = await qb
      .orderBy(sortColumn, sortOrder)
      .skip(skip)
      .take(limit)
      .getManyAndCount();

    return buildPaginatedResult(items, total, page, limit);
  }

  async findOne(
    id: string,
    currentUser: User,
    lang?: string,
  ): Promise<UserGame> {
    const entry = await this.userGamesRepository.findOne({
      where: { id, userId: currentUser.id },
      relations: ['game'],
    });

    if (!entry) {
      throw new NotFoundException(
        this.i18n.translate('library.ITEM_NOT_FOUND', {
          lang,
          args: { id },
        }),
      );
    }

    return entry;
  }

  async update(
    id: string,
    dto: UpdateLibraryItemDto,
    currentUser: User,
    lang?: string,
  ): Promise<UserGame> {
    const entry = await this.findOne(id, currentUser, lang);
    const nextStatus = dto.status ?? entry.status;
    const now = new Date();

    let startedAt = entry.startedAt;
    let completedAt = entry.completedAt;
    let progressPercent = dto.progressPercent ?? entry.progressPercent;

    if (nextStatus === LibraryStatus.PLAYING && !startedAt) {
      startedAt = now;
    }

    if (nextStatus === LibraryStatus.COMPLETED) {
      if (!startedAt) startedAt = now;
      if (!completedAt) completedAt = now;
      if (dto.progressPercent === undefined) progressPercent = 100;
    }

    const updated = this.userGamesRepository.create({
      ...entry,
      status: nextStatus,
      platform:
        dto.platform !== undefined ? dto.platform.trim() : entry.platform,
      personalRating:
        dto.personalRating !== undefined
          ? dto.personalRating
          : entry.personalRating,
      playtimeMinutes: dto.playtimeMinutes ?? entry.playtimeMinutes,
      progressPercent,
      isFavorite: dto.isFavorite ?? entry.isFavorite,
      notes: dto.notes !== undefined ? dto.notes.trim() : entry.notes,
      startedAt,
      completedAt,
    });

    await this.userGamesRepository.save(updated);
    return this.findOne(id, currentUser, lang);
  }

  async remove(id: string, currentUser: User, lang?: string): Promise<void> {
    const entry = await this.findOne(id, currentUser, lang);
    await this.userGamesRepository.remove(entry);
  }
}
