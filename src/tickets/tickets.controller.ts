import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { I18nLang } from 'nestjs-i18n';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { User } from '../users/entities/user.entity';
import { CheckInTicketDto } from './dto/check-in-ticket.dto';
import { CheckoutTicketsDto } from './dto/checkout-tickets.dto';
import { CreateTicketBatchDto } from './dto/create-ticket-batch.dto';
import { UpdateTicketBatchDto } from './dto/update-ticket-batch.dto';
import { TicketsService } from './tickets.service';

@ApiTags('tickets')
@Controller()
export class TicketsController {
  constructor(private readonly ticketsService: TicketsService) {}

  @Get('tournaments/:tournamentId/ticket-batches')
  @ApiOperation({
    summary:
      'Listar lotes de ingressos disponíveis para um campeonato (público)',
  })
  listBatches(
    @Param('tournamentId', ParseUUIDPipe) tournamentId: string,
    @I18nLang() lang: string,
  ) {
    return this.ticketsService.listBatchesByTournament(tournamentId, lang);
  }

  @Post('tournaments/:tournamentId/ticket-batches')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Criar lote de ingressos para um campeonato (dono ou Admin)',
  })
  createBatch(
    @Param('tournamentId', ParseUUIDPipe) tournamentId: string,
    @Body() dto: CreateTicketBatchDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.ticketsService.createBatch(tournamentId, dto, user, lang);
  }

  @Get('tournaments/:tournamentId/tickets/summary')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Resumo de vendas, taxas da plataforma e check-ins (dono ou Admin)',
  })
  getSalesSummary(
    @Param('tournamentId', ParseUUIDPipe) tournamentId: string,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.ticketsService.getTournamentSalesSummary(
      tournamentId,
      user,
      lang,
    );
  }

  @Patch('tickets/batches/:batchId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Atualizar lote de ingressos (dono ou Admin)' })
  updateBatch(
    @Param('batchId', ParseUUIDPipe) batchId: string,
    @Body() dto: UpdateTicketBatchDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.ticketsService.updateBatch(batchId, dto, user, lang);
  }

  @Post('tickets/checkout')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({
    summary:
      'Reservar e iniciar compra de ingressos (gratuitos saem válidos imediatamente)',
  })
  @ApiResponse({ status: 201, description: 'Pedido criado com códigos de QR' })
  checkout(
    @Body() dto: CheckoutTicketsDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.ticketsService.checkout(dto, user, lang);
  }

  @Post('tickets/sandbox/confirm/:orderReference')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirmar pedido sandbox de ingressos (bloqueado em produção)',
  })
  confirmSandbox(
    @Param('orderReference') orderReference: string,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.ticketsService.confirmSandboxOrder(orderReference, user, lang);
  }

  @Get('tickets/me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Carteira de ingressos do usuário autenticado (com códigos QR)',
  })
  getMyTickets(@CurrentUser() user: User) {
    return this.ticketsService.getMyTickets(user.id);
  }

  @Post('tickets/check-in')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Validar ingresso na portaria (check-in atômico, dono ou Admin)',
  })
  @ApiResponse({ status: 200, description: 'Check-in confirmado' })
  @ApiResponse({ status: 409, description: 'Ingresso já utilizado' })
  checkIn(
    @Body() dto: CheckInTicketDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.ticketsService.checkIn(dto, user, lang);
  }
}
