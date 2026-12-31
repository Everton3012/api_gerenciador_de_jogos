import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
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
import { TournamentsService } from './tournaments.service';
import { CreateTournamentDto } from './dto/create-tournament.dto';
import { UpdateTournamentDto } from './dto/update-tournament.dto';
import { AddParticipantDto } from './dto/add-participant.dto';
import { EntryCheckoutDto } from './dto/entry-checkout.dto';
import { JoinTournamentByInviteDto } from './dto/join-tournament-by-invite.dto';
import { RecordTournamentMatchResultDto } from './dto/record-tournament-match-result.dto';
import { FilterTournamentsQueryDto } from './dto/filter-tournaments-query.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';

@ApiTags('tournaments')
@Controller('tournaments')
export class TournamentsController {
  constructor(private readonly tournamentsService: TournamentsService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Criar um novo campeonato' })
  @ApiResponse({ status: 201, description: 'Campeonato criado com sucesso' })
  @ApiResponse({
    status: 403,
    description: 'Limite mensal do plano ou knockoutMode indisponível',
  })
  create(
    @Body() createTournamentDto: CreateTournamentDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.tournamentsService.create(createTournamentDto, user, lang);
  }

  @Post('join/:inviteCode')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Inscrever-se em um campeonato usando código de convite',
  })
  @ApiResponse({ status: 201, description: 'Inscrição realizada' })
  @ApiResponse({ status: 404, description: 'Código de convite inválido' })
  joinByInviteCode(
    @Param('inviteCode') inviteCode: string,
    @Body() dto: JoinTournamentByInviteDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.tournamentsService.joinByInviteCode(
      inviteCode,
      dto?.name,
      user,
      lang,
    );
  }

  @Get()
  @ApiOperation({ summary: 'Listar campeonatos com filtros e paginação' })
  @ApiResponse({ status: 200, description: 'Lista paginada de campeonatos' })
  findAll(@Query() query: FilterTournamentsQueryDto) {
    return this.tournamentsService.findAll(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Obter detalhes, inscritos e confrontos do campeonato',
  })
  @ApiResponse({ status: 200, description: 'Detalhes do campeonato' })
  @ApiResponse({ status: 404, description: 'Campeonato não encontrado' })
  findOne(@Param('id', ParseUUIDPipe) id: string, @I18nLang() lang: string) {
    return this.tournamentsService.findOne(id, lang);
  }

  @Get(':id/standings')
  @ApiOperation({ summary: 'Obter tabela de classificação do campeonato' })
  @ApiResponse({ status: 200, description: 'Classificação atualizada' })
  getStandings(
    @Param('id', ParseUUIDPipe) id: string,
    @I18nLang() lang: string,
  ) {
    return this.tournamentsService.getStandings(id, lang);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Atualizar campeonato (dono ou Admin)' })
  @ApiResponse({ status: 200, description: 'Campeonato atualizado' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateTournamentDto: UpdateTournamentDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.tournamentsService.update(id, updateTournamentDto, user, lang);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remover campeonato (dono ou Admin)' })
  @ApiResponse({ status: 204, description: 'Campeonato removido' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.tournamentsService.remove(id, user, lang);
  }

  @Post(':id/participants')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Inscrever participante no campeonato' })
  @ApiResponse({ status: 201, description: 'Participante inscrito' })
  addParticipant(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() addParticipantDto: AddParticipantDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.tournamentsService.addParticipant(
      id,
      addParticipantDto,
      user,
      lang,
    );
  }

  @Post(':id/participants/check-in')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Realizar check-in pré-torneio do participante autenticado (inscrições abertas)',
  })
  @ApiResponse({ status: 200, description: 'Check-in registrado' })
  checkInParticipant(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.tournamentsService.checkInParticipant(id, user, lang);
  }

  @Post(':id/participants/entry-checkout')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({
    summary:
      'Gerar link de checkout Mercado Pago para taxa de inscrição pendente do usuário autenticado',
  })
  @ApiResponse({
    status: 201,
    description: 'Sessão de checkout de inscrição gerada',
  })
  createEntryCheckout(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EntryCheckoutDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.tournamentsService.createEntryCheckout(
      id,
      user,
      lang,
      dto?.returnUrl,
    );
  }

  @Post(':id/participants/:participantId/confirm-payment')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirmar pagamento de inscrição do participante (dono ou Admin)',
  })
  @ApiResponse({ status: 200, description: 'Pagamento confirmado' })
  confirmParticipantPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('participantId', ParseUUIDPipe) participantId: string,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.tournamentsService.confirmParticipantPayment(
      id,
      participantId,
      user,
      lang,
    );
  }

  @Delete(':id/participants/:participantId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remover participante (dono ou Admin)' })
  @ApiResponse({ status: 204, description: 'Participante removido' })
  removeParticipant(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('participantId', ParseUUIDPipe) participantId: string,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.tournamentsService.removeParticipant(
      id,
      participantId,
      user,
      lang,
    );
  }

  @Post(':id/start')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Iniciar campeonato e gerar confrontos (dono ou Admin)',
  })
  @ApiResponse({
    status: 200,
    description: 'Campeonato iniciado e chaveamento/tabela gerados',
  })
  start(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.tournamentsService.start(id, user, lang);
  }

  @Post(':id/matches/:matchId/result')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Registrar placar de confronto do campeonato (dono ou Admin)',
  })
  @ApiResponse({
    status: 200,
    description: 'Resultado registrado e campeonato atualizado',
  })
  recordMatchResult(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('matchId', ParseUUIDPipe) matchId: string,
    @Body() dto: RecordTournamentMatchResultDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.tournamentsService.recordMatchResult(
      id,
      matchId,
      dto,
      user,
      lang,
    );
  }

  @Patch(':id/matches/:matchId/result')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Corrigir placar de confronto já finalizado (dono ou Admin; em mata-mata, antes da próxima rodada)',
  })
  @ApiResponse({
    status: 200,
    description: 'Placar corrigido e torneio atualizado',
  })
  correctMatchResult(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('matchId', ParseUUIDPipe) matchId: string,
    @Body() dto: RecordTournamentMatchResultDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.tournamentsService.correctMatchResult(
      id,
      matchId,
      dto,
      user,
      lang,
    );
  }
}
