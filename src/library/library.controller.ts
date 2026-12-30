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
import { LibraryService } from './library.service';
import { AddToLibraryDto } from './dto/add-to-library.dto';
import { CreatePlaySessionDto } from './dto/create-play-session.dto';
import { UpdateLibraryItemDto } from './dto/update-library-item.dto';
import { FilterLibraryQueryDto } from './dto/filter-library-query.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';

@ApiTags('library')
@Controller('library')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class LibraryController {
  constructor(private readonly libraryService: LibraryService) {}

  @Post()
  @ApiOperation({ summary: 'Adicionar um jogo à biblioteca pessoal' })
  @ApiResponse({ status: 201, description: 'Jogo adicionado à biblioteca' })
  @ApiResponse({ status: 404, description: 'Jogo não encontrado no catálogo' })
  @ApiResponse({ status: 409, description: 'Jogo já está na biblioteca' })
  add(
    @Body() dto: AddToLibraryDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.libraryService.add(dto, user, lang);
  }

  @Get()
  @ApiOperation({
    summary:
      'Listar biblioteca pessoal (backlog, wishlist, playing, completed)',
  })
  @ApiResponse({ status: 200, description: 'Lista paginada da biblioteca' })
  findAll(@Query() query: FilterLibraryQueryDto, @CurrentUser() user: User) {
    return this.libraryService.findAll(query, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obter um item da biblioteca pessoal' })
  @ApiResponse({ status: 200, description: 'Item da biblioteca' })
  @ApiResponse({ status: 404, description: 'Item não encontrado' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.libraryService.findOne(id, user, lang);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Atualizar status, progresso, nota ou tempo de jogo na biblioteca',
  })
  @ApiResponse({ status: 200, description: 'Item atualizado com sucesso' })
  @ApiResponse({ status: 404, description: 'Item não encontrado' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLibraryItemDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.libraryService.update(id, dto, user, lang);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remover jogo da biblioteca pessoal' })
  @ApiResponse({ status: 204, description: 'Item removido da biblioteca' })
  @ApiResponse({ status: 404, description: 'Item não encontrado' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.libraryService.remove(id, user, lang);
  }

  @Post(':id/sessions')
  @ApiOperation({
    summary:
      'Registrar sessão de jogo (soma automaticamente em playtimeMinutes)',
  })
  @ApiResponse({ status: 201, description: 'Sessão registrada' })
  addSession(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreatePlaySessionDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.libraryService.addSession(id, dto, user, lang);
  }

  @Get(':id/sessions')
  @ApiOperation({
    summary: 'Listar histórico de sessões de um jogo da biblioteca',
  })
  @ApiResponse({ status: 200, description: 'Lista paginada de sessões' })
  listSessions(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PaginationQueryDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.libraryService.listSessions(id, query, user, lang);
  }

  @Delete(':id/sessions/:sessionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Remover sessão de jogo (reverte duração em playtimeMinutes)',
  })
  @ApiResponse({ status: 204, description: 'Sessão removida' })
  removeSession(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.libraryService.removeSession(id, sessionId, user, lang);
  }
}
