import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import { In, IsNull, Repository } from 'typeorm';
import {
  buildPaginatedResult,
  type PaginatedResult,
  type PaginationQueryDto,
} from '../common/dto/pagination-query.dto';
import type { RegisterDeviceTokenDto } from './dto/register-device-token.dto';
import { DeviceToken, PushProviderType } from './entities/device-token.entity';
import { Notification } from './entities/notification.entity';
import { NotificationType } from './enums/notification-type.enum';
import { PushProvider } from './push.provider';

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

export interface PublicDeviceToken {
  id: string;
  platform: DeviceToken['platform'];
  provider: DeviceToken['provider'];
  deviceName: string | null;
  appVersion: string | null;
  isActive: boolean;
  lastUsedAt: Date;
  createdAt: Date;
}

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification)
    private readonly notificationsRepository: Repository<Notification>,
    private readonly i18n: I18nService,
    @Optional()
    @InjectRepository(DeviceToken)
    private readonly deviceTokensRepository?: Repository<DeviceToken>,
    @Optional() private readonly pushProvider?: PushProvider,
  ) {}

  async notify(input: CreateNotificationInput): Promise<Notification> {
    const notification = this.notificationsRepository.create({
      userId: input.userId,
      type: input.type,
      title: input.title.slice(0, 140),
      body: input.body.slice(0, 500),
      actionUrl: input.actionUrl ?? null,
    });
    const saved = await this.notificationsRepository.save(notification);
    await this.dispatchPushForUsers([saved]).catch(() => {});
    return saved;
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
    const saved = await this.notificationsRepository.save(entities);
    await this.dispatchPushForUsers(saved).catch(() => {});
    return saved;
  }

  async registerDevice(
    userId: string,
    dto: RegisterDeviceTokenDto,
  ): Promise<PublicDeviceToken> {
    if (!this.deviceTokensRepository) {
      throw new NotFoundException('Device tokens repository unavailable');
    }

    const token = dto.token.trim();
    const existing = await this.deviceTokensRepository.findOne({
      where: { token },
    });

    const now = new Date();
    const provider =
      dto.provider ??
      (token.startsWith('ExponentPushToken[') ||
      token.startsWith('ExpoPushToken[')
        ? PushProviderType.EXPO
        : PushProviderType.FCM);

    if (existing) {
      existing.userId = userId;
      existing.platform = dto.platform;
      existing.provider = provider;
      existing.deviceName = dto.deviceName?.trim() ?? existing.deviceName;
      existing.appVersion = dto.appVersion?.trim() ?? existing.appVersion;
      existing.isActive = true;
      existing.lastUsedAt = now;
      const saved = await this.deviceTokensRepository.save(existing);
      return this.toPublicDevice(saved);
    }

    const created = this.deviceTokensRepository.create({
      userId,
      token,
      platform: dto.platform,
      provider,
      deviceName: dto.deviceName?.trim() ?? null,
      appVersion: dto.appVersion?.trim() ?? null,
      isActive: true,
      lastUsedAt: now,
    });
    const saved = await this.deviceTokensRepository.save(created);
    return this.toPublicDevice(saved);
  }

  async listDevices(userId: string): Promise<PublicDeviceToken[]> {
    if (!this.deviceTokensRepository) {
      return [];
    }

    const rows = await this.deviceTokensRepository.find({
      where: { userId, isActive: true },
      order: { lastUsedAt: 'DESC' },
    });
    return rows.map((row) => this.toPublicDevice(row));
  }

  async removeDevice(id: string, userId: string, lang?: string): Promise<void> {
    if (!this.deviceTokensRepository) {
      throw new NotFoundException(
        this.i18n.translate('notifications.DEVICE_NOT_FOUND', { lang }),
      );
    }

    const existing = await this.deviceTokensRepository.findOne({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException(
        this.i18n.translate('notifications.DEVICE_NOT_FOUND', { lang }),
      );
    }
    await this.deviceTokensRepository.remove(existing);
  }

  async unregisterDeviceByToken(
    userId: string,
    rawToken: string,
  ): Promise<{ unregistered: boolean }> {
    if (!this.deviceTokensRepository) {
      return { unregistered: false };
    }

    const res = await this.deviceTokensRepository.update(
      { userId, token: rawToken.trim(), isActive: true },
      { isActive: false },
    );
    return { unregistered: (res.affected ?? 0) > 0 };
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

  private async dispatchPushForUsers(
    notifications: Notification[],
  ): Promise<void> {
    if (
      !this.deviceTokensRepository ||
      !this.pushProvider ||
      notifications.length === 0
    ) {
      return;
    }

    const userIds = Array.from(new Set(notifications.map((n) => n.userId)));
    const devices = await this.deviceTokensRepository.find({
      where: { userId: In(userIds), isActive: true },
    });
    if (devices.length === 0) {
      return;
    }

    const devicesByUser = new Map<string, DeviceToken[]>();
    for (const d of devices) {
      const list = devicesByUser.get(d.userId) ?? [];
      list.push(d);
      devicesByUser.set(d.userId, list);
    }

    const invalidTokens = new Set<string>();
    for (const notification of notifications) {
      const userDevices = devicesByUser.get(notification.userId);
      if (!userDevices || userDevices.length === 0) {
        continue;
      }
      const res = await this.pushProvider.sendToDevices(userDevices, {
        title: notification.title,
        body: notification.body,
        data: {
          notificationId: notification.id,
          type: notification.type,
          ...(notification.actionUrl
            ? { actionUrl: notification.actionUrl }
            : {}),
        },
      });
      for (const bad of res.invalidTokens) {
        invalidTokens.add(bad);
      }
    }

    if (invalidTokens.size > 0) {
      await this.deviceTokensRepository.update(
        { token: In(Array.from(invalidTokens)) },
        { isActive: false },
      );
    }
  }

  private toPublicDevice(device: DeviceToken): PublicDeviceToken {
    return {
      id: device.id,
      platform: device.platform,
      provider: device.provider,
      deviceName: device.deviceName,
      appVersion: device.appVersion,
      isActive: device.isActive,
      lastUsedAt: device.lastUsedAt,
      createdAt: device.createdAt,
    };
  }
}
