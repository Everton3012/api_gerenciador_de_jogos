import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { I18nService } from 'nestjs-i18n';
import * as bcrypt from 'bcrypt';
import { AuditService } from '../audit/audit.service';
import { User } from './entities/user.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { FilterUsersQueryDto, UserSortBy } from './dto/filter-users-query.dto';
import { SortOrder } from '../common/dto/sort-order.enum';
import { UserPlan, UserProvider, UserRole } from './enums';
import { CACHE_KEYS, CACHE_TTL_MS } from '../common/constants/cache.constants';
import {
  buildPaginatedResult,
  type PaginatedResult,
} from '../common/dto/pagination-query.dto';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly i18n: I18nService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
    @Optional() private readonly auditService?: AuditService,
  ) {}

  async create(createUserDto: CreateUserDto, lang?: string): Promise<User> {
    const email = this.normalizeEmail(createUserDto.email);

    const existingUser = await this.usersRepository.findOne({
      where: { email },
    });

    if (existingUser) {
      throw new ConflictException(
        this.i18n.translate('users.EMAIL_IN_USE', { lang }),
      );
    }

    let hashedPassword: string | null = null;
    if (createUserDto.password) {
      hashedPassword = await bcrypt.hash(createUserDto.password, 10);
    }

    const user = this.usersRepository.create({
      ...createUserDto,
      email,
      password: hashedPassword,
      provider: createUserDto.provider ?? UserProvider.LOCAL,
      role: createUserDto.role ?? UserRole.USER,
      plan: createUserDto.plan ?? UserPlan.FREE,
    });

    const saved = await this.usersRepository.save(user);
    await this.cacheManager.del(CACHE_KEYS.USERS_ALL);

    return saved;
  }

  async findAll(
    filter: FilterUsersQueryDto = {},
  ): Promise<PaginatedResult<User>> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const skip = (page - 1) * limit;

    const hasFilters = Boolean(
      filter.role || filter.plan || filter.search?.trim(),
    );

    if (!hasFilters) {
      const sortBy = filter.sortBy ?? UserSortBy.CREATED_AT;
      const sortOrder = filter.sortOrder ?? SortOrder.DESC;

      const [users, total] = await this.usersRepository.findAndCount({
        where: { isActive: true, deletedAt: IsNull() },
        order: { [sortBy]: sortOrder },
        skip,
        take: limit,
      });

      return buildPaginatedResult(users, total, page, limit);
    }

    const qb = this.usersRepository
      .createQueryBuilder('user')
      .where('user.isActive = :isActive', { isActive: true })
      .andWhere('user.deletedAt IS NULL');

    if (filter.role) {
      qb.andWhere('user.role = :role', { role: filter.role });
    }
    if (filter.plan) {
      qb.andWhere('user.plan = :plan', { plan: filter.plan });
    }
    if (filter.search?.trim()) {
      const term = `%${filter.search.trim()}%`;
      qb.andWhere('(user.name ILIKE :term OR user.email ILIKE :term)', {
        term,
      });
    }

    const sortColumnMap: Record<UserSortBy, string> = {
      [UserSortBy.CREATED_AT]: 'user.createdAt',
      [UserSortBy.NAME]: 'user.name',
      [UserSortBy.EMAIL]: 'user.email',
    };
    const sortColumn = sortColumnMap[filter.sortBy ?? UserSortBy.CREATED_AT];
    const sortOrder = filter.sortOrder ?? SortOrder.DESC;

    const [users, total] = await qb
      .orderBy(sortColumn, sortOrder)
      .skip(skip)
      .take(limit)
      .getManyAndCount();

    return buildPaginatedResult(users, total, page, limit);
  }

  async findOne(id: string, lang?: string): Promise<User> {
    const cacheKey = CACHE_KEYS.USER_BY_ID(id);
    const cachedUser = await this.cacheManager.get<User>(cacheKey);

    if (cachedUser) {
      return cachedUser;
    }

    const user = await this.usersRepository.findOne({
      where: {
        id,
        deletedAt: IsNull(),
      },
    });

    if (!user) {
      throw new NotFoundException(
        this.i18n.translate('users.USER_NOT_FOUND', {
          lang,
          args: { id },
        }),
      );
    }

    await this.cacheManager.set(cacheKey, user, CACHE_TTL_MS.USER_DETAIL);
    return user;
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.usersRepository.findOne({
      where: { email: this.normalizeEmail(email), deletedAt: IsNull() },
      select: [
        'id',
        'name',
        'email',
        'password',
        'provider',
        'providerId',
        'avatarUrl',
        'username',
        'isProfilePublic',
        'role',
        'plan',
        'isActive',
        'emailVerified',
        'createdAt',
        'updatedAt',
      ],
    });
  }

  async findByProvider(
    provider: UserProvider,
    providerId: string,
  ): Promise<User | null> {
    return this.usersRepository.findOne({
      where: { provider, providerId, deletedAt: IsNull() },
    });
  }

  async updateOAuthInfo(
    id: string,
    data: {
      provider?: UserProvider;
      providerId?: string | null;
      avatarUrl?: string | null;
      emailVerified?: boolean;
    },
  ): Promise<User> {
    const user = await this.usersRepository.findOne({
      where: { id, deletedAt: IsNull() },
    });

    if (!user) {
      throw new NotFoundException(
        this.i18n.translate('users.USER_NOT_FOUND', {
          args: { id },
        }),
      );
    }

    const updatedEntity = this.usersRepository.merge(user, data);
    const saved = await this.usersRepository.save(updatedEntity);
    await this.invalidateUserCaches(id);
    return saved;
  }

  async update(
    id: string,
    updateUserDto: UpdateUserDto | UpdateProfileDto,
    lang?: string,
  ): Promise<User> {
    const user = await this.usersRepository.findOne({
      where: { id, deletedAt: IsNull() },
    });

    if (!user) {
      throw new NotFoundException(
        this.i18n.translate('users.USER_NOT_FOUND', {
          lang,
          args: { id },
        }),
      );
    }

    if (updateUserDto.email && user.provider !== UserProvider.LOCAL) {
      throw new BadRequestException(
        this.i18n.translate('users.CANNOT_CHANGE_OAUTH_EMAIL', { lang }),
      );
    }

    const payload: Partial<User> = { ...updateUserDto };
    if (updateUserDto.email) {
      const normalizedEmail = this.normalizeEmail(updateUserDto.email);
      if (normalizedEmail !== user.email) {
        const emailOwner = await this.usersRepository.findOne({
          where: { email: normalizedEmail },
          select: ['id'],
        });
        if (emailOwner && emailOwner.id !== id) {
          throw new ConflictException(
            this.i18n.translate('users.EMAIL_IN_USE', { lang }),
          );
        }
      }
      payload.email = normalizedEmail;
    }

    if ('username' in updateUserDto && updateUserDto.username) {
      const normalizedUsername = updateUserDto.username.trim().toLowerCase();
      if (normalizedUsername !== user.username) {
        const taken = await this.usersRepository.findOne({
          where: { username: normalizedUsername },
          select: ['id'],
        });
        if (taken && taken.id !== id) {
          throw new ConflictException(
            this.i18n.translate('users.USERNAME_IN_USE', { lang }),
          );
        }
      }
      payload.username = normalizedUsername;
    }

    const updatedEntity = this.usersRepository.create({
      ...user,
      ...payload,
    });
    const saved = await this.usersRepository.save(updatedEntity);

    await this.invalidateUserCaches(id, 'plan' in payload);

    return saved;
  }

  async findPublicProfile(
    username: string,
    lang?: string,
  ): Promise<{
    id: string;
    name: string;
    username: string;
    avatarUrl: string | null;
    createdAt: Date;
    stats: {
      tournamentsCreated: number;
      matchesCreated: number;
    };
    favoriteGames: Array<{ id: string; name: string; category: string }>;
  }> {
    const normalized = username.trim().toLowerCase();
    const user = await this.usersRepository.findOne({
      where: {
        username: normalized,
        isActive: true,
        isProfilePublic: true,
        deletedAt: IsNull(),
      },
      select: ['id', 'name', 'username', 'avatarUrl', 'createdAt'],
    });

    if (!user || !user.username) {
      throw new NotFoundException(
        this.i18n.translate('users.PUBLIC_PROFILE_NOT_FOUND', { lang }),
      );
    }

    const manager = this.usersRepository.manager;
    const [tournamentsRow, matchesRow, favRows] = await Promise.all([
      manager.query<Array<{ count: string }>>(
        'SELECT COUNT(*)::text AS count FROM tournaments WHERE "createdById" = $1',
        [user.id],
      ),
      manager.query<Array<{ count: string }>>(
        'SELECT COUNT(*)::text AS count FROM matches WHERE "createdById" = $1',
        [user.id],
      ),
      manager.query<Array<{ id: string; name: string; category: string }>>(
        `SELECT g.id, g.name, g.category
         FROM user_games ug
         INNER JOIN games g ON g.id = ug."gameId"
         WHERE ug."userId" = $1 AND ug."isFavorite" = true
         ORDER BY ug."updatedAt" DESC
         LIMIT 6`,
        [user.id],
      ),
    ]);

    return {
      id: user.id,
      name: user.name,
      username: user.username,
      avatarUrl: user.avatarUrl,
      createdAt: user.createdAt,
      stats: {
        tournamentsCreated: Number(tournamentsRow[0]?.count ?? 0),
        matchesCreated: Number(matchesRow[0]?.count ?? 0),
      },
      favoriteGames: favRows,
    };
  }

  async setPassword(userId: string, newPassword: string): Promise<void> {
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await this.usersRepository.update(
      { id: userId },
      { password: hashedPassword },
    );
    await this.invalidateUserCaches(userId);
  }

  async remove(id: string, lang?: string): Promise<void> {
    await this.findOne(id, lang);
    await this.usersRepository.softDelete(id);
    await this.invalidateUserCaches(id, true);
  }

  async hardDelete(id: string, lang?: string): Promise<void> {
    const user = await this.usersRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException(
        this.i18n.translate('users.USER_NOT_FOUND', {
          lang,
          args: { id },
        }),
      );
    }
    await this.usersRepository.remove(user);
    await this.invalidateUserCaches(id, true);
  }

  async changePlan(
    id: string,
    newPlan: UserPlan,
    lang?: string,
    actorId?: string,
  ): Promise<User> {
    const user = await this.usersRepository.findOne({
      where: { id, deletedAt: IsNull() },
    });

    if (!user) {
      throw new NotFoundException(
        this.i18n.translate('users.USER_NOT_FOUND', {
          lang,
          args: { id },
        }),
      );
    }

    if (user.plan === newPlan) {
      throw new BadRequestException(
        this.i18n.translate('users.ALREADY_ON_PLAN', {
          lang,
          args: { plan: newPlan },
        }),
      );
    }

    const updatedEntity = this.usersRepository.create({
      ...user,
      plan: newPlan,
    });
    const saved = await this.usersRepository.save(updatedEntity);

    await this.invalidateUserCaches(id, true);

    await this.auditService?.log({
      actorId: actorId ?? null,
      action: 'users.plan_changed',
      resourceType: 'user',
      resourceId: id,
      metadata: { from: user.plan, to: newPlan },
    });

    return saved;
  }

  async getMyActivity(
    userId: string,
    limit = 20,
  ): Promise<
    Array<{
      type: string;
      id: string;
      title: string;
      subtitle: string | null;
      actionUrl: string;
      occurredAt: string;
    }>
  > {
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);

    return this.usersRepository.manager.query(
      `
      SELECT * FROM (
        SELECT
          'play_session' AS type,
          ps.id::text AS id,
          ('Sessão de ' || ps."durationMinutes" || ' min em ' || g.name) AS title,
          ps.notes AS subtitle,
          ('/library/' || ps."userGameId") AS "actionUrl",
          ps."playedAt" AS "occurredAt"
        FROM play_sessions ps
        INNER JOIN user_games ug ON ug.id = ps."userGameId"
        INNER JOIN games g ON g.id = ug."gameId"
        WHERE ps."userId" = $1

        UNION ALL

        SELECT
          'ticket' AS type,
          tk.id::text AS id,
          ('Ingresso (' || tk.status || ') — ' || t.name) AS title,
          tk.code AS subtitle,
          ('/tournaments/' || tk."tournamentId") AS "actionUrl",
          tk."createdAt" AS "occurredAt"
        FROM tickets tk
        INNER JOIN tournaments t ON t.id = tk."tournamentId"
        WHERE tk."buyerId" = $1

        UNION ALL

        SELECT
          'tournament_created' AS type,
          t.id::text AS id,
          ('Campeonato criado: ' || t.name) AS title,
          t.status::text AS subtitle,
          ('/tournaments/' || t.id) AS "actionUrl",
          t."createdAt" AS "occurredAt"
        FROM tournaments t
        WHERE t."createdById" = $1

        UNION ALL

        SELECT
          'comment' AS type,
          c.id::text AS id,
          ('Comentário em ' || c."targetType"::text) AS title,
          LEFT(c.content, 120) AS subtitle,
          (CASE
            WHEN c."targetType"::text = 'match' THEN '/matches/'
            ELSE '/' || c."targetType"::text || 's/'
          END || c."targetId") AS "actionUrl",
          c."createdAt" AS "occurredAt"
        FROM comments c
        WHERE c."authorId" = $1 AND c."deletedAt" IS NULL

        UNION ALL

        SELECT
          'subscription' AS type,
          s.id::text AS id,
          ('Assinatura ' || s."planId" || ' (' || s.status::text || ')') AS title,
          s."couponCode" AS subtitle,
          '/billing/subscription' AS "actionUrl",
          s."createdAt" AS "occurredAt"
        FROM subscriptions s
        WHERE s."userId" = $1
      ) feed
      ORDER BY feed."occurredAt" DESC
      LIMIT $2
      `,
      [userId, safeLimit],
    );
  }

  async upgradeToEnterprise(
    id: string,
    actingUserRole: UserRole,
    lang?: string,
    actorId?: string,
  ): Promise<User> {
    if (actingUserRole !== UserRole.ADMIN) {
      throw new BadRequestException(
        this.i18n.translate('users.ENTERPRISE_REQUIRES_ADMIN', { lang }),
      );
    }

    return this.changePlan(id, UserPlan.ENTERPRISE, lang, actorId);
  }

  async validatePassword(
    plainPassword: string,
    hashedPassword: string,
  ): Promise<boolean> {
    return bcrypt.compare(plainPassword, hashedPassword);
  }

  async changePassword(
    id: string,
    oldPassword: string,
    newPassword: string,
    lang?: string,
  ): Promise<void> {
    const user = await this.usersRepository
      .createQueryBuilder('user')
      .where('user.id = :id', { id })
      .andWhere('user.deletedAt IS NULL')
      .addSelect('user.password')
      .getOne();

    if (!user) {
      throw new NotFoundException(
        this.i18n.translate('users.USER_NOT_FOUND', {
          lang,
          args: { id },
        }),
      );
    }

    if (!user.password) {
      throw new BadRequestException(
        this.i18n.translate('users.OAUTH_CANNOT_CHANGE_PASSWORD', {
          lang,
        }),
      );
    }

    const isValidPassword = await this.validatePassword(
      oldPassword,
      user.password,
    );
    if (!isValidPassword) {
      throw new BadRequestException(
        this.i18n.translate('users.WRONG_CURRENT_PASSWORD', { lang }),
      );
    }

    user.password = await bcrypt.hash(newPassword, 10);
    await this.usersRepository.save(user);

    await this.invalidateUserCaches(id);
  }

  private async invalidateUserCaches(
    id: string,
    includePlan = false,
  ): Promise<void> {
    const deletions = [
      this.cacheManager.del(CACHE_KEYS.USER_BY_ID(id)),
      this.cacheManager.del(CACHE_KEYS.USERS_ALL),
    ];

    if (includePlan) {
      deletions.push(
        this.cacheManager.del(CACHE_KEYS.USER_PLAN(id)),
        this.cacheManager.del(CACHE_KEYS.USER_UPGRADE_OPTIONS(id)),
      );
    }

    await Promise.all(deletions);
  }

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }
}
