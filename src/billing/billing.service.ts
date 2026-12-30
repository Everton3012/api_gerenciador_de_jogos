import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import { DataSource, type EntityManager, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { CACHE_KEYS } from '../common/constants/cache.constants';
import {
  buildPaginatedResult,
  type PaginatedResult,
} from '../common/dto/pagination-query.dto';
import { NotificationType } from '../notifications/enums/notification-type.enum';
import { NotificationsService } from '../notifications/notifications.service';
import { PlansService } from '../plans/plans.service';
import { Ticket } from '../tickets/entities/ticket.entity';
import { TicketStatus } from '../tickets/enums/ticket-status.enum';
import { TournamentParticipant } from '../tournaments/entities/tournament-participant.entity';
import { ParticipantPaymentStatus } from '../tournaments/enums';
import { User } from '../users/entities/user.entity';
import { UserPlan, UserRole } from '../users/enums';
import { CancelSubscriptionDto } from './dto/cancel-subscription.dto';
import { CreateCheckoutDto } from './dto/create-checkout.dto';
import { CreateCouponDto } from './dto/create-coupon.dto';
import { FilterSubscriptionsQueryDto } from './dto/filter-subscriptions-query.dto';
import { UpdateCouponDto } from './dto/update-coupon.dto';
import { PaymentWebhookEvent } from './entities/payment-webhook-event.entity';
import { PromoCoupon } from './entities/promo-coupon.entity';
import { Subscription } from './entities/subscription.entity';
import { BillingProvider, SubscriptionStatus } from './enums';
import { MercadoPagoProvider } from './providers/mercado-pago.provider';

export interface CheckoutResponse {
  subscriptionId: string;
  planId: string;
  originalAmountCents: number;
  discountCents: number;
  amountCents: number;
  couponCode: string | null;
  currency: string;
  provider: BillingProvider;
  status: SubscriptionStatus;
  isSandbox: boolean;
  checkoutUrl: string;
  externalReference: string;
}

export interface CouponValidationResponse {
  valid: true;
  code: string;
  planId: string;
  originalAmountCents: number;
  discountCents: number;
  finalAmountCents: number;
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
    @Optional() private readonly notificationsService?: NotificationsService,
    @Optional() private readonly auditService?: AuditService,
  ) {}

  async validateCoupon(
    code: string,
    planId: string,
    lang?: string,
  ): Promise<CouponValidationResponse> {
    const plan = await this.plansService.findOne(planId, lang);
    if (
      plan.id === String(UserPlan.FREE) ||
      plan.isEnterprise ||
      plan.price <= 0
    ) {
      throw new BadRequestException(
        this.i18n.translate('billing.INVALID_PLAN_FOR_CHECKOUT', { lang }),
      );
    }

    const coupon = await this.findAndValidateCouponEntity(code, plan.id, lang);
    const { discountCents, finalAmountCents } = this.computeDiscount(
      plan.price,
      coupon,
    );

    return {
      valid: true,
      code: coupon.code,
      planId: plan.id,
      originalAmountCents: plan.price,
      discountCents,
      finalAmountCents,
    };
  }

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

    let finalAmountCents = plan.price;
    let discountCents = 0;
    let appliedCouponCode: string | null = null;

    if (dto.couponCode?.trim()) {
      const coupon = await this.findAndValidateCouponEntity(
        dto.couponCode,
        plan.id,
        lang,
      );

      // Reserva atômica de uso do cupom
      const couponRepo = this.dataSource.getRepository(PromoCoupon);
      const reserve = await couponRepo
        .createQueryBuilder()
        .update(PromoCoupon)
        .set({ usedCount: () => '"usedCount" + 1' })
        .where(
          'id = :id AND "isActive" = true AND ("maxUses" IS NULL OR "usedCount" < "maxUses")',
          { id: coupon.id },
        )
        .execute();

      if (!reserve.affected) {
        throw new BadRequestException(
          this.i18n.translate('billing.COUPON_LIMIT_REACHED', { lang }),
        );
      }

      const calculated = this.computeDiscount(plan.price, coupon);
      discountCents = calculated.discountCents;
      finalAmountCents = calculated.finalAmountCents;
      appliedCouponCode = coupon.code;
    }

    const externalReference = `sub_${user.id.slice(0, 8)}_${Date.now()}_${randomUUID().slice(0, 8)}`;

    const session = await this.mercadoPagoProvider.createCheckoutSession({
      planId: plan.id,
      planName: plan.name,
      amountCents: finalAmountCents,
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
      amountCents: finalAmountCents,
      couponCode: appliedCouponCode,
      discountCents,
      currency: plan.currency,
      isSandbox: session.isSandbox,
    });

    const saved = await this.subscriptionsRepository.save(subscription);

    await this.auditService?.log({
      actorId: user.id,
      action: 'billing.checkout',
      resourceType: 'subscription',
      resourceId: saved.id,
      metadata: {
        planId: saved.planId,
        amountCents: saved.amountCents,
        couponCode: appliedCouponCode,
        discountCents,
        isSandbox: saved.isSandbox,
      },
    });

    return {
      subscriptionId: saved.id,
      planId: saved.planId,
      originalAmountCents: plan.price,
      discountCents,
      amountCents: saved.amountCents,
      couponCode: appliedCouponCode,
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

    await this.auditService?.log({
      actorId: user.id,
      action: 'billing.subscription_cancelled',
      resourceType: 'subscription',
      resourceId: updated.id,
      metadata: { immediate, planId: updated.planId },
    });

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
    await this.auditService?.log({
      actorId: user.id,
      action: 'billing.subscription_activated',
      resourceType: 'subscription',
      resourceId: activated.id,
      metadata: { planId: activated.planId, sandbox: true },
    });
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
    let affectedTournamentId: string | null = null;
    let ticketNotification: {
      userId: string;
      quantity: number;
      tournamentId: string;
    } | null = null;
    let entryNotification: {
      userId: string;
      tournamentId: string;
    } | null = null;
    let processedDomain: 'subscription' | 'ticket' | 'entry' | 'unmatched' =
      'unmatched';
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

      if (!mappedStatus) {
        return;
      }

      // 1. Pagamento de ingressos (external_reference: tkt_*)
      if (externalReference?.startsWith('tkt_')) {
        const tickets = await manager.find(Ticket, {
          where: { orderReference: externalReference },
        });
        if (tickets.length === 0) {
          return;
        }

        const nextTicketStatus =
          mappedStatus === SubscriptionStatus.ACTIVE
            ? TicketStatus.VALID
            : mappedStatus === SubscriptionStatus.CANCELLED
              ? TicketStatus.REFUNDED
              : TicketStatus.CANCELLED;

        await manager.update(
          Ticket,
          { orderReference: externalReference },
          { status: nextTicketStatus },
        );
        processedDomain = 'ticket';

        if (nextTicketStatus === TicketStatus.VALID) {
          ticketNotification = {
            userId: tickets[0].buyerId,
            quantity: tickets.length,
            tournamentId: tickets[0].tournamentId,
          };
        }
        return;
      }

      // 2. Taxa de inscrição em torneio (external_reference: entry_*)
      if (externalReference?.startsWith('entry_')) {
        const participant = await manager.findOne(TournamentParticipant, {
          where: { entryPaymentReference: externalReference },
        });
        if (!participant) {
          return;
        }

        const nextPaymentStatus =
          mappedStatus === SubscriptionStatus.ACTIVE
            ? ParticipantPaymentStatus.CONFIRMED
            : ParticipantPaymentStatus.REFUNDED;

        await manager.update(
          TournamentParticipant,
          { id: participant.id },
          { paymentStatus: nextPaymentStatus },
        );
        processedDomain = 'entry';
        affectedTournamentId = participant.tournamentId;

        if (
          nextPaymentStatus === ParticipantPaymentStatus.CONFIRMED &&
          participant.userId
        ) {
          entryNotification = {
            userId: participant.userId,
            tournamentId: participant.tournamentId,
          };
        }
        return;
      }

      // 3. Assinatura SaaS (sub_* ou externalSubscriptionId)
      const subscription = externalReference
        ? await manager.findOne(Subscription, { where: { externalReference } })
        : dataId
          ? await manager.findOne(Subscription, {
              where: { externalSubscriptionId: dataId },
            })
          : null;

      if (!subscription) {
        return;
      }

      processedDomain = 'subscription';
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

    if (affectedTournamentId) {
      await this.cacheManager.del(
        CACHE_KEYS.TOURNAMENT_BY_ID(affectedTournamentId),
      );
    }

    if (ticketNotification !== null) {
      const tn = ticketNotification as {
        userId: string;
        quantity: number;
        tournamentId: string;
      };
      await this.notificationsService
        ?.notify({
          userId: tn.userId,
          type: NotificationType.TICKET_CONFIRMED,
          title: 'Ingresso confirmado!',
          body: `${tn.quantity} ingresso(s) liberado(s) na sua carteira. Apresente o QR Code na entrada.`,
          actionUrl: `/tournaments/${tn.tournamentId}`,
        })
        .catch(() => {});
    }

    if (entryNotification !== null) {
      const en = entryNotification as {
        userId: string;
        tournamentId: string;
      };
      await this.notificationsService
        ?.notify({
          userId: en.userId,
          type: NotificationType.SYSTEM,
          title: 'Inscrição confirmada!',
          body: 'Seu pagamento de inscrição no campeonato foi aprovado.',
          actionUrl: `/tournaments/${en.tournamentId}`,
        })
        .catch(() => {});
    }

    await this.auditService?.log({
      actorId: affectedUserId,
      action: 'billing.webhook_processed',
      resourceType: processedDomain,
      resourceId: externalReference ?? dataId ?? eventId,
      metadata: { eventId, eventType, mappedStatus },
    });

    return { received: true, status: mappedStatus ?? undefined };
  }

  async createCoupon(
    dto: CreateCouponDto,
    actorId: string,
    lang?: string,
  ): Promise<PromoCoupon> {
    if (!dto.discountPercent && !dto.discountCents) {
      throw new BadRequestException(
        this.i18n.translate('billing.INVALID_COUPON_DISCOUNT', { lang }),
      );
    }

    const repo = this.dataSource.getRepository(PromoCoupon);
    const code = dto.code.trim().toUpperCase();
    const existing = await repo.findOne({ where: { code } });
    if (existing) {
      throw new ConflictException(
        this.i18n.translate('billing.COUPON_CODE_EXISTS', { lang }),
      );
    }

    const coupon = repo.create({
      code,
      description: dto.description?.trim() ?? null,
      discountPercent: dto.discountPercent ?? null,
      discountCents: dto.discountCents ?? null,
      maxUses: dto.maxUses ?? null,
      applicablePlans: dto.applicablePlans ?? null,
      expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
      isActive: dto.isActive ?? true,
    });

    const saved = await repo.save(coupon);
    await this.auditService?.log({
      actorId,
      action: 'billing.coupon_created',
      resourceType: 'promo_coupon',
      resourceId: saved.id,
      metadata: { code: saved.code },
    });
    return saved;
  }

  async listCoupons(): Promise<PromoCoupon[]> {
    return this.dataSource.getRepository(PromoCoupon).find({
      order: { createdAt: 'DESC' },
    });
  }

  async updateCoupon(
    id: string,
    dto: UpdateCouponDto,
    lang?: string,
  ): Promise<PromoCoupon> {
    const repo = this.dataSource.getRepository(PromoCoupon);
    const coupon = await repo.findOne({ where: { id } });
    if (!coupon) {
      throw new NotFoundException(
        this.i18n.translate('billing.COUPON_NOT_FOUND', { lang }),
      );
    }

    if (dto.code !== undefined) coupon.code = dto.code.trim().toUpperCase();
    if (dto.description !== undefined)
      coupon.description = dto.description.trim();
    if (dto.discountPercent !== undefined)
      coupon.discountPercent = dto.discountPercent;
    if (dto.discountCents !== undefined)
      coupon.discountCents = dto.discountCents;
    if (dto.maxUses !== undefined) coupon.maxUses = dto.maxUses;
    if (dto.applicablePlans !== undefined)
      coupon.applicablePlans = dto.applicablePlans;
    if (dto.expiresAt !== undefined) coupon.expiresAt = new Date(dto.expiresAt);
    if (dto.isActive !== undefined) coupon.isActive = dto.isActive;

    return repo.save(coupon);
  }

  async removeCoupon(id: string, lang?: string): Promise<void> {
    const repo = this.dataSource.getRepository(PromoCoupon);
    const coupon = await repo.findOne({ where: { id } });
    if (!coupon) {
      throw new NotFoundException(
        this.i18n.translate('billing.COUPON_NOT_FOUND', { lang }),
      );
    }
    await repo.remove(coupon);
  }

  private async findAndValidateCouponEntity(
    rawCode: string,
    planId: string,
    lang?: string,
  ): Promise<PromoCoupon> {
    const code = rawCode.trim().toUpperCase();
    const coupon = await this.dataSource.getRepository(PromoCoupon).findOne({
      where: { code, isActive: true },
    });

    if (!coupon) {
      throw new NotFoundException(
        this.i18n.translate('billing.COUPON_NOT_FOUND', { lang }),
      );
    }

    if (coupon.expiresAt && coupon.expiresAt < new Date()) {
      throw new BadRequestException(
        this.i18n.translate('billing.COUPON_EXPIRED', { lang }),
      );
    }

    if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) {
      throw new BadRequestException(
        this.i18n.translate('billing.COUPON_LIMIT_REACHED', { lang }),
      );
    }

    if (
      coupon.applicablePlans &&
      coupon.applicablePlans.length > 0 &&
      !coupon.applicablePlans.includes(planId)
    ) {
      throw new BadRequestException(
        this.i18n.translate('billing.COUPON_NOT_APPLICABLE', { lang }),
      );
    }

    return coupon;
  }

  private computeDiscount(
    originalPriceCents: number,
    coupon: PromoCoupon,
  ): { discountCents: number; finalAmountCents: number } {
    const percentDiscount = coupon.discountPercent
      ? Math.round((originalPriceCents * coupon.discountPercent) / 100)
      : 0;
    const fixedDiscount = coupon.discountCents ?? 0;
    const rawDiscount = Math.max(percentDiscount, fixedDiscount);
    const finalAmountCents = Math.max(100, originalPriceCents - rawDiscount);
    const discountCents = Math.max(0, originalPriceCents - finalAmountCents);

    return { discountCents, finalAmountCents };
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
