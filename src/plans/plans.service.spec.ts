import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Cache } from 'cache-manager';
import { I18nService } from 'nestjs-i18n';
import type { ConfigService } from '@nestjs/config';
import type { DataSource, Repository } from 'typeorm';
import { PlansService } from './plans.service';
import type { Plan } from './entities/plan.entity';
import { EnterpriseInquiryStatus } from './entities/enterprise-inquiry.entity';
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
    description: 'Plano gratuito',
    price: 0,
    currency: 'BRL',
    pricingModel: 'free',
    displayOrder: 1,
    platformFeePercent: 10,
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
    description: 'Para organizadores',
    price: 5990,
    pricingModel: 'fixed',
    displayOrder: 3,
    platformFeePercent: 5,
    features: {
      maxMatchesPerMonth: null,
      maxTournamentsPerMonth: null,
      advancedStats: true,
      knockoutMode: true,
      teamManagement: true,
      prioritySupport: false,
    },
  };

  const enterprisePlan: Plan = {
    ...proPlan,
    id: UserPlan.ENTERPRISE,
    name: 'Enterprise',
    description: 'Negociação sob demanda para campeonatos',
    price: 0,
    pricingModel: 'custom',
    displayOrder: 4,
    platformFeePercent: 0,
    isEnterprise: true,
    features: {
      ...proPlan.features,
      prioritySupport: true,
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
    expect(limits.planId).toBe(UserPlan.FREE);
    expect(limits.pricingModel).toBe('free');
    expect(limits.priceDisplay).toBe('Grátis');
    expect(limits.platformFeePercent).toBe(10);
    expect(limits.isEnterprise).toBe(false);
    expect(limits.usage.matchesThisMonth).toBe(7);
    expect(limits.usage.tournamentsThisMonth).toBe(2);
    expect(matchesRepo.count).toHaveBeenCalledTimes(1);
    expect(tournamentsRepo.count).toHaveBeenCalledTimes(1);
  });

  it('marks Pro plan as recommended and formats Enterprise as custom on-demand in comparePlans', async () => {
    plansRepo.find.mockResolvedValue([freePlan, proPlan, enterprisePlan]);
    const comparison = await service.comparePlans();

    const pro = comparison.find((p) => p.id === String(UserPlan.PRO));
    const ent = comparison.find((p) => p.id === String(UserPlan.ENTERPRISE));

    expect(pro?.recommended).toBe(true);
    expect(pro?.priceDisplay).toBe('R$ 59,90/mês');
    expect(ent?.pricingModel).toBe('custom');
    expect(ent?.priceDisplay).toBe('Sob consulta');
    expect(ent?.contactRequired).toBe(true);
    expect(ent?.contactSales?.inquiryEndpoint).toBe(
      '/plans/enterprise-inquiry',
    );
  });

  it('creates and updates on-demand Enterprise inquiries', async () => {
    const inquiryRepo = {
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(async (data) => ({ id: data.id ?? 'inq-1', ...data })),
      findOne: jest.fn(),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
    };
    const dataSource = {
      getRepository: jest.fn(() => inquiryRepo),
    };
    const configService = {
      get: jest.fn(() => 'vendas@exemplo.com'),
    };
    const mailService = {
      sendEnterpriseInquiryEmail: jest.fn().mockResolvedValue({
        delivered: false,
        provider: 'sandbox',
      }),
    };
    const auditService = { log: jest.fn().mockResolvedValue(undefined) };

    const fullService = new PlansService(
      plansRepo as unknown as Repository<Plan>,
      usersRepo as unknown as Repository<User>,
      matchesRepo as unknown as Repository<Match>,
      tournamentsRepo as unknown as Repository<Tournament>,
      i18n as unknown as I18nService,
      cacheManager as unknown as Cache,
      dataSource as unknown as DataSource,
      configService as unknown as ConfigService,
      mailService as never,
      auditService as never,
    );

    const created = await fullService.createEnterpriseInquiry(
      {
        name: 'Maria',
        email: 'MARIA@Arena.com',
        organization: 'Arena SP',
        expectedTournamentsPerMonth: 8,
        message: 'Queremos negociar campeonatos mensais sob demanda.',
      },
      null,
    );

    expect(created.id).toBe('inq-1');
    expect(created.status).toBe(EnterpriseInquiryStatus.NEW);
    expect(mailService.sendEnterpriseInquiryEmail).toHaveBeenCalled();

    inquiryRepo.findOne.mockResolvedValueOnce({
      id: 'inq-1',
      status: EnterpriseInquiryStatus.NEW,
      adminNotes: null,
    });
    const updated = await fullService.updateEnterpriseInquiryAdmin(
      'inq-1',
      {
        status: EnterpriseInquiryStatus.NEGOTIATING,
        adminNotes: 'Proposta enviada',
      },
      'admin-1',
    );
    expect(updated.status).toBe(EnterpriseInquiryStatus.NEGOTIATING);
    expect(updated.adminNotes).toBe('Proposta enviada');
  });

  it('returns only higher-tier plans in getUpgradeOptions', async () => {
    usersRepo.findOne.mockResolvedValue({ id: 'u1', plan: UserPlan.FREE });
    plansRepo.findOne.mockResolvedValue(freePlan);
    plansRepo.find.mockResolvedValue([freePlan, proPlan]);

    const options = await service.getUpgradeOptions('u1');
    expect(options.map((p) => p.id)).toEqual([UserPlan.PRO]);
  });
});
