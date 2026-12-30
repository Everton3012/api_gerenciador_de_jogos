import { NotFoundException } from '@nestjs/common';
import type { I18nService } from 'nestjs-i18n';
import type { Repository } from 'typeorm';
import type { Notification } from './entities/notification.entity';
import { NotificationType } from './enums/notification-type.enum';
import { NotificationsService } from './notifications.service';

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
});
