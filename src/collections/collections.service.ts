import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import { Repository } from 'typeorm';
import {
  buildPaginatedResult,
  type PaginatedResult,
  type PaginationQueryDto,
} from '../common/dto/pagination-query.dto';
import { GamesService } from '../games/games.service';
import type { User } from '../users/entities/user.entity';
import { AddCollectionItemDto } from './dto/add-collection-item.dto';
import { CreateCollectionDto } from './dto/create-collection.dto';
import { UpdateCollectionDto } from './dto/update-collection.dto';
import { CollectionItem } from './entities/collection-item.entity';
import { Collection } from './entities/collection.entity';

@Injectable()
export class CollectionsService {
  constructor(
    @InjectRepository(Collection)
    private readonly collectionsRepository: Repository<Collection>,
    @InjectRepository(CollectionItem)
    private readonly itemsRepository: Repository<CollectionItem>,
    private readonly gamesService: GamesService,
    private readonly i18n: I18nService,
  ) {}

  async create(
    dto: CreateCollectionDto,
    currentUser: User,
    lang?: string,
  ): Promise<Collection> {
    const slug = this.normalizeSlug(dto.slug ?? dto.name);

    const existing = await this.collectionsRepository.findOne({
      where: { userId: currentUser.id, slug },
    });
    if (existing) {
      throw new ConflictException(
        this.i18n.translate('collections.SLUG_ALREADY_EXISTS', { lang }),
      );
    }

    const collection = this.collectionsRepository.create({
      userId: currentUser.id,
      name: dto.name.trim(),
      slug,
      description: dto.description?.trim() ?? null,
      isPublic: dto.isPublic ?? false,
    });

    const saved = await this.collectionsRepository.save(collection);
    return this.findOne(saved.id, currentUser, lang);
  }

  async findMine(
    pagination: PaginationQueryDto,
    currentUser: User,
  ): Promise<PaginatedResult<Collection>> {
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 20;
    const skip = (page - 1) * limit;

    const [items, total] = await this.collectionsRepository.findAndCount({
      where: { userId: currentUser.id },
      relations: ['items', 'items.game'],
      relationLoadStrategy: 'query',
      order: { updatedAt: 'DESC' },
      skip,
      take: limit,
    });

    return buildPaginatedResult(items, total, page, limit);
  }

  async findPublic(
    pagination: PaginationQueryDto,
  ): Promise<PaginatedResult<Collection>> {
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 20;
    const skip = (page - 1) * limit;

    const [items, total] = await this.collectionsRepository
      .createQueryBuilder('collection')
      .leftJoin('collection.user', 'owner')
      .addSelect([
        'owner.id',
        'owner.name',
        'owner.username',
        'owner.avatarUrl',
      ])
      .loadRelationCountAndMap('collection.itemsCount', 'collection.items')
      .where('collection.isPublic = :isPublic', { isPublic: true })
      .orderBy('collection.updatedAt', 'DESC')
      .skip(skip)
      .take(limit)
      .getManyAndCount();

    return buildPaginatedResult(items, total, page, limit);
  }

  async findOne(
    id: string,
    currentUser: User | null,
    lang?: string,
  ): Promise<Collection> {
    const collection = await this.collectionsRepository
      .createQueryBuilder('collection')
      .leftJoin('collection.user', 'owner')
      .addSelect([
        'owner.id',
        'owner.name',
        'owner.username',
        'owner.avatarUrl',
      ])
      .leftJoinAndSelect('collection.items', 'items')
      .leftJoinAndSelect('items.game', 'game')
      .where('collection.id = :id', { id })
      .orderBy('items.position', 'ASC')
      .addOrderBy('items.createdAt', 'ASC')
      .getOne();

    if (!collection) {
      throw new NotFoundException(
        this.i18n.translate('collections.COLLECTION_NOT_FOUND', {
          lang,
          args: { id },
        }),
      );
    }

    if (!collection.isPublic && collection.userId !== currentUser?.id) {
      throw new ForbiddenException(
        this.i18n.translate('auth.ACCESS_DENIED', { lang }),
      );
    }

    return collection;
  }

  async update(
    id: string,
    dto: UpdateCollectionDto,
    currentUser: User,
    lang?: string,
  ): Promise<Collection> {
    const collection = await this.findOwnedOrFail(id, currentUser, lang);

    if (dto.slug !== undefined) {
      const nextSlug = this.normalizeSlug(dto.slug);
      if (nextSlug !== collection.slug) {
        const conflict = await this.collectionsRepository.findOne({
          where: { userId: currentUser.id, slug: nextSlug },
        });
        if (conflict) {
          throw new ConflictException(
            this.i18n.translate('collections.SLUG_ALREADY_EXISTS', { lang }),
          );
        }
        collection.slug = nextSlug;
      }
    }

    collection.name =
      dto.name !== undefined ? dto.name.trim() : collection.name;
    collection.description =
      dto.description !== undefined
        ? dto.description.trim()
        : collection.description;
    collection.isPublic = dto.isPublic ?? collection.isPublic;

    await this.collectionsRepository.save(collection);
    return this.findOne(id, currentUser, lang);
  }

  async remove(id: string, currentUser: User, lang?: string): Promise<void> {
    const collection = await this.findOwnedOrFail(id, currentUser, lang);
    await this.collectionsRepository.remove(collection);
  }

  async addItem(
    collectionId: string,
    dto: AddCollectionItemDto,
    currentUser: User,
    lang?: string,
  ): Promise<CollectionItem> {
    await this.findOwnedOrFail(collectionId, currentUser, lang);
    const game = await this.gamesService.findOne(dto.gameId, lang);

    const existing = await this.itemsRepository.findOne({
      where: { collectionId, gameId: game.id },
    });
    if (existing) {
      throw new ConflictException(
        this.i18n.translate('collections.GAME_ALREADY_IN_COLLECTION', { lang }),
      );
    }

    const item = this.itemsRepository.create({
      collectionId,
      gameId: game.id,
      position: dto.position ?? 0,
      note: dto.note?.trim() ?? null,
    });

    return this.itemsRepository.save(item);
  }

  async removeItem(
    collectionId: string,
    gameId: string,
    currentUser: User,
    lang?: string,
  ): Promise<void> {
    await this.findOwnedOrFail(collectionId, currentUser, lang);
    const item = await this.itemsRepository.findOne({
      where: { collectionId, gameId },
    });

    if (!item) {
      throw new NotFoundException(
        this.i18n.translate('collections.ITEM_NOT_FOUND', { lang }),
      );
    }

    await this.itemsRepository.remove(item);
  }

  private async findOwnedOrFail(
    id: string,
    currentUser: User,
    lang?: string,
  ): Promise<Collection> {
    const collection = await this.collectionsRepository.findOne({
      where: { id },
    });
    if (!collection) {
      throw new NotFoundException(
        this.i18n.translate('collections.COLLECTION_NOT_FOUND', {
          lang,
          args: { id },
        }),
      );
    }
    if (collection.userId !== currentUser.id) {
      throw new ForbiddenException(
        this.i18n.translate('auth.ACCESS_DENIED', { lang }),
      );
    }
    return collection;
  }

  private normalizeSlug(raw: string): string {
    return raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 120);
  }
}
