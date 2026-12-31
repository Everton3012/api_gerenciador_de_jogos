import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import { Repository } from 'typeorm';
import {
  buildPaginatedResult,
  type PaginatedResult,
} from '../common/dto/pagination-query.dto';
import { PlansService } from '../plans/plans.service';
import type { User } from '../users/entities/user.entity';
import { CreateAdCampaignDto } from './dto/create-ad-campaign.dto';
import { FilterAdsQueryDto } from './dto/filter-ads-query.dto';
import { ServeAdsQueryDto } from './dto/serve-ads-query.dto';
import { UpdateAdCampaignDto } from './dto/update-ad-campaign.dto';
import { AdCampaign } from './entities/ad-campaign.entity';
import { AdCampaignStatus } from './enums';

export type AdClientPlatform = 'web' | 'android' | 'ios';

export interface AdMobConfig {
  appId: string | null;
  bannerUnitId: string | null;
  interstitialUnitId: string | null;
}

export interface AdConfigResponse {
  platform: AdClientPlatform;
  showAds: boolean;
  adFree: boolean;
  adsenseClientId: string | null;
  admob: AdMobConfig | null;
  provider: 'adsense_and_direct' | 'admob_and_direct' | 'direct_only';
}

export interface ServeAdsResponse {
  showAds: boolean;
  items: Array<
    Pick<
      AdCampaign,
      | 'id'
      | 'title'
      | 'advertiserName'
      | 'slot'
      | 'targetCategory'
      | 'imageUrl'
      | 'targetUrl'
      | 'ctaText'
    >
  >;
}

export interface AdMetricsResponse {
  campaignId: string;
  impressions: number;
  clicks: number;
  ctrPercent: number;
}

@Injectable()
export class AdsService {
  constructor(
    @InjectRepository(AdCampaign)
    private readonly adsRepository: Repository<AdCampaign>,
    private readonly plansService: PlansService,
    private readonly configService: ConfigService,
    private readonly i18n: I18nService,
  ) {}

  async getAdConfig(
    user: User | null,
    lang?: string,
    rawPlatform?: string,
  ): Promise<AdConfigResponse> {
    const normalized = rawPlatform?.trim().toLowerCase();
    const platform: AdClientPlatform =
      normalized === 'android' || normalized === 'ios' ? normalized : 'web';

    const adFree = user
      ? await this.plansService.checkFeatureAccess(user.id, 'adFree', lang)
      : false;

    const rawAdsenseId = this.configService.get<string>('ADSENSE_CLIENT_ID');
    const adsenseClientId =
      platform === 'web' ? rawAdsenseId?.trim() || null : null;

    let admob: AdMobConfig | null = null;
    if (platform === 'android' || platform === 'ios') {
      const appId =
        this.configService
          .get<string>(
            platform === 'ios' ? 'ADMOB_IOS_APP_ID' : 'ADMOB_ANDROID_APP_ID',
          )
          ?.trim() || null;
      const bannerUnitId =
        this.configService
          .get<string>(
            platform === 'ios'
              ? 'ADMOB_IOS_BANNER_UNIT_ID'
              : 'ADMOB_ANDROID_BANNER_UNIT_ID',
          )
          ?.trim() || null;
      const interstitialUnitId =
        this.configService
          .get<string>(
            platform === 'ios'
              ? 'ADMOB_IOS_INTERSTITIAL_UNIT_ID'
              : 'ADMOB_ANDROID_INTERSTITIAL_UNIT_ID',
          )
          ?.trim() || null;

      admob = adFree
        ? null
        : {
            appId,
            bannerUnitId,
            interstitialUnitId,
          };
    }

    const hasAdMobConfig = Boolean(
      admob?.appId || admob?.bannerUnitId || admob?.interstitialUnitId,
    );

    const provider: AdConfigResponse['provider'] =
      platform === 'web'
        ? adsenseClientId
          ? 'adsense_and_direct'
          : 'direct_only'
        : hasAdMobConfig
          ? 'admob_and_direct'
          : 'direct_only';

    return {
      platform,
      showAds: !adFree,
      adFree,
      adsenseClientId: adFree ? null : adsenseClientId,
      admob,
      provider,
    };
  }

  async serve(
    query: ServeAdsQueryDto,
    user: User | null,
    lang?: string,
  ): Promise<ServeAdsResponse> {
    if (user) {
      const adFree = await this.plansService.checkFeatureAccess(
        user.id,
        'adFree',
        lang,
      );
      if (adFree) {
        return { showAds: false, items: [] };
      }
    }

    const now = new Date();
    const limit = query.limit ?? 1;

    const qb = this.adsRepository
      .createQueryBuilder('ad')
      .select([
        'ad.id',
        'ad.title',
        'ad.advertiserName',
        'ad.slot',
        'ad.targetCategory',
        'ad.imageUrl',
        'ad.targetUrl',
        'ad.ctaText',
      ])
      .where('ad.slot = :slot', { slot: query.slot })
      .andWhere('ad.status = :status', { status: AdCampaignStatus.ACTIVE })
      .andWhere('(ad.startsAt IS NULL OR ad.startsAt <= :now)', { now })
      .andWhere('(ad.endsAt IS NULL OR ad.endsAt >= :now)', { now });

    if (query.category) {
      qb.andWhere(
        '(ad.targetCategory IS NULL OR ad.targetCategory = :category)',
        { category: query.category },
      );
    }

    const items = await qb
      .orderBy('ad.priority', 'DESC')
      .addOrderBy('ad.createdAt', 'DESC')
      .take(limit)
      .getMany();

    return {
      showAds: true,
      items,
    };
  }

  async trackImpression(id: string, lang?: string): Promise<{ ok: true }> {
    const result = await this.adsRepository.increment(
      { id, status: AdCampaignStatus.ACTIVE },
      'impressionsCount',
      1,
    );

    if (!result.affected) {
      throw new NotFoundException(
        this.i18n.translate('ads.CAMPAIGN_NOT_FOUND', { lang, args: { id } }),
      );
    }

    return { ok: true };
  }

  async trackClick(id: string, lang?: string): Promise<{ ok: true }> {
    const result = await this.adsRepository.increment(
      { id, status: AdCampaignStatus.ACTIVE },
      'clicksCount',
      1,
    );

    if (!result.affected) {
      throw new NotFoundException(
        this.i18n.translate('ads.CAMPAIGN_NOT_FOUND', { lang, args: { id } }),
      );
    }

    return { ok: true };
  }

  async create(
    dto: CreateAdCampaignDto,
    currentUser: User,
    lang?: string,
  ): Promise<AdCampaign> {
    this.validateDateWindow(dto.startsAt, dto.endsAt, lang);

    const campaign = this.adsRepository.create({
      title: dto.title.trim(),
      advertiserName: dto.advertiserName.trim(),
      slot: dto.slot,
      targetCategory: dto.targetCategory ?? null,
      imageUrl: dto.imageUrl.trim(),
      targetUrl: dto.targetUrl.trim(),
      ctaText: dto.ctaText?.trim() ?? null,
      status: dto.status ?? AdCampaignStatus.DRAFT,
      priority: dto.priority ?? 1,
      startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
      endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
      createdById: currentUser.id,
    });

    return this.adsRepository.save(campaign);
  }

  async findAll(
    filter: FilterAdsQueryDto = {},
  ): Promise<PaginatedResult<AdCampaign>> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const skip = (page - 1) * limit;

    const qb = this.adsRepository.createQueryBuilder('ad');

    if (filter.slot) {
      qb.andWhere('ad.slot = :slot', { slot: filter.slot });
    }
    if (filter.status) {
      qb.andWhere('ad.status = :status', { status: filter.status });
    }
    if (filter.targetCategory) {
      qb.andWhere('ad.targetCategory = :targetCategory', {
        targetCategory: filter.targetCategory,
      });
    }

    const [items, total] = await qb
      .orderBy('ad.priority', 'DESC')
      .addOrderBy('ad.createdAt', 'DESC')
      .skip(skip)
      .take(limit)
      .getManyAndCount();

    return buildPaginatedResult(items, total, page, limit);
  }

  async findOne(id: string, lang?: string): Promise<AdCampaign> {
    const campaign = await this.adsRepository.findOne({ where: { id } });
    if (!campaign) {
      throw new NotFoundException(
        this.i18n.translate('ads.CAMPAIGN_NOT_FOUND', { lang, args: { id } }),
      );
    }
    return campaign;
  }

  async update(
    id: string,
    dto: UpdateAdCampaignDto,
    lang?: string,
  ): Promise<AdCampaign> {
    const existing = await this.findOne(id, lang);

    const nextStartsAt =
      dto.startsAt !== undefined
        ? dto.startsAt
        : existing.startsAt?.toISOString();
    const nextEndsAt =
      dto.endsAt !== undefined ? dto.endsAt : existing.endsAt?.toISOString();
    this.validateDateWindow(nextStartsAt, nextEndsAt, lang);

    const merged = this.adsRepository.create({
      ...existing,
      title: dto.title !== undefined ? dto.title.trim() : existing.title,
      advertiserName:
        dto.advertiserName !== undefined
          ? dto.advertiserName.trim()
          : existing.advertiserName,
      slot: dto.slot ?? existing.slot,
      targetCategory:
        dto.targetCategory !== undefined
          ? dto.targetCategory
          : existing.targetCategory,
      imageUrl:
        dto.imageUrl !== undefined ? dto.imageUrl.trim() : existing.imageUrl,
      targetUrl:
        dto.targetUrl !== undefined ? dto.targetUrl.trim() : existing.targetUrl,
      ctaText:
        dto.ctaText !== undefined ? dto.ctaText.trim() : existing.ctaText,
      status: dto.status ?? existing.status,
      priority: dto.priority ?? existing.priority,
      startsAt:
        dto.startsAt !== undefined ? new Date(dto.startsAt) : existing.startsAt,
      endsAt: dto.endsAt !== undefined ? new Date(dto.endsAt) : existing.endsAt,
    });

    return this.adsRepository.save(merged);
  }

  async remove(id: string, lang?: string): Promise<void> {
    const existing = await this.findOne(id, lang);
    await this.adsRepository.remove(existing);
  }

  async getMetrics(id: string, lang?: string): Promise<AdMetricsResponse> {
    const campaign = await this.findOne(id, lang);
    const impressions = campaign.impressionsCount;
    const clicks = campaign.clicksCount;
    const ctrPercent =
      impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0;

    return {
      campaignId: campaign.id,
      impressions,
      clicks,
      ctrPercent,
    };
  }

  private validateDateWindow(
    startsAt?: string,
    endsAt?: string,
    lang?: string,
  ): void {
    if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
      throw new BadRequestException(
        this.i18n.translate('ads.INVALID_DATE_WINDOW', { lang }),
      );
    }
  }
}
