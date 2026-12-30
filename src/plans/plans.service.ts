import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, MoreThanOrEqual, Repository } from 'typeorm';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { I18nService } from 'nestjs-i18n';
import { Plan } from './entities/plan.entity';
import { User } from '../users/entities/user.entity';
import { Match } from '../matches/entities/match.entity';
import { Tournament } from '../tournaments/entities/tournament.entity';
import { UserPlan } from '../users/enums';
import { CACHE_KEYS, CACHE_TTL_MS } from '../common/constants/cache.constants';

export interface PlanComparisonItem {
  id: string;
  name: string;
  price: number;
  features: Plan['features'];
  recommended: boolean;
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
      order: { price: 'ASC' },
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
    plan: string;
    price: number;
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

    return {
      plan: userPlan.name,
      price: userPlan.price,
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

    const comparison: PlanComparisonItem[] = plans.map((plan) => ({
      id: plan.id,
      name: plan.name,
      price: plan.price,
      features: plan.features,
      recommended: plan.id === String(UserPlan.PRO),
    }));

    await this.cacheManager.set(
      CACHE_KEYS.PLANS_COMPARE,
      comparison,
      CACHE_TTL_MS.PLANS_CATALOG,
    );
    return comparison;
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
