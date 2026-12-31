import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { I18nService } from 'nestjs-i18n';
import type { DataSource, Repository } from 'typeorm';
import type { MercadoPagoProvider } from '../billing/providers/mercado-pago.provider';
import type { NotificationsService } from '../notifications/notifications.service';
import type { User } from '../users/entities/user.entity';
import { UserPlan, UserProvider, UserRole } from '../users/enums';
import type { TicketBatch } from './entities/ticket-batch.entity';
import type { Ticket } from './entities/ticket.entity';
import { TicketStatus } from './enums/ticket-status.enum';
import { TicketsService } from './tickets.service';

function makeUser(id: string, role: UserRole = UserRole.USER): User {
  return {
    id,
    name: `User ${id}`,
    email: `${id}@example.com`,
    password: null,
    provider: UserProvider.LOCAL,
    providerId: null,
    avatarUrl: null,
    username: null,
    isProfilePublic: true,
    emailVerified: true,
    isActive: true,
    role,
    plan: UserPlan.PRO,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe('TicketsService', () => {
  let service: TicketsService;
  let batchesRepo: {
    create: jest.Mock;
    save: jest.Mock;
    find: jest.Mock;
    findOne: jest.Mock;
    count: jest.Mock;
  };
  let ticketsRepo: {
    find: jest.Mock;
    findOne: jest.Mock;
    update: jest.Mock;
  };
  let mercadoPagoProvider: { createCheckoutSession: jest.Mock };
  let notificationsService: { notify: jest.Mock };
  let envMap: Record<string, string>;
  let configService: { get: jest.Mock };
  let qb: {
    update: jest.Mock;
    set: jest.Mock;
    where: jest.Mock;
    execute: jest.Mock;
  };
  let manager: {
    findOne: jest.Mock;
    createQueryBuilder: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
  };
  let tournamentRepo: { findOne: jest.Mock };
  let dataSource: { transaction: jest.Mock; getRepository: jest.Mock };
  let i18n: { translate: jest.Mock };

  beforeEach(() => {
    envMap = { NODE_ENV: 'development' };
    qb = {
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    manager = {
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(() => qb),
      create: jest.fn((_entity, data) => ({ ...data })),
      save: jest.fn(async (_entity, data) =>
        Array.isArray(data)
          ? data.map((item, idx) => ({ id: `tkt-${idx}`, ...item }))
          : { id: 'tkt-1', ...data },
      ),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    tournamentRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 't-1',
        name: 'Copa Final',
        createdById: 'owner-1',
        platformFeePercent: 5,
      }),
    };
    dataSource = {
      transaction: jest.fn(async (cb) => cb(manager)),
      getRepository: jest.fn(() => tournamentRepo),
    };
    batchesRepo = {
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(async (data) => ({ id: 'batch-1', ...data })),
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      count: jest.fn().mockResolvedValue(1),
    };
    ticketsRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    mercadoPagoProvider = {
      createCheckoutSession: jest.fn().mockResolvedValue({
        externalSubscriptionId: 'mp_sbx_123',
        checkoutUrl: 'http://localhost:3001/billing/checkout?sandbox=true',
        isSandbox: true,
      }),
    };
    notificationsService = {
      notify: jest.fn().mockResolvedValue({}),
    };
    configService = { get: jest.fn((key: string) => envMap[key]) };
    i18n = { translate: jest.fn((key: string) => key) };

    service = new TicketsService(
      batchesRepo as unknown as Repository<TicketBatch>,
      ticketsRepo as unknown as Repository<Ticket>,
      mercadoPagoProvider as unknown as MercadoPagoProvider,
      notificationsService as unknown as NotificationsService,
      configService as unknown as ConfigService,
      dataSource as unknown as DataSource,
      i18n as unknown as I18nService,
    );
  });

  it('issues immediately valid tickets for free batches and notifies buyer', async () => {
    manager.findOne.mockResolvedValueOnce({
      id: 'batch-free',
      tournamentId: 't-1',
      name: 'Cortesia',
      priceCents: 0,
      currency: 'BRL',
      isActive: true,
      tournament: { name: 'Copa Final', platformFeePercent: 5 },
    });

    const res = await service.checkout(
      { batchId: 'batch-free', quantity: 2 },
      makeUser('buyer-1'),
    );

    expect(res.status).toBe(TicketStatus.VALID);
    expect(res.tickets).toHaveLength(2);
    expect(res.tickets[0].code).toMatch(/^TKT-[A-F0-9]{12}$/);
    expect(mercadoPagoProvider.createCheckoutSession).not.toHaveBeenCalled();
    expect(notificationsService.notify).toHaveBeenCalled();
  });

  it('creates pending sandbox tickets for paid batches and rejects sold-out', async () => {
    manager.findOne.mockResolvedValueOnce({
      id: 'batch-paid',
      tournamentId: 't-1',
      name: '1º Lote',
      priceCents: 2000,
      currency: 'BRL',
      isActive: true,
      tournament: { name: 'Copa Final', platformFeePercent: 5 },
    });

    const res = await service.checkout(
      { batchId: 'batch-paid', quantity: 2 },
      makeUser('buyer-1'),
    );
    expect(res.status).toBe(TicketStatus.PENDING);
    expect(res.totalAmountCents).toBe(4000);
    expect(res.tickets[0].platformFeeCents).toBe(100);

    manager.findOne.mockResolvedValueOnce({
      id: 'batch-paid',
      tournamentId: 't-1',
      name: '1º Lote',
      priceCents: 2000,
      currency: 'BRL',
      isActive: true,
    });
    qb.execute.mockResolvedValueOnce({ affected: 0 });
    await expect(
      service.checkout({ batchId: 'batch-paid', quantity: 2 }, makeUser('b2')),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('blocks sandbox ticket confirmation in production', async () => {
    envMap.NODE_ENV = 'production';
    await expect(
      service.confirmSandboxOrder('ord-1', makeUser('buyer-1')),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('performs atomic check-in and rejects duplicate or unauthorized check-ins', async () => {
    ticketsRepo.findOne.mockResolvedValueOnce({
      id: 'tkt-1',
      code: 'TKT-AAA111BBB222',
      status: TicketStatus.VALID,
      tournament: { createdById: 'owner-1' },
    });
    const checked = await service.checkIn(
      { code: 'tkt-aaa111bbb222' },
      makeUser('owner-1'),
    );
    expect(checked.status).toBe(TicketStatus.CHECKED_IN);

    ticketsRepo.findOne.mockResolvedValueOnce({
      id: 'tkt-1',
      code: 'TKT-AAA111BBB222',
      status: TicketStatus.CHECKED_IN,
      tournament: { createdById: 'owner-1' },
    });
    await expect(
      service.checkIn({ code: 'TKT-AAA111BBB222' }, makeUser('owner-1')),
    ).rejects.toBeInstanceOf(ConflictException);

    ticketsRepo.findOne.mockResolvedValueOnce({
      id: 'tkt-2',
      code: 'TKT-CCC333DDD444',
      status: TicketStatus.VALID,
      tournament: { createdById: 'owner-1' },
    });
    await expect(
      service.checkIn({ code: 'TKT-CCC333DDD444' }, makeUser('stranger')),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('computes accurate tournament sales summary', async () => {
    ticketsRepo.find.mockResolvedValueOnce([
      {
        status: TicketStatus.VALID,
        unitPriceCents: 2000,
        platformFeeCents: 100,
      },
      {
        status: TicketStatus.CHECKED_IN,
        unitPriceCents: 2000,
        platformFeeCents: 100,
      },
      {
        status: TicketStatus.PENDING,
        unitPriceCents: 2000,
        platformFeeCents: 100,
      },
    ]);

    const summary = await service.getTournamentSalesSummary(
      't-1',
      makeUser('owner-1'),
    );
    expect(summary).toEqual({
      tournamentId: 't-1',
      totalBatches: 1,
      totalTicketsSold: 2,
      totalCheckedIn: 1,
      grossRevenueCents: 4000,
      platformFeesCents: 200,
      netOrganizerRevenueCents: 3800,
    });
  });

  it('compensates and releases batch stock when Mercado Pago fails during checkout', async () => {
    manager.findOne.mockResolvedValueOnce({
      id: 'batch-paid',
      tournamentId: 't-1',
      name: '1º Lote',
      priceCents: 2000,
      currency: 'BRL',
      isActive: true,
      tournament: { name: 'Copa Final', platformFeePercent: 5 },
    });
    mercadoPagoProvider.createCheckoutSession.mockRejectedValueOnce(
      new Error('MP timeout'),
    );

    await expect(
      service.checkout({ batchId: 'batch-paid', quantity: 2 }, makeUser('b1')),
    ).rejects.toThrow('MP timeout');

    // Transaction 1 reserves stock, Transaction 2 releases it & cancels pending tickets
    expect(dataSource.transaction).toHaveBeenCalledTimes(2);
    expect(manager.update).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: TicketStatus.PENDING }),
      { status: TicketStatus.CANCELLED },
    );
  });

  it('rejects confirmSandboxOrder when tickets are already cancelled/expired', async () => {
    ticketsRepo.find.mockResolvedValueOnce([
      {
        id: 'tkt-old',
        orderReference: 'tkt_expired_1',
        buyerId: 'buyer-1',
        isSandbox: true,
        status: TicketStatus.CANCELLED,
      },
    ]);

    await expect(
      service.confirmSandboxOrder('tkt_expired_1', makeUser('buyer-1')),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
