import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { I18nService } from 'nestjs-i18n';
import { DataSource, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { MercadoPagoProvider } from '../billing/providers/mercado-pago.provider';
import { MailService } from '../common/mail/mail.service';
import { assertOwnerOrAdmin } from '../common/utils/ownership.util';
import { generateCode } from '../common/utils/string.util';
import { NotificationType } from '../notifications/enums/notification-type.enum';
import { NotificationsService } from '../notifications/notifications.service';
import { Tournament } from '../tournaments/entities/tournament.entity';
import type { User } from '../users/entities/user.entity';
import { UserRole } from '../users/enums';
import { CheckInTicketDto } from './dto/check-in-ticket.dto';
import { CheckoutTicketsDto } from './dto/checkout-tickets.dto';
import { CreateTicketBatchDto } from './dto/create-ticket-batch.dto';
import { UpdateTicketBatchDto } from './dto/update-ticket-batch.dto';
import { TicketBatch } from './entities/ticket-batch.entity';
import { Ticket } from './entities/ticket.entity';
import { TicketStatus } from './enums/ticket-status.enum';

export interface PublicTicketBatch extends TicketBatch {
  quantityAvailable: number;
}

export interface TicketCheckoutResponse {
  orderReference: string;
  batchId: string;
  tournamentId: string;
  quantity: number;
  unitPriceCents: number;
  totalAmountCents: number;
  currency: string;
  status: TicketStatus;
  isSandbox: boolean;
  checkoutUrl: string | null;
  tickets: Ticket[];
}

export interface TournamentTicketsSummary {
  tournamentId: string;
  totalBatches: number;
  totalTicketsSold: number;
  totalCheckedIn: number;
  grossRevenueCents: number;
  platformFeesCents: number;
  netOrganizerRevenueCents: number;
}

@Injectable()
export class TicketsService {
  constructor(
    @InjectRepository(TicketBatch)
    private readonly batchesRepository: Repository<TicketBatch>,
    @InjectRepository(Ticket)
    private readonly ticketsRepository: Repository<Ticket>,
    private readonly mercadoPagoProvider: MercadoPagoProvider,
    private readonly notificationsService: NotificationsService,
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
    private readonly i18n: I18nService,
    @Optional() private readonly auditService?: AuditService,
    @Optional() private readonly mailService?: MailService,
  ) {}

  async createBatch(
    tournamentId: string,
    dto: CreateTicketBatchDto,
    currentUser: User,
    lang?: string,
  ): Promise<TicketBatch> {
    const tournament = await this.findTournamentOrFail(tournamentId, lang);
    assertOwnerOrAdmin(tournament.createdById, currentUser, this.i18n, lang);
    this.validateSalesWindow(dto.salesStartsAt, dto.salesEndsAt, lang);

    const batch = this.batchesRepository.create({
      tournamentId,
      name: dto.name.trim(),
      description: dto.description?.trim() ?? null,
      priceCents: dto.priceCents,
      quantityTotal: dto.quantityTotal,
      salesStartsAt: dto.salesStartsAt ? new Date(dto.salesStartsAt) : null,
      salesEndsAt: dto.salesEndsAt ? new Date(dto.salesEndsAt) : null,
      isActive: dto.isActive ?? true,
    });

    return this.batchesRepository.save(batch);
  }

  async listBatchesByTournament(
    tournamentId: string,
    lang?: string,
  ): Promise<PublicTicketBatch[]> {
    await this.findTournamentOrFail(tournamentId, lang);

    const batches = await this.batchesRepository.find({
      where: { tournamentId, isActive: true },
      order: { priceCents: 'ASC', createdAt: 'ASC' },
    });

    return batches.map((batch) => ({
      ...batch,
      quantityAvailable: Math.max(0, batch.quantityTotal - batch.quantitySold),
    }));
  }

  async updateBatch(
    batchId: string,
    dto: UpdateTicketBatchDto,
    currentUser: User,
    lang?: string,
  ): Promise<TicketBatch> {
    const batch = await this.batchesRepository.findOne({
      where: { id: batchId },
      relations: ['tournament'],
    });

    if (!batch) {
      throw new NotFoundException(
        this.i18n.translate('tickets.BATCH_NOT_FOUND', {
          lang,
          args: { id: batchId },
        }),
      );
    }

    assertOwnerOrAdmin(
      batch.tournament.createdById,
      currentUser,
      this.i18n,
      lang,
    );

    const nextStartsAt =
      dto.salesStartsAt !== undefined
        ? dto.salesStartsAt
        : batch.salesStartsAt?.toISOString();
    const nextEndsAt =
      dto.salesEndsAt !== undefined
        ? dto.salesEndsAt
        : batch.salesEndsAt?.toISOString();
    this.validateSalesWindow(nextStartsAt, nextEndsAt, lang);

    if (
      dto.quantityTotal !== undefined &&
      dto.quantityTotal < batch.quantitySold
    ) {
      throw new BadRequestException(
        this.i18n.translate('tickets.INVALID_QUANTITY_TOTAL', { lang }),
      );
    }

    batch.name = dto.name !== undefined ? dto.name.trim() : batch.name;
    batch.description =
      dto.description !== undefined
        ? dto.description.trim()
        : batch.description;
    batch.priceCents = dto.priceCents ?? batch.priceCents;
    batch.quantityTotal = dto.quantityTotal ?? batch.quantityTotal;
    batch.salesStartsAt =
      dto.salesStartsAt !== undefined
        ? new Date(dto.salesStartsAt)
        : batch.salesStartsAt;
    batch.salesEndsAt =
      dto.salesEndsAt !== undefined
        ? new Date(dto.salesEndsAt)
        : batch.salesEndsAt;
    batch.isActive = dto.isActive ?? batch.isActive;

    return this.batchesRepository.save(batch);
  }

  async checkout(
    dto: CheckoutTicketsDto,
    currentUser: User,
    lang?: string,
  ): Promise<TicketCheckoutResponse> {
    const orderReference = `tkt_${currentUser.id.slice(0, 8)}_${Date.now()}_${randomUUID().slice(0, 8)}`;

    // 1. Transação rápida: reserva atômica de estoque e criação dos ingressos sem travar o banco em chamada HTTP externa
    const reserved = await this.dataSource.transaction(async (manager) => {
      const batch = await manager.findOne(TicketBatch, {
        where: { id: dto.batchId },
        relations: ['tournament'],
      });

      if (!batch) {
        throw new NotFoundException(
          this.i18n.translate('tickets.BATCH_NOT_FOUND', {
            lang,
            args: { id: dto.batchId },
          }),
        );
      }

      const now = new Date();
      if (
        !batch.isActive ||
        (batch.salesStartsAt && batch.salesStartsAt > now) ||
        (batch.salesEndsAt && batch.salesEndsAt < now)
      ) {
        throw new BadRequestException(
          this.i18n.translate('tickets.SALES_NOT_OPEN', { lang }),
        );
      }

      // Reserva atômica de estoque para evitar overselling concorrente
      const updateResult = await manager
        .createQueryBuilder()
        .update(TicketBatch)
        .set({ quantitySold: () => `"quantitySold" + ${dto.quantity}` })
        .where(
          'id = :id AND "isActive" = true AND ("quantitySold" + :qty) <= "quantityTotal"',
          { id: batch.id, qty: dto.quantity },
        )
        .execute();

      if (!updateResult.affected) {
        throw new BadRequestException(
          this.i18n.translate('tickets.SOLD_OUT', { lang }),
        );
      }

      const totalAmountCents = batch.priceCents * dto.quantity;
      const isFree = totalAmountCents === 0;
      const feePercent = batch.tournament?.platformFeePercent ?? 10;
      const unitFeeCents = isFree
        ? 0
        : Math.round((batch.priceCents * feePercent) / 100);

      const status = isFree ? TicketStatus.VALID : TicketStatus.PENDING;
      const drafts = Array.from({ length: dto.quantity }, () =>
        manager.create(Ticket, {
          batchId: batch.id,
          tournamentId: batch.tournamentId,
          buyerId: currentUser.id,
          code: generateCode('TKT', 6),
          orderReference,
          status,
          unitPriceCents: batch.priceCents,
          platformFeeCents: unitFeeCents,
          isSandbox: true,
          checkoutUrl: null,
        }),
      );

      const tickets = await manager.save(Ticket, drafts);
      return {
        batch,
        tickets,
        totalAmountCents,
        isFree,
        status,
      };
    });

    let checkoutUrl: string | null = null;
    let isSandbox = true;

    // 2. Chamada externa ao Mercado Pago fora da transação; em caso de falha, compensa liberando estoque
    if (!reserved.isFree) {
      try {
        const session = await this.mercadoPagoProvider.createCheckoutSession({
          planId: reserved.batch.id,
          planName: reserved.batch.name,
          itemTitle: `Ingresso: ${reserved.batch.name} (${dto.quantity}x)`,
          amountCents: reserved.totalAmountCents,
          currency: reserved.batch.currency,
          payerEmail: currentUser.email,
          externalReference: orderReference,
          returnBaseUrl: dto.returnUrl,
        });
        checkoutUrl = session.checkoutUrl;
        isSandbox = session.isSandbox;

        await this.ticketsRepository.update(
          { orderReference },
          { checkoutUrl, isSandbox },
        );
        for (const t of reserved.tickets) {
          t.checkoutUrl = checkoutUrl;
          t.isSandbox = isSandbox;
        }
      } catch (error) {
        await this.dataSource
          .transaction(async (manager) => {
            await manager.update(
              Ticket,
              { orderReference, status: TicketStatus.PENDING },
              { status: TicketStatus.CANCELLED },
            );
            await manager
              .createQueryBuilder()
              .update(TicketBatch)
              .set({
                quantitySold: () =>
                  `GREATEST(0, "quantitySold" - ${dto.quantity})`,
              })
              .where('id = :id', { id: reserved.batch.id })
              .execute();
          })
          .catch(() => {});
        throw error;
      }
    }

    if (reserved.status === TicketStatus.VALID) {
      const tournamentName = reserved.batch.tournament?.name ?? 'evento';
      await this.notifyTicketConfirmed(
        currentUser.id,
        tournamentName,
        reserved.tickets.length,
        reserved.batch.tournamentId,
        currentUser.email,
      );
    }

    return {
      orderReference,
      batchId: reserved.batch.id,
      tournamentId: reserved.batch.tournamentId,
      quantity: dto.quantity,
      unitPriceCents: reserved.batch.priceCents,
      totalAmountCents: reserved.totalAmountCents,
      currency: reserved.batch.currency,
      status: reserved.status,
      isSandbox,
      checkoutUrl,
      tickets: reserved.tickets,
    };
  }

  async confirmSandboxOrder(
    orderReference: string,
    currentUser: User,
    lang?: string,
  ): Promise<Ticket[]> {
    if (this.configService.get<string>('NODE_ENV')?.trim() === 'production') {
      throw new ForbiddenException(
        this.i18n.translate('tickets.SANDBOX_DISABLED_IN_PRODUCTION', { lang }),
      );
    }

    const tickets = await this.ticketsRepository.find({
      where: { orderReference },
      relations: ['tournament'],
    });

    if (tickets.length === 0) {
      throw new NotFoundException(
        this.i18n.translate('tickets.ORDER_NOT_FOUND', { lang }),
      );
    }

    const first = tickets[0];
    if (
      first.buyerId !== currentUser.id &&
      currentUser.role !== UserRole.ADMIN
    ) {
      throw new ForbiddenException(
        this.i18n.translate('auth.ACCESS_DENIED', { lang }),
      );
    }

    if (!first.isSandbox) {
      throw new BadRequestException(
        this.i18n.translate('tickets.NOT_A_SANDBOX_ORDER', { lang }),
      );
    }

    const hasPendingOrValid = tickets.some(
      (t) =>
        t.status === TicketStatus.PENDING || t.status === TicketStatus.VALID,
    );
    if (!hasPendingOrValid) {
      throw new BadRequestException(
        this.i18n.translate('tickets.ORDER_NOT_PENDING', { lang }),
      );
    }

    const updateResult = await this.ticketsRepository.update(
      { orderReference, status: TicketStatus.PENDING },
      { status: TicketStatus.VALID },
    );

    if ((updateResult.affected ?? 0) > 0) {
      await this.notifyTicketConfirmed(
        first.buyerId,
        first.tournament?.name ?? 'evento',
        tickets.length,
        first.tournamentId,
        currentUser.email,
      );
    }

    return this.ticketsRepository.find({
      where: { orderReference },
      relations: ['batch', 'tournament'],
      order: { createdAt: 'ASC' },
    });
  }

  async getMyTickets(userId: string): Promise<Ticket[]> {
    return this.ticketsRepository.find({
      where: { buyerId: userId },
      relations: ['batch', 'tournament'],
      order: { createdAt: 'DESC' },
    });
  }

  async checkIn(
    dto: CheckInTicketDto,
    currentUser: User,
    lang?: string,
  ): Promise<Ticket> {
    const code = dto.code.trim().toUpperCase();
    const ticket = await this.ticketsRepository.findOne({
      where: { code },
      relations: ['tournament', 'batch'],
    });

    if (!ticket) {
      throw new NotFoundException(
        this.i18n.translate('tickets.TICKET_NOT_FOUND', {
          lang,
          args: { code },
        }),
      );
    }

    assertOwnerOrAdmin(
      ticket.tournament.createdById,
      currentUser,
      this.i18n,
      lang,
    );

    if (ticket.status === TicketStatus.CHECKED_IN) {
      throw new ConflictException(
        this.i18n.translate('tickets.ALREADY_CHECKED_IN', { lang }),
      );
    }

    if (ticket.status !== TicketStatus.VALID) {
      throw new BadRequestException(
        this.i18n.translate('tickets.TICKET_NOT_VALID', { lang }),
      );
    }

    const now = new Date();
    const updateResult = await this.ticketsRepository.update(
      { id: ticket.id, status: TicketStatus.VALID },
      {
        status: TicketStatus.CHECKED_IN,
        checkedInAt: now,
        checkedInById: currentUser.id,
      },
    );

    if (!updateResult.affected) {
      throw new ConflictException(
        this.i18n.translate('tickets.ALREADY_CHECKED_IN', { lang }),
      );
    }

    ticket.status = TicketStatus.CHECKED_IN;
    ticket.checkedInAt = now;
    ticket.checkedInById = currentUser.id;
    await this.auditService?.log({
      actorId: currentUser.id,
      action: 'tickets.checked_in',
      resourceType: 'ticket',
      resourceId: ticket.id,
      metadata: { code: ticket.code, tournamentId: ticket.tournamentId },
    });
    return ticket;
  }

  async getTournamentSalesSummary(
    tournamentId: string,
    currentUser: User,
    lang?: string,
  ): Promise<TournamentTicketsSummary> {
    const tournament = await this.findTournamentOrFail(tournamentId, lang);
    assertOwnerOrAdmin(tournament.createdById, currentUser, this.i18n, lang);

    const [totalBatches, tickets] = await Promise.all([
      this.batchesRepository.count({ where: { tournamentId } }),
      this.ticketsRepository.find({
        where: { tournamentId },
        select: ['status', 'unitPriceCents', 'platformFeeCents'],
      }),
    ]);

    let totalTicketsSold = 0;
    let totalCheckedIn = 0;
    let grossRevenueCents = 0;
    let platformFeesCents = 0;

    for (const t of tickets) {
      if (
        t.status === TicketStatus.VALID ||
        t.status === TicketStatus.CHECKED_IN
      ) {
        totalTicketsSold += 1;
        grossRevenueCents += t.unitPriceCents;
        platformFeesCents += t.platformFeeCents;
      }
      if (t.status === TicketStatus.CHECKED_IN) {
        totalCheckedIn += 1;
      }
    }

    return {
      tournamentId,
      totalBatches,
      totalTicketsSold,
      totalCheckedIn,
      grossRevenueCents,
      platformFeesCents,
      netOrganizerRevenueCents: Math.max(
        0,
        grossRevenueCents - platformFeesCents,
      ),
    };
  }

  private async findTournamentOrFail(
    tournamentId: string,
    lang?: string,
  ): Promise<Tournament> {
    const tournament = await this.dataSource.getRepository(Tournament).findOne({
      where: { id: tournamentId },
    });

    if (!tournament) {
      throw new NotFoundException(
        this.i18n.translate('tournaments.TOURNAMENT_NOT_FOUND', {
          lang,
          args: { id: tournamentId },
        }),
      );
    }

    return tournament;
  }

  private validateSalesWindow(
    startsAt?: string,
    endsAt?: string,
    lang?: string,
  ): void {
    if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
      throw new BadRequestException(
        this.i18n.translate('tickets.INVALID_SALES_WINDOW', { lang }),
      );
    }
  }

  private async notifyTicketConfirmed(
    userId: string,
    tournamentName: string,
    quantity: number,
    tournamentId: string,
    toEmail?: string,
  ): Promise<void> {
    await this.notificationsService
      .notify({
        userId,
        type: NotificationType.TICKET_CONFIRMED,
        title: 'Ingresso confirmado!',
        body: `${quantity} ingresso(s) confirmado(s) para ${tournamentName}. Apresente o QR Code na entrada.`,
        actionUrl: `/tournaments/${tournamentId}`,
      })
      .catch(() => {
        // Não bloqueia confirmação do ingresso
      });

    if (toEmail) {
      await this.mailService
        ?.sendTicketConfirmedEmail(toEmail, tournamentName, quantity)
        .catch(() => {});
    }
  }
}
