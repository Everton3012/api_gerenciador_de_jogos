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
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { I18nLang } from 'nestjs-i18n';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../users/enums';
import { AdsService } from './ads.service';
import { CreateAdCampaignDto } from './dto/create-ad-campaign.dto';
import { FilterAdsQueryDto } from './dto/filter-ads-query.dto';
import { ServeAdsQueryDto } from './dto/serve-ads-query.dto';
import { UpdateAdCampaignDto } from './dto/update-ad-campaign.dto';

@ApiTags('ads')
@Controller('ads')
export class AdsController {
  constructor(private readonly adsService: AdsService) {}

  @Get('config')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary:
      'Configuração de anúncios para web (AdSense) e mobile (AdMob) + diretos conforme plano adFree',
  })
  @ApiQuery({
    name: 'platform',
    required: false,
    enum: ['web', 'android', 'ios'],
    example: 'web',
  })
  @ApiResponse({ status: 200, description: 'Configuração de exibição' })
  getConfig(
    @CurrentUser() user: User | null,
    @I18nLang() lang: string,
    @Query('platform') platform?: string,
  ) {
    return this.adsService.getAdConfig(user ?? null, lang, platform);
  }

  @Get('serve')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary:
      'Entregar campanhas ativas para um slot (retorna vazio se usuário for adFree)',
  })
  @ApiResponse({ status: 200, description: 'Campanhas elegíveis para o slot' })
  serve(
    @Query() query: ServeAdsQueryDto,
    @CurrentUser() user: User | null,
    @I18nLang() lang: string,
  ) {
    return this.adsService.serve(query, user ?? null, lang);
  }

  @Post(':id/impression')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Registrar impressão de campanha ativa' })
  @ApiResponse({ status: 200, description: 'Impressão contabilizada' })
  trackImpression(
    @Param('id', ParseUUIDPipe) id: string,
    @I18nLang() lang: string,
  ) {
    return this.adsService.trackImpression(id, lang);
  }

  @Post(':id/click')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Registrar clique em campanha ativa' })
  @ApiResponse({ status: 200, description: 'Clique contabilizado' })
  trackClick(@Param('id', ParseUUIDPipe) id: string, @I18nLang() lang: string) {
    return this.adsService.trackClick(id, lang);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Criar campanha de anúncio (Admin)' })
  @ApiResponse({ status: 201, description: 'Campanha criada' })
  create(
    @Body() dto: CreateAdCampaignDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.adsService.create(dto, user, lang);
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Listar campanhas de anúncio (Admin)' })
  findAll(@Query() filter: FilterAdsQueryDto) {
    return this.adsService.findAll(filter);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Detalhar campanha de anúncio (Admin)' })
  findOne(@Param('id', ParseUUIDPipe) id: string, @I18nLang() lang: string) {
    return this.adsService.findOne(id, lang);
  }

  @Get(':id/metrics')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Métricas da campanha: impressões, cliques e CTR (Admin)',
  })
  getMetrics(@Param('id', ParseUUIDPipe) id: string, @I18nLang() lang: string) {
    return this.adsService.getMetrics(id, lang);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Atualizar campanha de anúncio (Admin)' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAdCampaignDto,
    @I18nLang() lang: string,
  ) {
    return this.adsService.update(id, dto, lang);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remover campanha de anúncio (Admin)' })
  remove(@Param('id', ParseUUIDPipe) id: string, @I18nLang() lang: string) {
    return this.adsService.remove(id, lang);
  }
}
