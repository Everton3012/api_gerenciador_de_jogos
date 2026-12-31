import { createHmac } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Cache } from 'cache-manager';
import type { ConfigService } from '@nestjs/config';
import type { I18nService } from 'nestjs-i18n';
import type { DataSource, Repository } from 'typeorm';
import { CACHE_KEYS } from '../common/constants/cache.constants';
import type { PlansService } from '../plans/plans.service';
import { User } from '../users/entities/user.entity';
import { UserPlan, UserProvider, UserRole } from '../users/enums';
import { BillingService } from './billing.service';
import { PaymentWebhookEvent } from './entities/payment-webhook-event.entity';
import { Subscription } from './entities/subscription.entity';
import {
  BillingProvider,
  CancellationMode,
  CancellationReason,
  SubscriptionStatus,
} from './enums';
import { MercadoPagoProvider } from './providers/mercado-pago.provider';
import { TicketStatus } from '../tickets/enums/ticket-status.enum';

function makeUser(
  id = '11111111-1111-4111-8111-111111111111',
  role: UserRole = UserRole.USER,
): User {
  return {
    id,
    name: 'Player One',
    email: 'player1@example.com',
    password: null,
    provider: UserProvider.LOCAL,
    providerId: null,
    avatarUrl: null,
    username: null,
    isProfilePublic: true,
    emailVerified: true,
    isActive: true,
    role,
    plan: UserPlan.FREE,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe('BillingService & MercadoPagoProvider', () => {
  let service: BillingService;
  let provider: MercadoPagoProvider;
  let subscriptionsRepo: {
    create: jest.Mock;
    save: jest.Mock;
    find: jest.Mock;
    findOne: jest.Mock;
    findAndCount: jest.Mock;
  };
  let plansService: { findOne: jest.Mock };
  let envMap: Record<string, string | undefined>;
  let configService: { get: jest.Mock };
  let manager: {
    find: jest.Mock;
    findOne: jest.Mock;
    findOneOrFail: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let batchQb: {
    update: jest.Mock;
    set: jest.Mock;
    where: jest.Mock;
    execute: jest.Mock;
  };
  let couponRepo: {
    findOne: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let dataSource: { transaction: jest.Mock; getRepository: jest.Mock };
  let cacheManager: { del: jest.Mock };
  let i18n: { translate: jest.Mock };

  beforeEach(() => {
    envMap = {
      NODE_ENV: 'development',
      BILLING_SANDBOX_MODE: 'true',
      FRONTEND_URL: 'http://localhost:3001',
      API_URL: 'http://localhost:3000',
    };

    configService = {
      get: jest.fn((key: string) => envMap[key]),
    };

    provider = new MercadoPagoProvider(
      configService as unknown as ConfigService,
    );

    subscriptionsRepo = {
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(async (data) => ({ id: data.id ?? 'sub-1', ...data })),
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
    };

    plansService = {
      findOne: jest.fn().mockResolvedValue({
        id: 'pro',
        name: 'Pro',
        price: 5990,
        currency: 'BRL',
        isEnterprise: false,
      }),
    };

    batchQb = {
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 1 }),
    };

    manager = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
      findOneOrFail: jest.fn(),
      create: jest.fn((_entity, data) => ({ ...data })),
      save: jest.fn(async (_entity, data) => ({
        id: data.id ?? 'saved-1',
        ...data,
      })),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      createQueryBuilder: jest.fn(() => batchQb),
    };

    const couponQb = {
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    couponRepo = {
      findOne: jest.fn().mockResolvedValue(null),
      createQueryBuilder: jest.fn(() => couponQb),
    };

    dataSource = {
      transaction: jest.fn(async (cb) => cb(manager)),
      getRepository: jest.fn(() => couponRepo),
    };
    cacheManager = {
      del: jest.fn().mockResolvedValue(undefined),
    };
    i18n = {
      translate: jest.fn((key: string) => key),
    };

    service = new BillingService(
      subscriptionsRepo as unknown as Repository<Subscription>,
      plansService as unknown as PlansService,
      provider,
      configService as unknown as ConfigService,
      dataSource as unknown as DataSource,
      i18n as unknown as I18nService,
      cacheManager as unknown as Cache,
    );
  });

  it('creates a sandbox checkout session for the Pro plan', async () => {
    const result = await service.createCheckout(makeUser(), { planId: 'pro' });

    expect(result.isSandbox).toBe(true);
    expect(result.planId).toBe('pro');
    expect(result.amountCents).toBe(5990);
    expect(result.status).toBe(SubscriptionStatus.PENDING);
    expect(result.checkoutUrl).toContain(
      'http://localhost:3001/billing/checkout',
    );
  });

  it('rejects checkout for free or enterprise plans', async () => {
    plansService.findOne.mockResolvedValueOnce({
      id: 'free',
      name: 'Free',
      price: 0,
      currency: 'BRL',
      isEnterprise: false,
    });

    await expect(
      service.createCheckout(makeUser(), { planId: 'free' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('verifies Mercado Pago HMAC webhook signatures strictly when secret is configured', () => {
    envMap.MERCADO_PAGO_WEBHOOK_SECRET = 'super-webhook-secret';
    const dataId = '987654321';
    const requestId = 'req-abc-123';
    const ts = '1700000000';
    const manifest = `id:${dataId};request-id:${requestId};ts:${ts};`;
    const validSig = createHmac('sha256', 'super-webhook-secret')
      .update(manifest)
      .digest('hex');

    expect(() =>
      provider.verifyWebhookSignature(
        `ts=${ts},v1=${validSig}`,
        requestId,
        dataId,
      ),
    ).not.toThrow();

    expect(() =>
      provider.verifyWebhookSignature(
        `ts=${ts},v1=${'0'.repeat(64)}`,
        requestId,
        dataId,
      ),
    ).toThrow(UnauthorizedException);
  });

  it('rejects unsigned webhooks in production when secret is missing', () => {
    envMap.NODE_ENV = 'production';
    envMap.MERCADO_PAGO_WEBHOOK_SECRET = undefined;

    expect(() =>
      provider.verifyWebhookSignature(undefined, undefined, '123'),
    ).toThrow(UnauthorizedException);
  });

  it('upgrades user plan on approved webhook and ignores duplicate events', async () => {
    const user = makeUser();
    const sub: Partial<Subscription> = {
      id: 'sub-1',
      userId: user.id,
      planId: 'pro',
      externalReference: 'ref-123',
      status: SubscriptionStatus.PENDING,
    };

    manager.findOne
      .mockResolvedValueOnce(null) // webhook event not seen
      .mockResolvedValueOnce(sub); // subscription lookup

    const res1 = await service.handleMercadoPagoWebhook(
      {
        id: 'evt-1',
        type: 'payment',
        data: {
          id: 'pay-1',
          status: 'approved',
          external_reference: 'ref-123',
        },
      },
      {},
    );

    expect(res1).toEqual({
      received: true,
      status: SubscriptionStatus.ACTIVE,
    });
    expect(manager.update).toHaveBeenCalledWith(
      User,
      { id: user.id },
      { plan: UserPlan.PRO },
    );
    expect(cacheManager.del).toHaveBeenCalledWith(
      CACHE_KEYS.USER_PLAN(user.id),
    );

    // Duplicate delivery
    cacheManager.del.mockClear();
    manager.findOne.mockResolvedValueOnce({
      id: 'wh-1',
      provider: BillingProvider.MERCADO_PAGO,
      eventId: 'evt-1',
    } as PaymentWebhookEvent);

    const res2 = await service.handleMercadoPagoWebhook(
      {
        id: 'evt-1',
        type: 'payment',
        data: {
          id: 'pay-1',
          status: 'approved',
          external_reference: 'ref-123',
        },
      },
      {},
    );

    expect(res2).toEqual({ received: true, duplicate: true });
    expect(cacheManager.del).not.toHaveBeenCalled();
  });

  it('blocks sandbox confirmation in production', async () => {
    envMap.NODE_ENV = 'production';
    await expect(
      service.confirmSandboxSubscription('sub-1', makeUser()),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('immediately cancels subscription and downgrades user to Free with cache invalidation', async () => {
    const user = makeUser();
    subscriptionsRepo.findOne.mockResolvedValueOnce({
      id: 'sub-active',
      userId: user.id,
      planId: 'pro',
      status: SubscriptionStatus.ACTIVE,
      cancelAtPeriodEnd: false,
    });

    const updated = await service.cancelMySubscription(user, {
      immediate: true,
    });

    expect(updated.status).toBe(SubscriptionStatus.CANCELLED);
    expect(manager.update).toHaveBeenCalledWith(
      User,
      { id: user.id },
      { plan: UserPlan.FREE },
    );
    expect(cacheManager.del).toHaveBeenCalledWith(
      CACHE_KEYS.USER_BY_ID(user.id),
    );
    expect(cacheManager.del).toHaveBeenCalledWith(
      CACHE_KEYS.USER_PLAN(user.id),
    );
  });

  it('validates promo coupon and applies percentage discount in checkout', async () => {
    couponRepo.findOne.mockResolvedValue({
      id: 'cp-1',
      code: 'LANCAMENTO20',
      discountPercent: 20,
      discountCents: null,
      maxUses: 100,
      usedCount: 0,
      applicablePlans: ['pro'],
      expiresAt: null,
      isActive: true,
    });

    const preview = await service.validateCoupon('lancamento20', 'pro');
    expect(preview).toMatchObject({
      valid: true,
      code: 'LANCAMENTO20',
      originalAmountCents: 5990,
      discountCents: 1198,
      finalAmountCents: 4792,
    });

    const checkout = await service.createCheckout(makeUser(), {
      planId: 'pro',
      couponCode: 'LANCAMENTO20',
    });
    expect(checkout.amountCents).toBe(4792);
    expect(checkout.discountCents).toBe(1198);
    expect(checkout.couponCode).toBe('LANCAMENTO20');
  });

  it('processes unified webhook for tickets (tkt_*) and tournament entries (entry_*)', async () => {
    manager.findOne.mockResolvedValueOnce(null);
    manager.find.mockResolvedValueOnce([
      {
        id: 'tk-1',
        batchId: 'b-1',
        buyerId: 'buyer-1',
        tournamentId: 't-1',
        status: TicketStatus.PENDING,
      },
    ]);

    const tktRes = await service.handleMercadoPagoWebhook(
      {
        id: 'evt-tkt-1',
        type: 'payment',
        data: {
          id: 'pay-tkt-1',
          status: 'approved',
          external_reference: 'tkt_order_abc',
        },
      },
      {},
    );
    expect(tktRes).toEqual({
      received: true,
      status: SubscriptionStatus.ACTIVE,
    });

    manager.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: 'part-1',
      userId: 'player-1',
      tournamentId: 't-1',
      entryPaymentReference: 'entry_xyz',
    });

    const entryRes = await service.handleMercadoPagoWebhook(
      {
        id: 'evt-entry-1',
        type: 'payment',
        data: {
          id: 'pay-entry-1',
          status: 'approved',
          external_reference: 'entry_xyz',
        },
      },
      {},
    );
    expect(entryRes).toEqual({
      received: true,
      status: SubscriptionStatus.ACTIVE,
    });
    expect(cacheManager.del).toHaveBeenCalledWith(
      CACHE_KEYS.TOURNAMENT_BY_ID('t-1'),
    );
  });

  it('releases ticket batch stock on refund webhook without downgrading checked-in tickets', async () => {
    manager.findOne.mockResolvedValueOnce(null);
    manager.find.mockResolvedValueOnce([
      {
        id: 'tk-pending',
        batchId: 'batch-1',
        buyerId: 'buyer-1',
        tournamentId: 't-1',
        status: TicketStatus.PENDING,
      },
      {
        id: 'tk-checked',
        batchId: 'batch-1',
        buyerId: 'buyer-1',
        tournamentId: 't-1',
        status: TicketStatus.CHECKED_IN,
      },
    ]);

    await service.handleMercadoPagoWebhook(
      {
        id: 'evt-refund-1',
        type: 'payment',
        data: {
          id: 'pay-ref-1',
          status: 'refunded',
          external_reference: 'tkt_refund_order',
        },
      },
      {},
    );

    expect(batchQb.execute).toHaveBeenCalledTimes(1);
    expect(manager.update).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: expect.anything() }),
      { status: TicketStatus.REFUNDED },
    );
  });

  it('rolls back coupon reservation when subscription save fails', async () => {
    couponRepo.findOne.mockResolvedValueOnce({
      id: 'cp-rollback',
      code: 'FAIL10',
      discountPercent: 10,
      discountCents: null,
      maxUses: 5,
      usedCount: 0,
      applicablePlans: null,
      expiresAt: null,
      isActive: true,
    });
    subscriptionsRepo.save.mockRejectedValueOnce(new Error('DB write error'));

    await expect(
      service.createCheckout(makeUser(), {
        planId: 'pro',
        couponCode: 'FAIL10',
      }),
    ).rejects.toThrow('DB write error');

    // First call increments usedCount, second call decrements it on failure
    expect(couponRepo.createQueryBuilder).toHaveBeenCalledTimes(2);
  });

  it('reconciles expired subscriptions and releases abandoned pending tickets', async () => {
    manager.find
      .mockResolvedValueOnce([
        {
          id: 'sub-exp-1',
          userId: 'u-exp',
          planId: 'pro',
          status: SubscriptionStatus.ACTIVE,
          cancelAtPeriodEnd: true,
          currentPeriodEnd: new Date(Date.now() - 60_000),
          cancelledAt: null,
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'tk-stale-1',
          batchId: 'batch-9',
          orderReference: 'tkt_old_1',
          status: TicketStatus.PENDING,
        },
        {
          id: 'tk-stale-2',
          batchId: 'batch-9',
          orderReference: 'tkt_old_1',
          status: TicketStatus.PENDING,
        },
      ]);

    const res = await service.reconcileExpired('admin-1');
    expect(res).toEqual({
      expiredSubscriptions: 1,
      releasedTickets: 2,
      releasedOrders: 1,
    });
    expect(manager.update).toHaveBeenCalledWith(
      User,
      { id: 'u-exp' },
      { plan: UserPlan.FREE },
    );
    expect(cacheManager.del).toHaveBeenCalledWith(
      CACHE_KEYS.USER_PLAN('u-exp'),
    );
    expect(batchQb.execute).toHaveBeenCalledTimes(1);
  });

  it('rejects Enterprise direct checkout with contact-sales error message', async () => {
    plansService.findOne.mockResolvedValueOnce({
      id: 'enterprise',
      name: 'Enterprise',
      price: 0,
      currency: 'BRL',
      isEnterprise: true,
    });

    await expect(
      service.createCheckout(makeUser(), { planId: 'enterprise' }),
    ).rejects.toThrow('billing.ENTERPRISE_REQUIRES_CONTACT');
  });

  it('supports end_of_period cancellation with reason, 7-day refund window, and reactivation', async () => {
    const user = makeUser();
    const now = new Date();
    const periodEnd = new Date(now.getTime() + 25 * 24 * 60 * 60 * 1000);

    subscriptionsRepo.find.mockResolvedValueOnce([
      {
        id: 'sub-1',
        userId: user.id,
        planId: 'pro',
        status: SubscriptionStatus.ACTIVE,
        cancelAtPeriodEnd: false,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
      },
    ]);

    const subInfo = await service.getMySubscription(user.id);
    expect(subInfo.cancellationOptions.canCancel).toBe(true);
    expect(subInfo.cancellationOptions.canReactivate).toBe(false);
    expect(subInfo.cancellationOptions.withinRefundWindow).toBe(true);

    subscriptionsRepo.findOne.mockResolvedValueOnce({
      id: 'sub-1',
      userId: user.id,
      planId: 'pro',
      status: SubscriptionStatus.ACTIVE,
      cancelAtPeriodEnd: false,
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd,
    });

    const scheduled = await service.cancelMySubscription(user, {
      mode: CancellationMode.END_OF_PERIOD,
      reason: CancellationReason.TEMPORARY_PAUSE,
      feedback: 'Volto no próximo trimestre',
    });
    expect(scheduled.mode).toBe(CancellationMode.END_OF_PERIOD);
    expect(scheduled.cancelAtPeriodEnd).toBe(true);
    expect(scheduled.cancellationReason).toBe(
      CancellationReason.TEMPORARY_PAUSE,
    );
    expect(scheduled.refundEligible).toBe(true);

    subscriptionsRepo.findOne.mockResolvedValueOnce({
      id: 'sub-old',
      userId: user.id,
      planId: 'pro',
      status: SubscriptionStatus.ACTIVE,
      cancelAtPeriodEnd: false,
      currentPeriodStart: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000),
      currentPeriodEnd: periodEnd,
    });
    await expect(
      service.cancelMySubscription(user, {
        mode: CancellationMode.IMMEDIATE,
        requestRefund: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    subscriptionsRepo.findOne.mockResolvedValueOnce({
      id: 'sub-1',
      userId: user.id,
      planId: 'pro',
      status: SubscriptionStatus.ACTIVE,
      cancelAtPeriodEnd: true,
      currentPeriodEnd: periodEnd,
      cancellationReason: CancellationReason.TEMPORARY_PAUSE,
      cancellationFeedback: 'Volto no próximo trimestre',
    });
    const reactivated = await service.reactivateMySubscription(user);
    expect(reactivated.cancelAtPeriodEnd).toBe(false);
    expect(reactivated.cancellationReason).toBeNull();
  });

  it('blocks duplicate checkout for same active plan and duplicate end_of_period cancellation', async () => {
    const user = makeUser();
    const future = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000);

    subscriptionsRepo.findOne.mockResolvedValueOnce({
      id: 'sub-existing',
      userId: user.id,
      planId: 'pro',
      status: SubscriptionStatus.ACTIVE,
      cancelAtPeriodEnd: false,
      currentPeriodEnd: future,
    });
    await expect(
      service.createCheckout(user, { planId: 'pro' }),
    ).rejects.toBeInstanceOf(ConflictException);

    subscriptionsRepo.findOne.mockResolvedValueOnce({
      id: 'sub-already-cancelling',
      userId: user.id,
      planId: 'pro',
      status: SubscriptionStatus.ACTIVE,
      cancelAtPeriodEnd: true,
      currentPeriodEnd: future,
    });
    await expect(
      service.cancelMySubscription(user, {
        mode: CancellationMode.END_OF_PERIOD,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('supersedes previous active subscriptions on upgrade and skips downgrade in reconcile if another is active', async () => {
    const user = makeUser();
    const newSub: Partial<Subscription> = {
      id: 'sub-pro-new',
      userId: user.id,
      planId: 'pro',
      externalReference: 'ref-upgrade',
      status: SubscriptionStatus.PENDING,
    };
    manager.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce(newSub);

    await service.handleMercadoPagoWebhook(
      {
        id: 'evt-upgrade-1',
        type: 'payment',
        data: {
          id: 'pay-upg-1',
          status: 'approved',
          external_reference: 'ref-upgrade',
        },
      },
      {},
    );

    expect(manager.update).toHaveBeenCalledWith(
      Subscription,
      expect.objectContaining({
        userId: user.id,
        status: SubscriptionStatus.ACTIVE,
      }),
      expect.objectContaining({
        status: SubscriptionStatus.CANCELLED,
        cancelAtPeriodEnd: false,
      }),
    );

    // If user still has another active subscription, reconcileExpired must not downgrade them to FREE
    manager.update.mockClear();
    manager.find
      .mockResolvedValueOnce([
        {
          id: 'sub-old-basic',
          userId: user.id,
          planId: 'basic',
          status: SubscriptionStatus.ACTIVE,
          cancelAtPeriodEnd: true,
          currentPeriodEnd: new Date(Date.now() - 60_000),
          cancelledAt: null,
        },
      ])
      .mockResolvedValueOnce([]);
    manager.findOne.mockResolvedValueOnce({
      id: 'sub-pro-new',
      userId: user.id,
      status: SubscriptionStatus.ACTIVE,
    });

    await service.reconcileExpired();
    expect(manager.update).not.toHaveBeenCalledWith(
      User,
      { id: user.id },
      { plan: UserPlan.FREE },
    );
  });

  it('uses whitelisted mobile deep link returnUrl in checkout and rejects unwhitelisted ones', async () => {
    envMap.MOBILE_ALLOWED_REDIRECT_URIS = 'jogosapp://billing';

    const ok = await service.createCheckout(makeUser(), {
      planId: 'pro',
      returnUrl: 'jogosapp://billing',
    });
    expect(ok.checkoutUrl).toMatch(/^jogosapp:\/\/billing\/checkout\?/);

    const blocked = await service.createCheckout(makeUser(), {
      planId: 'pro',
      returnUrl: 'https://evil.com/billing',
    });
    expect(blocked.checkoutUrl).toMatch(
      /^http:\/\/localhost:3001\/billing\/checkout\?/,
    );
  });
});
