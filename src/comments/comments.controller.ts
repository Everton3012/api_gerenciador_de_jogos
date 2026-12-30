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
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { User } from '../users/entities/user.entity';
import { CommentsService } from './comments.service';
import { CreateCommentDto } from './dto/create-comment.dto';
import { FilterCommentsQueryDto } from './dto/filter-comments-query.dto';
import { UpdateCommentDto } from './dto/update-comment.dto';

@ApiTags('comments')
@Controller('comments')
export class CommentsController {
  constructor(private readonly commentsService: CommentsService) {}

  @Get()
  @ApiOperation({
    summary: 'Listar comentários de um jogo, partida ou campeonato (público)',
  })
  @ApiResponse({ status: 200, description: 'Lista paginada de comentários' })
  findByTarget(@Query() filter: FilterCommentsQueryDto) {
    return this.commentsService.findByTarget(filter);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({ summary: 'Publicar comentário ou resposta (1 nível)' })
  @ApiResponse({ status: 201, description: 'Comentário publicado' })
  create(
    @Body() dto: CreateCommentDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.commentsService.create(dto, user, lang);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Editar próprio comentário' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCommentDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.commentsService.update(id, dto, user, lang);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Remover comentário (autor, dono do recurso ou Admin)',
  })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.commentsService.remove(id, user, lang);
  }
}
