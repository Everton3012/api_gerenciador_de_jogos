import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Cache } from 'cache-manager';
import { I18nService } from 'nestjs-i18n';
import type { Repository } from 'typeorm';
import { PlansService } from './plans.service';
import type { Plan } from './entities/plan.entity';
import type { User } from '../users/entities/user.entity';
import type { Match } from '../matches/entities/match.entity';
import type { Tournament } from '../tournaments/entities/tournament.entity';
import { UserPlan } from '../users/enums';
import { CACHE_KEYS, CACHE_TTL_MS } from '../common/constants/cache.constants';

describe('PlansService', () => {
  let service: PlansService;
  let plansRepo: { find: jest.Mock; findOne: jest.Mock };
  let usersRepo: { findOne: jest.Mock };
  let matchesRepo: { count: jest.Mock };
  let tournamentsRepo: { count: jest.Mock };
  let cacheManager: { get: jest.Mock; set: jest.Mock };
  let i18n: { translate: jest.Mock };

  const freePlan: Plan = {
    id: UserPlan.FREE,
    name: 'Free',
    price: 0,
    currency: 'BRL',
    features: {
      maxMatchesPerMonth: 10,
      maxTournamentsPerMonth: 1,
      advancedStats: false,
      knockoutMode: false,
      teamManagement: false,
      prioritySupport: false,
    },
    isEnterprise: false,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const proPlan: Plan = {
    ...freePlan,
    id: UserPlan.PRO,
    name: 'Pro',
    price: 3990,
    features: {
      maxMatchesPerMonth: null,
      maxTournamentsPerMonth: null,
      advancedStats: true,
      knockoutMode: true,
      teamManagement: true,
      prioritySupport: false,
    },
  };

  beforeEach(() => {
    plansRepo = { find: jest.fn(), findOne: jest.fn() };
    usersRepo = { findOne: jest.fn() };
    matchesRepo = { count: jest.fn().mockResolvedValue(4) };
    tournamentsRepo = { count: jest.fn().mockResolvedValue(1) };
    cacheManager = {
      get: jest.fn().mockResolvedValue(undefined),
      set: jest.fn().mockResolvedValue(undefined),
    };
    i18n = {
      translate: jest.fn((key: string) => key),
    };

    service = new PlansService(
      plansRepo as unknown as Repository<Plan>,
      usersRepo as unknown as Repository<User>,
      matchesRepo as unknown as Repository<Match>,
      tournamentsRepo as unknown as Repository<Tournament>,
      i18n as unknown as I18nService,
      cacheManager as unknown as Cache,
    );
  });

  it('caches plans catalog using millisecond TTL', async () => {
    plansRepo.find.mockResolvedValue([freePlan, proPlan]);
    const plans = await service.findAll();

    expect(plans).toHaveLength(2);
    expect(cacheManager.set).toHaveBeenCalledWith(
      CACHE_KEYS.PLANS_ALL,
      [freePlan, proPlan],
      CACHE_TTL_MS.PLANS_CATALOG,
    );
  });

  it('throws NotFoundException for unknown plan', async () => {
    plansRepo.findOne.mockResolvedValue(null);
    await expect(service.findOne('unknown')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('enforces monthly match limits for Free plan', async () => {
    usersRepo.findOne.mockResolvedValue({ id: 'u1', plan: UserPlan.FREE });
    plansRepo.findOne.mockResolvedValue(freePlan);

    expect(await service.canCreateMatch('u1', 9)).toBe(true);
    expect(await service.canCreateMatch('u1', 10)).toBe(false);
    await expect(
      service.validateMatchCreation('u1', 10),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows unlimited matches for Pro plan', async () => {
    usersRepo.findOne.mockResolvedValue({ id: 'u2', plan: UserPlan.PRO });
    plansRepo.findOne.mockResolvedValue(proPlan);

    expect(await service.canCreateMatch('u2', 5000)).toBe(true);
    expect(await service.checkFeatureAccess('u2', 'knockoutMode')).toBe(true);
  });

  it('returns real matchesThisMonth usage in getPlanLimits', async () => {
    usersRepo.findOne.mockResolvedValue({ id: 'u1', plan: UserPlan.FREE });
    plansRepo.findOne.mockResolvedValue(freePlan);
    matchesRepo.count.mockResolvedValue(7);
    tournamentsRepo.count.mockResolvedValue(2);

    const limits = await service.getPlanLimits('u1');
    expect(limits.usage.matchesThisMonth).toBe(7);
    expect(limits.usage.tournamentsThisMonth).toBe(2);
    expect(matchesRepo.count).toHaveBeenCalledTimes(1);
    expect(tournamentsRepo.count).toHaveBeenCalledTimes(1);
  });

  it('marks Pro plan as recommended in comparePlans', async () => {
    plansRepo.find.mockResolvedValue([freePlan, proPlan]);
    const comparison = await service.comparePlans();

    expect(
      comparison.find((p) => p.id === String(UserPlan.PRO))?.recommended,
    ).toBe(true);
    expect(
      comparison.find((p) => p.id === String(UserPlan.FREE))?.recommended,
    ).toBe(false);
  });

  it('returns only higher-tier plans in getUpgradeOptions', async () => {
    usersRepo.findOne.mockResolvedValue({ id: 'u1', plan: UserPlan.FREE });
    plansRepo.findOne.mockResolvedValue(freePlan);
    plansRepo.find.mockResolvedValue([freePlan, proPlan]);

    const options = await service.getUpgradeOptions('u1');
    expect(options.map((p) => p.id)).toEqual([UserPlan.PRO]);
  });
});
