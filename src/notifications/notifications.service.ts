import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import { IsNull, Repository } from 'typeorm';
import {
  buildPaginatedResult,
  type PaginatedResult,
  type PaginationQueryDto,
} from '../common/dto/pagination-query.dto';
import { Notification } from './entities/notification.entity';
import { NotificationType } from './enums/notification-type.enum';

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  actionUrl?: string | null;
}

export interface NotificationsListResponse extends PaginatedResult<Notification> {
  unreadCount: number;
}

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification)
    private readonly notificationsRepository: Repository<Notification>,
    private readonly i18n: I18nService,
  ) {}

  async notify(input: CreateNotificationInput): Promise<Notification> {
    const notification = this.notificationsRepository.create({
      userId: input.userId,
      type: input.type,
      title: input.title.slice(0, 140),
      body: input.body.slice(0, 500),
      actionUrl: input.actionUrl ?? null,
    });
    return this.notificationsRepository.save(notification);
  }

  async notifyMany(inputs: CreateNotificationInput[]): Promise<Notification[]> {
    if (inputs.length === 0) {
      return [];
    }
    const entities = inputs.map((input) =>
      this.notificationsRepository.create({
        userId: input.userId,
        type: input.type,
        title: input.title.slice(0, 140),
        body: input.body.slice(0, 500),
        actionUrl: input.actionUrl ?? null,
      }),
    );
    return this.notificationsRepository.save(entities);
  }

  async findMine(
    userId: string,
    pagination: PaginationQueryDto = {},
  ): Promise<NotificationsListResponse> {
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 20;
    const skip = (page - 1) * limit;

    const [[items, total], unreadCount] = await Promise.all([
      this.notificationsRepository.findAndCount({
        where: { userId },
        order: { createdAt: 'DESC' },
        skip,
        take: limit,
      }),
      this.notificationsRepository.count({
        where: { userId, readAt: IsNull() },
      }),
    ]);

    return {
      ...buildPaginatedResult(items, total, page, limit),
      unreadCount,
    };
  }

  async markAsRead(
    id: string,
    userId: string,
    lang?: string,
  ): Promise<Notification> {
    const notification = await this.notificationsRepository.findOne({
      where: { id, userId },
    });

    if (!notification) {
      throw new NotFoundException(
        this.i18n.translate('notifications.NOTIFICATION_NOT_FOUND', {
          lang,
          args: { id },
        }),
      );
    }

    if (!notification.readAt) {
      notification.readAt = new Date();
      return this.notificationsRepository.save(notification);
    }

    return notification;
  }

  async markAllAsRead(userId: string): Promise<{ updated: number }> {
    const result = await this.notificationsRepository.update(
      { userId, readAt: IsNull() },
      { readAt: new Date() },
    );

    return { updated: result.affected ?? 0 };
  }
}
