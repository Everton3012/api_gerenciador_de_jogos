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
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { User } from '../users/entities/user.entity';
import { CollectionsService } from './collections.service';
import { AddCollectionItemDto } from './dto/add-collection-item.dto';
import { CreateCollectionDto } from './dto/create-collection.dto';
import { UpdateCollectionDto } from './dto/update-collection.dto';

@ApiTags('collections')
@Controller('collections')
export class CollectionsController {
  constructor(private readonly collectionsService: CollectionsService) {}

  @Get('public')
  @ApiOperation({ summary: 'Listar coleções públicas da comunidade' })
  @ApiResponse({ status: 200, description: 'Lista paginada de coleções' })
  findPublic(@Query() query: PaginationQueryDto) {
    return this.collectionsService.findPublic(query);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Listar minhas coleções de jogos' })
  findMine(@Query() query: PaginationQueryDto, @CurrentUser() user: User) {
    return this.collectionsService.findMine(query, user);
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: 'Detalhar coleção (pública para todos; privada apenas para dono)',
  })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User | null,
    @I18nLang() lang: string,
  ) {
    return this.collectionsService.findOne(id, user ?? null, lang);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Criar nova coleção personalizada de jogos' })
  create(
    @Body() dto: CreateCollectionDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.collectionsService.create(dto, user, lang);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Atualizar coleção própria' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCollectionDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.collectionsService.update(id, dto, user, lang);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remover coleção própria' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.collectionsService.remove(id, user, lang);
  }

  @Post(':id/items')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Adicionar jogo à coleção' })
  addItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddCollectionItemDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.collectionsService.addItem(id, dto, user, lang);
  }

  @Delete(':id/items/:gameId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remover jogo da coleção' })
  removeItem(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('gameId', ParseUUIDPipe) gameId: string,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.collectionsService.removeItem(id, gameId, user, lang);
  }
}
