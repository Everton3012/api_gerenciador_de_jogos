import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { I18nService } from 'nestjs-i18n';
import * as bcrypt from 'bcrypt';
import { User } from './entities/user.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UserPlan, UserProvider, UserRole } from './enums';
import { CACHE_KEYS, CACHE_TTL_MS } from '../common/constants/cache.constants';
import {
  buildPaginatedResult,
  type PaginatedResult,
  type PaginationQueryDto,
} from '../common/dto/pagination-query.dto';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly i18n: I18nService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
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
    pagination: PaginationQueryDto = {},
  ): Promise<PaginatedResult<User>> {
    const page = pagination.page ?? 1;
    const limit = pagination.limit ?? 20;
    const skip = (page - 1) * limit;

    const [users, total] = await this.usersRepository.findAndCount({
      where: { isActive: true, deletedAt: IsNull() },
      order: { createdAt: 'DESC' },
      skip,
      take: limit,
    });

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
        'role',
        'plan',
        'isActive',
        'emailVerified',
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
      payload.email = this.normalizeEmail(updateUserDto.email);
    }

    const updatedEntity = this.usersRepository.create({
      ...user,
      ...payload,
    });
    const saved = await this.usersRepository.save(updatedEntity);

    await this.invalidateUserCaches(id, 'plan' in payload);

    return saved;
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

    return saved;
  }

  async upgradeToPremium(id: string, lang?: string): Promise<User> {
    return this.changePlan(id, UserPlan.PRO, lang);
  }

  async downgradeToFree(id: string, lang?: string): Promise<User> {
    return this.changePlan(id, UserPlan.FREE, lang);
  }

  async upgradeToBasic(id: string, lang?: string): Promise<User> {
    return this.changePlan(id, UserPlan.BASIC, lang);
  }

  async upgradeToPro(id: string, lang?: string): Promise<User> {
    return this.changePlan(id, UserPlan.PRO, lang);
  }

  async upgradeToEnterprise(
    id: string,
    actingUserRole: UserRole,
    lang?: string,
  ): Promise<User> {
    if (actingUserRole !== UserRole.ADMIN) {
      throw new BadRequestException(
        this.i18n.translate('users.ENTERPRISE_REQUIRES_ADMIN', { lang }),
      );
    }

    return this.changePlan(id, UserPlan.ENTERPRISE, lang);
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
