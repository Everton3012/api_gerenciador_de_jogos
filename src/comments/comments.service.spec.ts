import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { I18nService } from 'nestjs-i18n';
import type { DataSource, Repository } from 'typeorm';
import type { NotificationsService } from '../notifications/notifications.service';
import type { User } from '../users/entities/user.entity';
import { UserPlan, UserProvider, UserRole } from '../users/enums';
import { CommentsService } from './comments.service';
import type { Comment } from './entities/comment.entity';
import { CommentTargetType } from './enums/comment-target-type.enum';

function makeUser(id: string, role: UserRole = UserRole.USER): User {
  return {
    id,
    name: `User ${id}`,
    email: `${id}@example.com`,
    password: null,
    provider: UserProvider.LOCAL,
    providerId: null,
    avatarUrl: null,
    username: null,
    isProfilePublic: true,
    emailVerified: true,
    isActive: true,
    role,
    plan: UserPlan.FREE,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe('CommentsService', () => {
  let service: CommentsService;
  let repo: {
    create: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
    softRemove: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let targetRepo: { findOne: jest.Mock };
  let dataSource: { getRepository: jest.Mock };
  let notificationsService: { notify: jest.Mock };
  let i18n: { translate: jest.Mock };

  beforeEach(() => {
    const qb = {
      leftJoin: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
      getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
    };

    repo = {
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(async (data) => ({ id: data.id ?? 'c-1', ...data })),
      findOne: jest.fn(),
      softRemove: jest.fn().mockResolvedValue(undefined),
      createQueryBuilder: jest.fn(() => qb),
    };
    targetRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 't-1',
        name: 'Copa Teste',
        createdById: 'owner-1',
      }),
    };
    dataSource = {
      getRepository: jest.fn(() => targetRepo),
    };
    notificationsService = {
      notify: jest.fn().mockResolvedValue({}),
    };
    i18n = { translate: jest.fn((key: string) => key) };

    service = new CommentsService(
      repo as unknown as Repository<Comment>,
      dataSource as unknown as DataSource,
      notificationsService as unknown as NotificationsService,
      i18n as unknown as I18nService,
    );
  });

  it('creates a comment and notifies the tournament owner', async () => {
    const res = await service.create(
      {
        targetType: CommentTargetType.TOURNAMENT,
        targetId: 't-1',
        content: 'Bora jogar!',
      },
      makeUser('player-1'),
    );

    expect(res.id).toBe('c-1');
    expect(notificationsService.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'owner-1',
        actionUrl: '/tournaments/t-1',
      }),
    );
  });

  it('rejects replying to a nested reply (max 1 level)', async () => {
    repo.findOne.mockResolvedValueOnce({
      id: 'parent-reply',
      targetType: CommentTargetType.TOURNAMENT,
      targetId: 't-1',
      parentId: 'root-comment',
    });

    await expect(
      service.create(
        {
          targetType: CommentTargetType.TOURNAMENT,
          targetId: 't-1',
          parentId: 'parent-reply',
          content: 'Segundo nível',
        },
        makeUser('player-2'),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('prevents non-author non-owner non-admin from deleting a comment', async () => {
    repo.findOne.mockResolvedValueOnce({
      id: 'c-1',
      authorId: 'author-1',
      targetType: CommentTargetType.TOURNAMENT,
      targetId: 't-1',
    });

    await expect(
      service.remove('c-1', makeUser('stranger-1')),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows tournament owner to moderate (soft-delete) a comment', async () => {
    repo.findOne.mockResolvedValueOnce({
      id: 'c-1',
      authorId: 'author-1',
      targetType: CommentTargetType.TOURNAMENT,
      targetId: 't-1',
    });

    await service.remove('c-1', makeUser('owner-1'));
    expect(repo.softRemove).toHaveBeenCalled();
  });
});
