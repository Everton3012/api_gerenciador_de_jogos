import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { I18nService } from 'nestjs-i18n';
import type { Repository } from 'typeorm';
import type { PlansService } from '../plans/plans.service';
import type { User } from '../users/entities/user.entity';
import { UserPlan, UserProvider, UserRole } from '../users/enums';
import { AdsService } from './ads.service';
import type { AdCampaign } from './entities/ad-campaign.entity';
import { AdCampaignStatus, AdSlot } from './enums';

function makeUser(plan: UserPlan = UserPlan.FREE): User {
  return {
    id: 'user-1',
    name: 'Tester',
    email: 'tester@example.com',
    password: null,
    provider: UserProvider.LOCAL,
    providerId: null,
    avatarUrl: null,
    username: null,
    isProfilePublic: true,
    emailVerified: true,
    isActive: true,
    role: UserRole.USER,
    plan,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe('AdsService', () => {
  let service: AdsService;
  let adsRepo: {
    create: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
    remove: jest.Mock;
    increment: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let plansService: { checkFeatureAccess: jest.Mock };
  let configService: { get: jest.Mock };
  let i18n: { translate: jest.Mock };
  let qb: {
    select: jest.Mock;
    where: jest.Mock;
    andWhere: jest.Mock;
    orderBy: jest.Mock;
    addOrderBy: jest.Mock;
    take: jest.Mock;
    skip: jest.Mock;
    getMany: jest.Mock;
    getManyAndCount: jest.Mock;
  };

  beforeEach(() => {
    qb = {
      select: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([]),
      getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
    };

    adsRepo = {
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(async (data) => ({ id: 'ad-1', ...data })),
      findOne: jest.fn(),
      remove: jest.fn().mockResolvedValue(undefined),
      increment: jest.fn().mockResolvedValue({ affected: 1 }),
      createQueryBuilder: jest.fn(() => qb),
    };

    plansService = {
      checkFeatureAccess: jest.fn().mockResolvedValue(false),
    };
    configService = {
      get: jest.fn((key: string) =>
        key === 'ADSENSE_CLIENT_ID' ? 'ca-pub-123456' : undefined,
      ),
    };
    i18n = {
      translate: jest.fn((key: string) => key),
    };

    service = new AdsService(
      adsRepo as unknown as Repository<AdCampaign>,
      plansService as unknown as PlansService,
      configService as unknown as ConfigService,
      i18n as unknown as I18nService,
    );
  });

  it('returns showAds=true with adsenseClientId for anonymous visitors', async () => {
    const config = await service.getAdConfig(null);
    expect(config).toEqual({
      platform: 'web',
      showAds: true,
      adFree: false,
      adsenseClientId: 'ca-pub-123456',
      admob: null,
      provider: 'adsense_and_direct',
    });
  });

  it('returns AdMob unit IDs for android/ios free users and hides them for adFree users', async () => {
    configService.get.mockImplementation((key: string) => {
      const map: Record<string, string> = {
        ADMOB_ANDROID_APP_ID: 'ca-app-pub-111~222',
        ADMOB_ANDROID_BANNER_UNIT_ID: 'ca-app-pub-111/333',
        ADMOB_ANDROID_INTERSTITIAL_UNIT_ID: 'ca-app-pub-111/444',
      };
      return map[key];
    });

    const androidFree = await service.getAdConfig(null, 'pt-br', 'android');
    expect(androidFree).toEqual({
      platform: 'android',
      showAds: true,
      adFree: false,
      adsenseClientId: null,
      admob: {
        appId: 'ca-app-pub-111~222',
        bannerUnitId: 'ca-app-pub-111/333',
        interstitialUnitId: 'ca-app-pub-111/444',
      },
      provider: 'admob_and_direct',
    });

    plansService.checkFeatureAccess.mockResolvedValueOnce(true);
    const androidPro = await service.getAdConfig(
      makeUser(UserPlan.PRO),
      'pt-br',
      'android',
    );
    expect(androidPro.adFree).toBe(true);
    expect(androidPro.admob).toBeNull();
  });

  it('hides ads completely for users on adFree plans', async () => {
    plansService.checkFeatureAccess.mockResolvedValueOnce(true);
    const config = await service.getAdConfig(makeUser(UserPlan.PRO));
    expect(config).toEqual({
      platform: 'web',
      showAds: false,
      adFree: true,
      adsenseClientId: null,
      admob: null,
      provider: 'adsense_and_direct',
    });

    plansService.checkFeatureAccess.mockResolvedValueOnce(true);
    const served = await service.serve(
      { slot: AdSlot.HOME_BANNER },
      makeUser(UserPlan.PRO),
    );
    expect(served).toEqual({ showAds: false, items: [] });
    expect(adsRepo.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('serves active campaigns ordered by priority for free users', async () => {
    const activeAd = {
      id: 'ad-1',
      title: 'Promo Headset',
      advertiserName: 'Loja XYZ',
      slot: AdSlot.HOME_BANNER,
      targetCategory: null,
      imageUrl: 'https://cdn.example.com/ad.png',
      targetUrl: 'https://example.com',
      ctaText: 'Ver oferta',
    };
    qb.getMany.mockResolvedValueOnce([activeAd]);

    const served = await service.serve(
      { slot: AdSlot.HOME_BANNER, limit: 2 },
      makeUser(UserPlan.FREE),
    );

    expect(served).toEqual({ showAds: true, items: [activeAd] });
    expect(qb.andWhere).toHaveBeenCalledWith('ad.status = :status', {
      status: AdCampaignStatus.ACTIVE,
    });
  });

  it('tracks impressions and clicks atomically and throws when missing', async () => {
    await expect(service.trackImpression('ad-1')).resolves.toEqual({
      ok: true,
    });
    expect(adsRepo.increment).toHaveBeenCalledWith(
      { id: 'ad-1', status: AdCampaignStatus.ACTIVE },
      'impressionsCount',
      1,
    );

    adsRepo.increment.mockResolvedValueOnce({ affected: 0 });
    await expect(service.trackClick('missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('calculates CTR percentage accurately', async () => {
    adsRepo.findOne.mockResolvedValueOnce({
      id: 'ad-1',
      impressionsCount: 250,
      clicksCount: 15,
    });

    const metrics = await service.getMetrics('ad-1');
    expect(metrics).toEqual({
      campaignId: 'ad-1',
      impressions: 250,
      clicks: 15,
      ctrPercent: 6,
    });
  });

  it('rejects invalid campaign date windows', async () => {
    await expect(
      service.create(
        {
          title: 'Banner',
          advertiserName: 'Marca',
          slot: AdSlot.HOME_BANNER,
          imageUrl: 'https://cdn.example.com/b.png',
          targetUrl: 'https://example.com',
          startsAt: '2027-02-01T00:00:00.000Z',
          endsAt: '2027-01-01T00:00:00.000Z',
        },
        makeUser(UserPlan.FREE),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
