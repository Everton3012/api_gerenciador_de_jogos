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
import { GamesService } from './games.service';
import { CreateGameDto } from './dto/create-game.dto';
import { UpdateGameDto } from './dto/update-game.dto';
import { FilterGamesQueryDto } from './dto/filter-games-query.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';

@ApiTags('games')
@Controller('games')
export class GamesController {
  constructor(private readonly gamesService: GamesService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cadastrar um novo jogo ou modalidade' })
  @ApiResponse({ status: 201, description: 'Jogo cadastrado com sucesso' })
  @ApiResponse({ status: 400, description: 'Regras ou faixas inválidas' })
  @ApiResponse({ status: 409, description: 'Slug já está em uso' })
  create(
    @Body() createGameDto: CreateGameDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.gamesService.create(createGameDto, user, lang);
  }

  @Get()
  @ApiOperation({
    summary: 'Listar jogos e modalidades com filtros e paginação',
  })
  @ApiResponse({ status: 200, description: 'Lista paginada de jogos' })
  findAll(@Query() query: FilterGamesQueryDto) {
    return this.gamesService.findAll(query);
  }

  @Get('rule-types')
  @ApiOperation({
    summary:
      'Listar os tipos de regras estruturadas suportados (number, text, boolean, list) para o construtor do frontend',
  })
  @ApiResponse({ status: 200, description: 'Tipos de regras disponíveis' })
  getRuleTypes() {
    return this.gamesService.getRuleTypes();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obter detalhes de um jogo' })
  @ApiResponse({ status: 200, description: 'Detalhes do jogo' })
  @ApiResponse({ status: 404, description: 'Jogo não encontrado' })
  findOne(@Param('id', ParseUUIDPipe) id: string, @I18nLang() lang: string) {
    return this.gamesService.findOne(id, lang);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Atualizar jogo ou modalidade (criador ou Admin)' })
  @ApiResponse({ status: 200, description: 'Jogo atualizado com sucesso' })
  @ApiResponse({ status: 403, description: 'Sem permissão' })
  @ApiResponse({ status: 404, description: 'Jogo não encontrado' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateGameDto: UpdateGameDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.gamesService.update(id, updateGameDto, user, lang);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remover jogo (soft delete, criador ou Admin)' })
  @ApiResponse({ status: 204, description: 'Jogo removido com sucesso' })
  @ApiResponse({ status: 403, description: 'Sem permissão' })
  @ApiResponse({ status: 404, description: 'Jogo não encontrado' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.gamesService.remove(id, user, lang);
  }
}
