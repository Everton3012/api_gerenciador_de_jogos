import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, MoreThanOrEqual, Repository } from 'typeorm';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { I18nService } from 'nestjs-i18n';
import { AuditService } from '../audit/audit.service';
import {
  buildPaginatedResult,
  type PaginatedResult,
} from '../common/dto/pagination-query.dto';
import { MailService } from '../common/mail/mail.service';
import { Plan, type PlanPricingModel } from './entities/plan.entity';
import {
  EnterpriseInquiry,
  EnterpriseInquiryStatus,
} from './entities/enterprise-inquiry.entity';
import type { CreateEnterpriseInquiryDto } from './dto/create-enterprise-inquiry.dto';
import type { FilterEnterpriseInquiriesQueryDto } from './dto/filter-enterprise-inquiries-query.dto';
import type { UpdateEnterpriseInquiryDto } from './dto/update-enterprise-inquiry.dto';
import { User } from '../users/entities/user.entity';
import { Match } from '../matches/entities/match.entity';
import { Tournament } from '../tournaments/entities/tournament.entity';
import { UserPlan } from '../users/enums';
import { CACHE_KEYS, CACHE_TTL_MS } from '../common/constants/cache.constants';

export interface EnterpriseContactInfo {
  inquiryEndpoint: string;
  email: string | null;
  whatsappUrl: string | null;
  note: string;
}

export interface PlanComparisonItem {
  id: string;
  name: string;
  description: string | null;
  price: number;
  currency: string;
  pricingModel: PlanPricingModel;
  priceDisplay: string;
  billingCycle: 'monthly' | 'custom' | null;
  platformFeePercent: number;
  isEnterprise: boolean;
  contactRequired: boolean;
  contactSales: EnterpriseContactInfo | null;
  features: Plan['features'];
  recommended: boolean;
}

export interface EnterpriseInquiryCreatedResponse {
  id: string;
  status: EnterpriseInquiryStatus;
  message: string;
}

@Injectable()
export class PlansService {
  constructor(
    @InjectRepository(Plan)
    private readonly plansRepository: Repository<Plan>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(Match)
    private readonly matchesRepository: Repository<Match>,
    @InjectRepository(Tournament)
    private readonly tournamentsRepository: Repository<Tournament>,
    private readonly i18n: I18nService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
    @Optional() private readonly dataSource?: DataSource,
    @Optional() private readonly configService?: ConfigService,
    @Optional() private readonly mailService?: MailService,
    @Optional() private readonly auditService?: AuditService,
  ) {}

  async findAll(): Promise<Plan[]> {
    const cachedPlans = await this.cacheManager.get<Plan[]>(
      CACHE_KEYS.PLANS_ALL,
    );
    if (cachedPlans) {
      return cachedPlans;
    }

    const plans = await this.plansRepository.find({
      where: { isActive: true },
      order: { displayOrder: 'ASC', price: 'ASC' },
    });

    await this.cacheManager.set(
      CACHE_KEYS.PLANS_ALL,
      plans,
      CACHE_TTL_MS.PLANS_CATALOG,
    );
    return plans;
  }

  async findOne(id: string, lang?: string): Promise<Plan> {
    const cacheKey = CACHE_KEYS.PLAN_BY_ID(id);
    const cachedPlan = await this.cacheManager.get<Plan>(cacheKey);

    if (cachedPlan) {
      return cachedPlan;
    }

    const plan = await this.plansRepository.findOne({
      where: { id, isActive: true },
    });

    if (!plan) {
      throw new NotFoundException(
        this.i18n.translate('plans.PLAN_NOT_FOUND', {
          lang,
          args: { id },
        }),
      );
    }

    await this.cacheManager.set(cacheKey, plan, CACHE_TTL_MS.PLANS_CATALOG);
    return plan;
  }

  async getUserPlan(userId: string, lang?: string): Promise<Plan> {
    const cacheKey = CACHE_KEYS.USER_PLAN(userId);
    const cachedPlan = await this.cacheManager.get<Plan>(cacheKey);

    if (cachedPlan) {
      return cachedPlan;
    }

    const user = await this.usersRepository.findOne({
      where: { id: userId, deletedAt: IsNull() },
      select: ['id', 'plan'],
    });

    if (!user) {
      throw new NotFoundException(
        this.i18n.translate('users.USER_NOT_FOUND', {
          lang,
          args: { id: userId },
        }),
      );
    }

    const plan = await this.findOne(user.plan, lang);
    await this.cacheManager.set(cacheKey, plan, CACHE_TTL_MS.USER_PLAN);
    return plan;
  }

  async canCreateMatch(
    userId: string,
    currentMatchesThisMonth: number,
    lang?: string,
  ): Promise<boolean> {
    const userPlan = await this.getUserPlan(userId, lang);
    const { maxMatchesPerMonth } = userPlan.features;

    if (maxMatchesPerMonth === null) {
      return true;
    }

    return currentMatchesThisMonth < maxMatchesPerMonth;
  }

  async canCreateTournament(
    userId: string,
    currentTournamentsThisMonth: number,
    lang?: string,
  ): Promise<boolean> {
    const userPlan = await this.getUserPlan(userId, lang);
    const { maxTournamentsPerMonth } = userPlan.features;

    if (maxTournamentsPerMonth === null) {
      return true;
    }

    return currentTournamentsThisMonth < maxTournamentsPerMonth;
  }

  async checkFeatureAccess(
    userId: string,
    feature: keyof Pick<
      Plan['features'],
      | 'advancedStats'
      | 'knockoutMode'
      | 'teamManagement'
      | 'prioritySupport'
      | 'adFree'
      | 'customSponsors'
    >,
    lang?: string,
  ): Promise<boolean> {
    const userPlan = await this.getUserPlan(userId, lang);
    return Boolean(userPlan.features[feature]);
  }

  async validateMatchCreation(
    userId: string,
    currentMatchesThisMonth: number,
    lang?: string,
  ): Promise<void> {
    const canCreate = await this.canCreateMatch(
      userId,
      currentMatchesThisMonth,
      lang,
    );

    if (!canCreate) {
      const userPlan = await this.getUserPlan(userId, lang);
      throw new ForbiddenException(
        this.i18n.translate('plans.MATCH_LIMIT_REACHED', {
          lang,
          args: {
            limit: userPlan.features.maxMatchesPerMonth,
            plan: userPlan.name,
          },
        }),
      );
    }
  }

  async validateTournamentCreation(
    userId: string,
    currentTournamentsThisMonth: number,
    lang?: string,
  ): Promise<void> {
    const canCreate = await this.canCreateTournament(
      userId,
      currentTournamentsThisMonth,
      lang,
    );

    if (!canCreate) {
      const userPlan = await this.getUserPlan(userId, lang);
      throw new ForbiddenException(
        this.i18n.translate('plans.TOURNAMENT_LIMIT_REACHED', {
          lang,
          args: {
            limit: userPlan.features.maxTournamentsPerMonth,
            plan: userPlan.name,
          },
        }),
      );
    }
  }

  async validateFeatureAccess(
    userId: string,
    feature: keyof Pick<
      Plan['features'],
      | 'advancedStats'
      | 'knockoutMode'
      | 'teamManagement'
      | 'prioritySupport'
      | 'adFree'
      | 'customSponsors'
    >,
    lang?: string,
  ): Promise<void> {
    const hasAccess = await this.checkFeatureAccess(userId, feature, lang);

    if (!hasAccess) {
      const userPlan = await this.getUserPlan(userId, lang);
      throw new ForbiddenException(
        this.i18n.translate('plans.FEATURE_NOT_AVAILABLE', {
          lang,
          args: {
            feature,
            plan: userPlan.name,
          },
        }),
      );
    }
  }

  async countMatchesThisMonth(userId: string): Promise<number> {
    const startOfMonthUtc = this.getStartOfCurrentMonthUtc();

    return this.matchesRepository.count({
      where: {
        createdById: userId,
        createdAt: MoreThanOrEqual(startOfMonthUtc),
      },
    });
  }

  async countTournamentsThisMonth(userId: string): Promise<number> {
    const startOfMonthUtc = this.getStartOfCurrentMonthUtc();

    return this.tournamentsRepository.count({
      where: {
        createdById: userId,
        createdAt: MoreThanOrEqual(startOfMonthUtc),
      },
    });
  }

  private getStartOfCurrentMonthUtc(): Date {
    const now = new Date();
    return new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0),
    );
  }

  async getPlanLimits(
    userId: string,
    lang?: string,
  ): Promise<{
    planId: string;
    plan: string;
    price: number;
    pricingModel: PlanPricingModel;
    priceDisplay: string;
    platformFeePercent: number;
    isEnterprise: boolean;
    showAds: boolean;
    features: Plan['features'];
    usage: {
      matchesThisMonth: number;
      tournamentsThisMonth: number;
    };
  }> {
    const [userPlan, matchesThisMonth, tournamentsThisMonth] =
      await Promise.all([
        this.getUserPlan(userId, lang),
        this.countMatchesThisMonth(userId),
        this.countTournamentsThisMonth(userId),
      ]);

    const pricingModel: PlanPricingModel = userPlan.isEnterprise
      ? 'custom'
      : (userPlan.pricingModel ?? (userPlan.price === 0 ? 'free' : 'fixed'));

    return {
      planId: userPlan.id,
      plan: userPlan.name,
      price: userPlan.price,
      pricingModel,
      priceDisplay: this.formatPriceDisplay(userPlan, pricingModel),
      platformFeePercent:
        userPlan.platformFeePercent ?? this.defaultFeePercent(userPlan.id),
      isEnterprise: userPlan.isEnterprise,
      showAds: !userPlan.features.adFree,
      features: userPlan.features,
      usage: {
        matchesThisMonth,
        tournamentsThisMonth,
      },
    };
  }

  async comparePlans(): Promise<PlanComparisonItem[]> {
    const cachedComparison = await this.cacheManager.get<PlanComparisonItem[]>(
      CACHE_KEYS.PLANS_COMPARE,
    );

    if (cachedComparison) {
      return cachedComparison;
    }

    const plans = await this.findAll();
    const salesEmail =
      this.configService?.get<string>('SALES_EMAIL')?.trim() || null;
    const salesWhatsappUrl =
      this.configService?.get<string>('SALES_WHATSAPP_URL')?.trim() || null;

    const comparison: PlanComparisonItem[] = plans.map((plan) => {
      const pricingModel: PlanPricingModel = plan.isEnterprise
        ? 'custom'
        : (plan.pricingModel ?? (plan.price === 0 ? 'free' : 'fixed'));

      return {
        id: plan.id,
        name: plan.name,
        description: plan.description ?? null,
        price: plan.price,
        currency: plan.currency ?? 'BRL',
        pricingModel,
        priceDisplay: this.formatPriceDisplay(plan, pricingModel),
        billingCycle:
          pricingModel === 'free'
            ? null
            : pricingModel === 'custom'
              ? 'custom'
              : 'monthly',
        platformFeePercent:
          plan.platformFeePercent ?? this.defaultFeePercent(plan.id),
        isEnterprise: plan.isEnterprise,
        contactRequired: plan.isEnterprise,
        contactSales: plan.isEnterprise
          ? {
              inquiryEndpoint: '/plans/enterprise-inquiry',
              email: salesEmail,
              whatsappUrl: salesWhatsappUrl,
              note: 'Contratado sob demanda mediante contato e negociação personalizada de campeonatos e taxas.',
            }
          : null,
        features: plan.features,
        recommended: plan.id === String(UserPlan.PRO),
      };
    });

    await this.cacheManager.set(
      CACHE_KEYS.PLANS_COMPARE,
      comparison,
      CACHE_TTL_MS.PLANS_CATALOG,
    );
    return comparison;
  }

  async createEnterpriseInquiry(
    dto: CreateEnterpriseInquiryDto,
    currentUser: User | null,
    lang?: string,
  ): Promise<EnterpriseInquiryCreatedResponse> {
    if (!this.dataSource) {
      throw new NotFoundException('Enterprise inquiry repository unavailable');
    }

    const repo = this.dataSource.getRepository(EnterpriseInquiry);
    const inquiry = repo.create({
      userId: currentUser?.id ?? null,
      name: dto.name.trim(),
      email: dto.email.trim().toLowerCase(),
      phone: dto.phone?.trim() ?? null,
      organization: dto.organization?.trim() ?? null,
      expectedTournamentsPerMonth: dto.expectedTournamentsPerMonth ?? null,
      expectedParticipants: dto.expectedParticipants ?? null,
      preferredGames: dto.preferredGames?.trim() ?? null,
      budgetNotes: dto.budgetNotes?.trim() ?? null,
      message: dto.message.trim(),
      status: EnterpriseInquiryStatus.NEW,
    });

    const saved = await repo.save(inquiry);

    await this.mailService
      ?.sendEnterpriseInquiryEmail({
        name: saved.name,
        email: saved.email,
        phone: saved.phone,
        organization: saved.organization,
        expectedTournamentsPerMonth: saved.expectedTournamentsPerMonth,
        expectedParticipants: saved.expectedParticipants,
        message: saved.message,
      })
      .catch(() => {});

    await this.auditService?.log({
      actorId: currentUser?.id ?? null,
      action: 'plans.enterprise_inquiry_created',
      resourceType: 'enterprise_inquiry',
      resourceId: saved.id,
      metadata: {
        email: saved.email,
        organization: saved.organization,
      },
    });

    return {
      id: saved.id,
      status: saved.status,
      message: this.i18n.translate('plans.ENTERPRISE_INQUIRY_RECEIVED', {
        lang,
      }),
    };
  }

  async findEnterpriseInquiriesAdmin(
    filter: FilterEnterpriseInquiriesQueryDto = {},
  ): Promise<PaginatedResult<EnterpriseInquiry>> {
    if (!this.dataSource) {
      return buildPaginatedResult([], 0, 1, 20);
    }

    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const skip = (page - 1) * limit;

    const where = filter.status ? { status: filter.status } : {};
    const [items, total] = await this.dataSource
      .getRepository(EnterpriseInquiry)
      .findAndCount({
        where,
        order: { createdAt: 'DESC' },
        skip,
        take: limit,
      });

    return buildPaginatedResult(items, total, page, limit);
  }

  async updateEnterpriseInquiryAdmin(
    id: string,
    dto: UpdateEnterpriseInquiryDto,
    actorId: string,
    lang?: string,
  ): Promise<EnterpriseInquiry> {
    if (!this.dataSource) {
      throw new NotFoundException(
        this.i18n.translate('plans.ENTERPRISE_INQUIRY_NOT_FOUND', { lang }),
      );
    }

    const repo = this.dataSource.getRepository(EnterpriseInquiry);
    const inquiry = await repo.findOne({ where: { id } });
    if (!inquiry) {
      throw new NotFoundException(
        this.i18n.translate('plans.ENTERPRISE_INQUIRY_NOT_FOUND', { lang }),
      );
    }

    if (dto.status !== undefined) {
      inquiry.status = dto.status;
    }
    if (dto.adminNotes !== undefined) {
      inquiry.adminNotes = dto.adminNotes.trim();
    }

    const saved = await repo.save(inquiry);
    await this.auditService?.log({
      actorId,
      action: 'plans.enterprise_inquiry_updated',
      resourceType: 'enterprise_inquiry',
      resourceId: saved.id,
      metadata: { status: saved.status },
    });
    return saved;
  }

  private formatPriceDisplay(plan: Plan, model: PlanPricingModel): string {
    if (model === 'custom' || plan.isEnterprise) {
      return 'Sob consulta';
    }
    if (model === 'free' || plan.price <= 0) {
      return 'Grátis';
    }
    const formatted = (plan.price / 100).toFixed(2).replace('.', ',');
    return `R$ ${formatted}/mês`;
  }

  private defaultFeePercent(planId: string): number {
    switch (planId) {
      case String(UserPlan.ENTERPRISE):
        return 0;
      case String(UserPlan.PRO):
        return 5;
      case String(UserPlan.BASIC):
        return 8;
      default:
        return 10;
    }
  }

  async getUpgradeOptions(userId: string, lang?: string): Promise<Plan[]> {
    const cacheKey = CACHE_KEYS.USER_UPGRADE_OPTIONS(userId);
    const cachedOptions = await this.cacheManager.get<Plan[]>(cacheKey);

    if (cachedOptions) {
      return cachedOptions;
    }

    const [currentPlan, allPlans] = await Promise.all([
      this.getUserPlan(userId, lang),
      this.findAll(),
    ]);

    const planOrder: Record<string, number> = {
      [UserPlan.FREE]: 0,
      [UserPlan.BASIC]: 1,
      [UserPlan.PRO]: 2,
      [UserPlan.ENTERPRISE]: 3,
    };

    const currentPlanOrder = planOrder[currentPlan.id] ?? 0;

    const upgradeOptions = allPlans.filter(
      (plan) => (planOrder[plan.id] ?? 0) > currentPlanOrder,
    );

    await this.cacheManager.set(
      cacheKey,
      upgradeOptions,
      CACHE_TTL_MS.USER_UPGRADE_OPTIONS,
    );
    return upgradeOptions;
  }
}
