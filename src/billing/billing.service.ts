import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import { DataSource, type EntityManager, Repository } from 'typeorm';
import { CACHE_KEYS } from '../common/constants/cache.constants';
import {
  buildPaginatedResult,
  type PaginatedResult,
} from '../common/dto/pagination-query.dto';
import { PlansService } from '../plans/plans.service';
import { User } from '../users/entities/user.entity';
import { UserPlan, UserRole } from '../users/enums';
import { CancelSubscriptionDto } from './dto/cancel-subscription.dto';
import { CreateCheckoutDto } from './dto/create-checkout.dto';
import { FilterSubscriptionsQueryDto } from './dto/filter-subscriptions-query.dto';
import { PaymentWebhookEvent } from './entities/payment-webhook-event.entity';
import { Subscription } from './entities/subscription.entity';
import { BillingProvider, SubscriptionStatus } from './enums';
import { MercadoPagoProvider } from './providers/mercado-pago.provider';

export interface CheckoutResponse {
  subscriptionId: string;
  planId: string;
  amountCents: number;
  currency: string;
  provider: BillingProvider;
  status: SubscriptionStatus;
  isSandbox: boolean;
  checkoutUrl: string;
  externalReference: string;
}

export interface MySubscriptionResponse {
  current: Subscription | null;
  history: Subscription[];
}

export interface MercadoPagoWebhookPayload {
  id?: string | number;
  type?: string;
  action?: string;
  status?: string;
  external_reference?: string;
  data?: {
    id?: string | number;
    status?: string;
    external_reference?: string;
  };
}

export interface MercadoPagoWebhookHeaders {
  xSignature?: string;
  xRequestId?: string;
}

const BILLING_PERIOD_DAYS = 30;

@Injectable()
export class BillingService {
  constructor(
    @InjectRepository(Subscription)
    private readonly subscriptionsRepository: Repository<Subscription>,
    private readonly plansService: PlansService,
    private readonly mercadoPagoProvider: MercadoPagoProvider,
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
    private readonly i18n: I18nService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {}

  async createCheckout(
    user: User,
    dto: CreateCheckoutDto,
    lang?: string,
  ): Promise<CheckoutResponse> {
    const plan = await this.plansService.findOne(dto.planId, lang);

    if (
      plan.id === String(UserPlan.FREE) ||
      plan.isEnterprise ||
      plan.price <= 0
    ) {
      throw new BadRequestException(
        this.i18n.translate('billing.INVALID_PLAN_FOR_CHECKOUT', { lang }),
      );
    }

    const externalReference = `sub_${user.id.slice(0, 8)}_${Date.now()}_${randomUUID().slice(0, 8)}`;

    const session = await this.mercadoPagoProvider.createCheckoutSession({
      planId: plan.id,
      planName: plan.name,
      amountCents: plan.price,
      currency: plan.currency,
      payerEmail: user.email,
      externalReference,
    });

    const subscription = this.subscriptionsRepository.create({
      userId: user.id,
      planId: plan.id,
      provider: BillingProvider.MERCADO_PAGO,
      externalReference,
      externalSubscriptionId: session.externalSubscriptionId,
      checkoutUrl: session.checkoutUrl,
      status: SubscriptionStatus.PENDING,
      amountCents: plan.price,
      currency: plan.currency,
      isSandbox: session.isSandbox,
    });

    const saved = await this.subscriptionsRepository.save(subscription);

    return {
      subscriptionId: saved.id,
      planId: saved.planId,
      amountCents: saved.amountCents,
      currency: saved.currency,
      provider: saved.provider,
      status: saved.status,
      isSandbox: saved.isSandbox,
      checkoutUrl: saved.checkoutUrl ?? session.checkoutUrl,
      externalReference: saved.externalReference,
    };
  }

  async getMySubscription(userId: string): Promise<MySubscriptionResponse> {
    const history = await this.subscriptionsRepository.find({
      where: { userId },
      relations: ['plan'],
      order: { createdAt: 'DESC' },
      take: 10,
    });

    const current =
      history.find((s) => s.status === SubscriptionStatus.ACTIVE) ??
      history[0] ??
      null;

    return {
      current,
      history,
    };
  }

  async cancelMySubscription(
    user: User,
    dto: CancelSubscriptionDto,
    lang?: string,
  ): Promise<Subscription> {
    const activeSub = await this.subscriptionsRepository.findOne({
      where: { userId: user.id, status: SubscriptionStatus.ACTIVE },
      order: { createdAt: 'DESC' },
    });

    if (!activeSub) {
      throw new NotFoundException(
        this.i18n.translate('billing.NO_ACTIVE_SUBSCRIPTION', { lang }),
      );
    }

    const immediate = Boolean(dto.immediate);

    const updated = await this.dataSource.transaction(async (manager) => {
      if (immediate) {
        activeSub.status = SubscriptionStatus.CANCELLED;
        activeSub.cancelledAt = new Date();
        activeSub.cancelAtPeriodEnd = false;
        await manager.update(User, { id: user.id }, { plan: UserPlan.FREE });
      } else {
        activeSub.cancelAtPeriodEnd = true;
      }

      return manager.save(Subscription, activeSub);
    });

    if (immediate) {
      await this.invalidateUserPlanCaches(user.id);
    }

    return updated;
  }

  async confirmSandboxSubscription(
    subscriptionId: string,
    user: User,
    lang?: string,
  ): Promise<Subscription> {
    if (this.configService.get<string>('NODE_ENV')?.trim() === 'production') {
      throw new ForbiddenException(
        this.i18n.translate('billing.SANDBOX_DISABLED_IN_PRODUCTION', { lang }),
      );
    }

    const subscription = await this.subscriptionsRepository.findOne({
      where: { id: subscriptionId },
    });

    if (!subscription) {
      throw new NotFoundException(
        this.i18n.translate('billing.SUBSCRIPTION_NOT_FOUND', {
          lang,
          args: { id: subscriptionId },
        }),
      );
    }

    if (subscription.userId !== user.id && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        this.i18n.translate('auth.ACCESS_DENIED', { lang }),
      );
    }

    if (!subscription.isSandbox) {
      throw new BadRequestException(
        this.i18n.translate('billing.NOT_A_SANDBOX_SUBSCRIPTION', { lang }),
      );
    }

    const activated = await this.applyStatusTransition(
      subscription.id,
      SubscriptionStatus.ACTIVE,
      `sbx_pay_${randomUUID().slice(0, 10)}`,
    );

    await this.invalidateUserPlanCaches(activated.userId);
    return activated;
  }

  async handleMercadoPagoWebhook(
    payload: MercadoPagoWebhookPayload,
    headers: MercadoPagoWebhookHeaders,
  ): Promise<{ received: true; duplicate?: boolean; status?: string }> {
    const dataId =
      payload.data?.id !== undefined ? String(payload.data.id) : undefined;
    const eventId = String(
      payload.id ??
        (dataId
          ? `${payload.action ?? payload.type ?? 'event'}:${dataId}`
          : randomUUID()),
    );
    const eventType = String(payload.action ?? payload.type ?? 'unknown');

    this.mercadoPagoProvider.verifyWebhookSignature(
      headers.xSignature,
      headers.xRequestId,
      dataId,
    );

    let resolvedStatus = payload.data?.status ?? payload.status;
    let externalReference =
      payload.data?.external_reference ?? payload.external_reference;

    if (
      dataId &&
      !resolvedStatus &&
      !this.mercadoPagoProvider.isSandboxMode()
    ) {
      const paymentInfo =
        await this.mercadoPagoProvider.fetchPaymentStatus(dataId);
      if (paymentInfo) {
        resolvedStatus = paymentInfo.status;
        externalReference = externalReference ?? paymentInfo.externalReference;
      }
    }

    const mappedStatus = this.mapMercadoPagoStatus(resolvedStatus);

    let affectedUserId: string | null = null;
    let isDuplicate = false;

    await this.dataSource.transaction(async (manager) => {
      const existingEvent = await manager.findOne(PaymentWebhookEvent, {
        where: { provider: BillingProvider.MERCADO_PAGO, eventId },
      });

      if (existingEvent) {
        isDuplicate = true;
        return;
      }

      const webhookEvent = manager.create(PaymentWebhookEvent, {
        provider: BillingProvider.MERCADO_PAGO,
        eventId,
        eventType,
        payload: payload as Record<string, unknown>,
        processedAt: new Date(),
      });
      await manager.save(PaymentWebhookEvent, webhookEvent);

      const subscription = externalReference
        ? await manager.findOne(Subscription, { where: { externalReference } })
        : dataId
          ? await manager.findOne(Subscription, {
              where: { externalSubscriptionId: dataId },
            })
          : null;

      if (!subscription || !mappedStatus) {
        return;
      }

      affectedUserId = await this.applyStatusWithManager(
        manager,
        subscription,
        mappedStatus,
        dataId ?? null,
      );
    });

    if (isDuplicate) {
      return { received: true, duplicate: true };
    }

    if (affectedUserId) {
      await this.invalidateUserPlanCaches(affectedUserId);
    }

    return { received: true, status: mappedStatus ?? undefined };
  }

  async findAllAdmin(
    filter: FilterSubscriptionsQueryDto = {},
  ): Promise<PaginatedResult<Subscription>> {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const skip = (page - 1) * limit;

    const where = filter.status ? { status: filter.status } : {};
    const [items, total] = await this.subscriptionsRepository.findAndCount({
      where,
      relations: ['plan'],
      order: { createdAt: 'DESC' },
      skip,
      take: limit,
    });

    return buildPaginatedResult(items, total, page, limit);
  }

  private async applyStatusTransition(
    subscriptionId: string,
    targetStatus: SubscriptionStatus,
    externalPaymentId: string | null,
  ): Promise<Subscription> {
    return this.dataSource.transaction(async (manager) => {
      const subscription = await manager.findOneOrFail(Subscription, {
        where: { id: subscriptionId },
      });

      await this.applyStatusWithManager(
        manager,
        subscription,
        targetStatus,
        externalPaymentId,
      );

      return subscription;
    });
  }

  private async applyStatusWithManager(
    manager: EntityManager,
    subscription: Subscription,
    targetStatus: SubscriptionStatus,
    externalPaymentId: string | null,
  ): Promise<string> {
    subscription.status = targetStatus;
    if (externalPaymentId) {
      subscription.externalPaymentId = externalPaymentId;
    }

    if (targetStatus === SubscriptionStatus.ACTIVE) {
      const now = new Date();
      const periodEnd = new Date(
        now.getTime() + BILLING_PERIOD_DAYS * 24 * 60 * 60 * 1000,
      );
      subscription.currentPeriodStart = now;
      subscription.currentPeriodEnd = periodEnd;
      subscription.cancelAtPeriodEnd = false;
      subscription.cancelledAt = null;

      await manager.update(
        User,
        { id: subscription.userId },
        { plan: subscription.planId as UserPlan },
      );
    } else if (
      targetStatus === SubscriptionStatus.CANCELLED ||
      targetStatus === SubscriptionStatus.EXPIRED
    ) {
      subscription.cancelledAt = new Date();
      await manager.update(
        User,
        { id: subscription.userId },
        { plan: UserPlan.FREE },
      );
    }

    await manager.save(Subscription, subscription);
    return subscription.userId;
  }

  private mapMercadoPagoStatus(
    rawStatus: string | undefined,
  ): SubscriptionStatus | null {
    if (!rawStatus) {
      return null;
    }

    switch (rawStatus.toLowerCase()) {
      case 'approved':
      case 'authorized':
        return SubscriptionStatus.ACTIVE;
      case 'rejected':
        return SubscriptionStatus.PAST_DUE;
      case 'cancelled':
      case 'refunded':
      case 'charged_back':
        return SubscriptionStatus.CANCELLED;
      case 'pending':
      case 'in_process':
        return SubscriptionStatus.PENDING;
      default:
        return null;
    }
  }

  private async invalidateUserPlanCaches(userId: string): Promise<void> {
    await Promise.all([
      this.cacheManager.del(CACHE_KEYS.USER_BY_ID(userId)),
      this.cacheManager.del(CACHE_KEYS.USER_PLAN(userId)),
      this.cacheManager.del(CACHE_KEYS.USER_UPGRADE_OPTIONS(userId)),
      this.cacheManager.del(CACHE_KEYS.USERS_ALL),
    ]);
  }
}
