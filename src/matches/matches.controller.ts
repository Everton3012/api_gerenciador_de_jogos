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
import { I18nLang } from 'nestjs-i18n';
import { MatchesService } from './matches.service';
import { CreateMatchDto } from './dto/create-match.dto';
import { CreateTeamsManualDto } from './dto/create-teams-manual.dto';
import { CreateTeamsRandomDto } from './dto/create-teams-random.dto';
import { UpdateMatchDto } from './dto/update-match.dto';
import { RecordMatchResultDto } from './dto/record-match-result.dto';
import { FilterMatchesQueryDto } from './dto/filter-matches-query.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';

@ApiTags('matches')
@Controller('matches')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class MatchesController {
  constructor(private readonly matchesService: MatchesService) {}

  @Post()
  @ApiOperation({ summary: 'Criar uma nova partida validando regras do jogo' })
  @ApiResponse({ status: 201, description: 'Partida criada com sucesso' })
  @ApiResponse({ status: 400, description: 'Dados inválidos para o jogo' })
  @ApiResponse({ status: 401, description: 'Não autorizado' })
  @ApiResponse({ status: 403, description: 'Limite mensal do plano atingido' })
  @ApiResponse({ status: 404, description: 'Jogo não encontrado' })
  create(
    @Body() createMatchDto: CreateMatchDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.matchesService.create(createMatchDto, user, lang);
  }

  @Post('join/:inviteCode')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Entrar em uma partida usando código de convite',
  })
  @ApiResponse({ status: 200, description: 'Jogador adicionado à partida' })
  @ApiResponse({ status: 404, description: 'Código de convite inválido' })
  @ApiResponse({ status: 409, description: 'Jogador já está na partida' })
  joinByInviteCode(
    @Param('inviteCode') inviteCode: string,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.matchesService.joinByInviteCode(inviteCode, user, lang);
  }

  @Get()
  @ApiOperation({
    summary: 'Listar partidas com filtros, ordenação e paginação',
  })
  @ApiResponse({ status: 200, description: 'Lista paginada de partidas' })
  findAll(@Query() query: FilterMatchesQueryDto, @CurrentUser() user: User) {
    return this.matchesService.findAll(query, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obter detalhes de uma partida' })
  @ApiResponse({ status: 200, description: 'Detalhes da partida' })
  @ApiResponse({ status: 404, description: 'Partida não encontrada' })
  findOne(@Param('id', ParseUUIDPipe) id: string, @I18nLang() lang: string) {
    return this.matchesService.findOne(id, lang);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Atualizar status da partida (dono ou Admin)' })
  @ApiResponse({ status: 200, description: 'Partida atualizada' })
  @ApiResponse({ status: 400, description: 'Transição de status inválida' })
  @ApiResponse({ status: 403, description: 'Sem permissão' })
  @ApiResponse({ status: 404, description: 'Partida não encontrada' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateMatchDto: UpdateMatchDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.matchesService.update(id, updateMatchDto, user, lang);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remover uma partida (dono ou Admin)' })
  @ApiResponse({ status: 204, description: 'Partida removida' })
  @ApiResponse({ status: 403, description: 'Sem permissão' })
  @ApiResponse({ status: 404, description: 'Partida não encontrada' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.matchesService.remove(id, user, lang);
  }

  @Post(':id/teams')
  @ApiOperation({ summary: 'Criar equipes manualmente (dono ou Admin)' })
  @ApiResponse({ status: 201, description: 'Equipes criadas com sucesso' })
  @ApiResponse({ status: 400, description: 'Validação falhou' })
  @ApiResponse({ status: 403, description: 'Sem permissão' })
  @ApiResponse({ status: 404, description: 'Partida não encontrada' })
  createTeamsManual(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() createTeamsDto: CreateTeamsManualDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.matchesService.createTeamsManual(
      id,
      createTeamsDto,
      user,
      lang,
    );
  }

  @Post(':id/teams/random')
  @ApiOperation({ summary: 'Criar equipes aleatoriamente (dono ou Admin)' })
  @ApiResponse({ status: 201, description: 'Equipes criadas aleatoriamente' })
  @ApiResponse({ status: 400, description: 'Validação falhou' })
  @ApiResponse({ status: 403, description: 'Sem permissão' })
  @ApiResponse({ status: 404, description: 'Partida não encontrada' })
  createTeamsRandom(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() createTeamsDto: CreateTeamsRandomDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.matchesService.createTeamsRandom(
      id,
      user,
      createTeamsDto?.seed,
      lang,
    );
  }

  @Post(':id/result')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Registrar placar e encerrar a partida (dono ou Admin)',
  })
  @ApiResponse({ status: 200, description: 'Resultado registrado com sucesso' })
  @ApiResponse({
    status: 400,
    description:
      'Placar inválido, empate proibido ou partida fora de andamento',
  })
  @ApiResponse({ status: 403, description: 'Sem permissão' })
  @ApiResponse({ status: 404, description: 'Partida não encontrada' })
  recordResult(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() recordResultDto: RecordMatchResultDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.matchesService.recordResult(id, recordResultDto, user, lang);
  }
}
