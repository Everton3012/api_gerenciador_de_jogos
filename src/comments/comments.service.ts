import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import { DataSource, IsNull, Repository } from 'typeorm';
import {
  buildPaginatedResult,
  type PaginatedResult,
} from '../common/dto/pagination-query.dto';
import { Game } from '../games/entities/game.entity';
import { Match } from '../matches/entities/match.entity';
import { NotificationType } from '../notifications/enums/notification-type.enum';
import { NotificationsService } from '../notifications/notifications.service';
import { Tournament } from '../tournaments/entities/tournament.entity';
import type { User } from '../users/entities/user.entity';
import { UserRole } from '../users/enums';
import { CreateCommentDto } from './dto/create-comment.dto';
import { FilterCommentsQueryDto } from './dto/filter-comments-query.dto';
import { UpdateCommentDto } from './dto/update-comment.dto';
import { Comment } from './entities/comment.entity';
import { CommentTargetType } from './enums/comment-target-type.enum';

interface TargetInfo {
  ownerId: string | null;
  label: string;
  actionUrl: string;
}

@Injectable()
export class CommentsService {
  constructor(
    @InjectRepository(Comment)
    private readonly commentsRepository: Repository<Comment>,
    private readonly dataSource: DataSource,
    private readonly notificationsService: NotificationsService,
    private readonly i18n: I18nService,
  ) {}

  async create(
    dto: CreateCommentDto,
    currentUser: User,
    lang?: string,
  ): Promise<Comment> {
    const target = await this.resolveTarget(dto.targetType, dto.targetId, lang);

    let parentAuthorId: string | null = null;
    if (dto.parentId) {
      const parent = await this.commentsRepository.findOne({
        where: { id: dto.parentId, deletedAt: IsNull() },
      });

      if (
        !parent ||
        parent.targetType !== dto.targetType ||
        parent.targetId !== dto.targetId
      ) {
        throw new BadRequestException(
          this.i18n.translate('comments.INVALID_PARENT_COMMENT', { lang }),
        );
      }

      if (parent.parentId !== null) {
        throw new BadRequestException(
          this.i18n.translate('comments.MAX_REPLY_DEPTH', { lang }),
        );
      }

      parentAuthorId = parent.authorId;
    }

    const comment = this.commentsRepository.create({
      targetType: dto.targetType,
      targetId: dto.targetId,
      authorId: currentUser.id,
      parentId: dto.parentId ?? null,
      content: dto.content.trim(),
    });

    const saved = await this.commentsRepository.save(comment);

    const recipientId = parentAuthorId ?? target.ownerId;
    if (recipientId && recipientId !== currentUser.id) {
      await this.notificationsService
        .notify({
          userId: recipientId,
          type: NotificationType.NEW_COMMENT,
          title: parentAuthorId
            ? `${currentUser.name} respondeu seu comentário`
            : `Novo comentário em ${target.label}`,
          body: saved.content.slice(0, 180),
          actionUrl: target.actionUrl,
        })
        .catch(() => {
          // Notificação não deve quebrar criação do comentário
        });
    }

    const withAuthor = await this.commentsRepository
      .createQueryBuilder('comment')
      .leftJoin('comment.author', 'author')
      .addSelect([
        'author.id',
        'author.name',
        'author.avatarUrl',
        'author.role',
      ])
      .where('comment.id = :id', { id: saved.id })
      .getOne();

    return withAuthor ?? saved;
  }

  async findByTarget(
    filter: FilterCommentsQueryDto,
  ): Promise<PaginatedResult<Comment>> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const skip = (page - 1) * limit;

    const [items, total] = await this.commentsRepository
      .createQueryBuilder('comment')
      .leftJoin('comment.author', 'author')
      .addSelect([
        'author.id',
        'author.name',
        'author.avatarUrl',
        'author.role',
      ])
      .where('comment.targetType = :targetType', {
        targetType: filter.targetType,
      })
      .andWhere('comment.targetId = :targetId', { targetId: filter.targetId })
      .andWhere('comment.deletedAt IS NULL')
      .orderBy('comment.createdAt', 'DESC')
      .skip(skip)
      .take(limit)
      .getManyAndCount();

    return buildPaginatedResult(items, total, page, limit);
  }

  async update(
    id: string,
    dto: UpdateCommentDto,
    currentUser: User,
    lang?: string,
  ): Promise<Comment> {
    const comment = await this.commentsRepository.findOne({
      where: { id, deletedAt: IsNull() },
    });

    if (!comment) {
      throw new NotFoundException(
        this.i18n.translate('comments.COMMENT_NOT_FOUND', {
          lang,
          args: { id },
        }),
      );
    }

    if (comment.authorId !== currentUser.id) {
      throw new ForbiddenException(
        this.i18n.translate('auth.ACCESS_DENIED', { lang }),
      );
    }

    comment.content = dto.content.trim();
    return this.commentsRepository.save(comment);
  }

  async remove(id: string, currentUser: User, lang?: string): Promise<void> {
    const comment = await this.commentsRepository.findOne({
      where: { id, deletedAt: IsNull() },
    });

    if (!comment) {
      throw new NotFoundException(
        this.i18n.translate('comments.COMMENT_NOT_FOUND', {
          lang,
          args: { id },
        }),
      );
    }

    const isAuthor = comment.authorId === currentUser.id;
    const isAdmin = currentUser.role === UserRole.ADMIN;
    let isTargetOwner = false;

    if (!isAuthor && !isAdmin) {
      const target = await this.resolveTarget(
        comment.targetType,
        comment.targetId,
        lang,
      ).catch(() => null);
      isTargetOwner = Boolean(target && target.ownerId === currentUser.id);
    }

    if (!isAuthor && !isAdmin && !isTargetOwner) {
      throw new ForbiddenException(
        this.i18n.translate('auth.ACCESS_DENIED', { lang }),
      );
    }

    await this.commentsRepository.softRemove(comment);
  }

  private async resolveTarget(
    targetType: CommentTargetType,
    targetId: string,
    lang?: string,
  ): Promise<TargetInfo> {
    if (targetType === CommentTargetType.TOURNAMENT) {
      const t = await this.dataSource.getRepository(Tournament).findOne({
        where: { id: targetId },
        select: ['id', 'name', 'createdById'],
      });
      if (!t) {
        throw new NotFoundException(
          this.i18n.translate('comments.TARGET_NOT_FOUND', { lang }),
        );
      }
      return {
        ownerId: t.createdById,
        label: t.name,
        actionUrl: `/tournaments/${t.id}`,
      };
    }

    if (targetType === CommentTargetType.GAME) {
      const g = await this.dataSource.getRepository(Game).findOne({
        where: { id: targetId },
        select: ['id', 'name', 'createdById'],
      });
      if (!g) {
        throw new NotFoundException(
          this.i18n.translate('comments.TARGET_NOT_FOUND', { lang }),
        );
      }
      return {
        ownerId: g.createdById,
        label: g.name,
        actionUrl: `/games/${g.id}`,
      };
    }

    const m = await this.dataSource.getRepository(Match).findOne({
      where: { id: targetId },
      select: ['id', 'createdById'],
    });
    if (!m) {
      throw new NotFoundException(
        this.i18n.translate('comments.TARGET_NOT_FOUND', { lang }),
      );
    }
    return {
      ownerId: m.createdById,
      label: 'partida',
      actionUrl: `/matches/${m.id}`,
    };
  }
}
