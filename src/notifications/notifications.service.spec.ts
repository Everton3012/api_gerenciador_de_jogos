import { NotFoundException } from '@nestjs/common';
import type { I18nService } from 'nestjs-i18n';
import type { Repository } from 'typeorm';
import {
  DevicePlatform,
  type DeviceToken,
  PushProviderType,
} from './entities/device-token.entity';
import type { Notification } from './entities/notification.entity';
import { NotificationType } from './enums/notification-type.enum';
import { NotificationsService } from './notifications.service';
import type { PushProvider } from './push.provider';

describe('NotificationsService', () => {
  let service: NotificationsService;
  let repo: {
    create: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
    findAndCount: jest.Mock;
    count: jest.Mock;
    update: jest.Mock;
  };
  let i18n: { translate: jest.Mock };

  beforeEach(() => {
    repo = {
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(async (data) =>
        Array.isArray(data)
          ? data.map((d, i) => ({ id: `n-${i}`, ...d }))
          : { id: 'n-1', ...data },
      ),
      findOne: jest.fn(),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
      count: jest.fn().mockResolvedValue(2),
      update: jest.fn().mockResolvedValue({ affected: 2 }),
    };
    i18n = { translate: jest.fn((key: string) => key) };

    service = new NotificationsService(
      repo as unknown as Repository<Notification>,
      i18n as unknown as I18nService,
    );
  });

  it('creates notification and lists mine with unreadCount', async () => {
    const created = await service.notify({
      userId: 'u1',
      type: NotificationType.TICKET_CONFIRMED,
      title: 'Ingresso confirmado',
      body: 'Seu ingresso está pronto',
    });
    expect(created.id).toBe('n-1');

    const list = await service.findMine('u1', { page: 1, limit: 10 });
    expect(list.unreadCount).toBe(2);
    expect(list.meta).toEqual({ total: 0, page: 1, limit: 10, totalPages: 1 });
  });

  it('marks notification as read and throws 404 when not owned/missing', async () => {
    repo.findOne.mockResolvedValueOnce({
      id: 'n-1',
      userId: 'u1',
      readAt: null,
    });
    const updated = await service.markAsRead('n-1', 'u1');
    expect(updated.readAt).toBeInstanceOf(Date);

    repo.findOne.mockResolvedValueOnce(null);
    await expect(service.markAsRead('missing', 'u1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('marks all notifications as read', async () => {
    await expect(service.markAllAsRead('u1')).resolves.toEqual({ updated: 2 });
  });

  it('registers, lists, unregisters mobile device tokens and deactivates invalid push tokens', async () => {
    const deviceRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      find: jest.fn().mockResolvedValue([
        {
          id: 'dev-1',
          userId: 'u1',
          token: 'ExponentPushToken[abc123456789]',
          platform: DevicePlatform.ANDROID,
          provider: PushProviderType.EXPO,
          deviceName: 'Pixel 9',
          appVersion: '1.0.0',
          isActive: true,
          lastUsedAt: new Date(),
          createdAt: new Date(),
        },
      ]),
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(async (data) => ({
        id: data.id ?? 'dev-1',
        createdAt: new Date(),
        ...data,
      })),
      remove: jest.fn().mockResolvedValue(undefined),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const pushProvider = {
      sendToDevices: jest.fn().mockResolvedValue({
        sent: 0,
        invalidTokens: ['ExponentPushToken[abc123456789]'],
      }),
    };

    const mobileService = new NotificationsService(
      repo as unknown as Repository<Notification>,
      i18n as unknown as I18nService,
      deviceRepo as unknown as Repository<DeviceToken>,
      pushProvider as unknown as PushProvider,
    );

    const registered = await mobileService.registerDevice('u1', {
      token: 'ExponentPushToken[abc123456789]',
      platform: DevicePlatform.ANDROID,
      deviceName: 'Pixel 9',
    });
    expect(registered.provider).toBe(PushProviderType.EXPO);
    expect(registered).not.toHaveProperty('token');

    await mobileService.notify({
      userId: 'u1',
      type: NotificationType.TOURNAMENT_STARTED,
      title: 'Torneio iniciado',
      body: 'Hora de jogar!',
      actionUrl: '/tournaments/t1',
    });

    expect(pushProvider.sendToDevices).toHaveBeenCalledTimes(1);
    expect(deviceRepo.update).toHaveBeenCalledWith(
      expect.objectContaining({ token: expect.anything() }),
      { isActive: false },
    );

    const unreg = await mobileService.unregisterDeviceByToken(
      'u1',
      'ExponentPushToken[abc123456789]',
    );
    expect(unreg).toEqual({ unregistered: true });
  });
});
