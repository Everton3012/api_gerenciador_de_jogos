import {
  Body,
  Controller,
  Get,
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
import { PlansService } from './plans.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../users/enums';
import { Plan } from './entities/plan.entity';
import { CreateEnterpriseInquiryDto } from './dto/create-enterprise-inquiry.dto';
import { FilterEnterpriseInquiriesQueryDto } from './dto/filter-enterprise-inquiries-query.dto';
import { UpdateEnterpriseInquiryDto } from './dto/update-enterprise-inquiry.dto';

@ApiTags('plans')
@Controller('plans')
export class PlansController {
  constructor(private readonly plansService: PlansService) {}

  @Get()
  @ApiOperation({
    summary: 'Listar todos os planos disponíveis ordenados comercialmente',
  })
  @ApiResponse({ status: 200, description: 'Lista de planos' })
  findAll(): Promise<Plan[]> {
    return this.plansService.findAll();
  }

  @Get('compare')
  @ApiOperation({
    summary:
      'Comparar todos os planos (com modelo de preço, taxas e dados de contato Enterprise sob demanda)',
  })
  @ApiResponse({ status: 200, description: 'Comparação de planos' })
  comparePlans() {
    return this.plansService.comparePlans();
  }

  @Get('my-plan')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Obter plano, limites e uso do usuário autenticado',
  })
  @ApiResponse({ status: 200, description: 'Plano do usuário' })
  getMyPlan(@CurrentUser() user: User, @I18nLang() lang: string) {
    return this.plansService.getPlanLimits(user.id, lang);
  }

  @Get('upgrade-options')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Obter opções de upgrade disponíveis' })
  @ApiResponse({ status: 200, description: 'Planos disponíveis para upgrade' })
  getUpgradeOptions(@CurrentUser() user: User, @I18nLang() lang: string) {
    return this.plansService.getUpgradeOptions(user.id, lang);
  }

  @Post('enterprise-inquiry')
  @UseGuards(OptionalJwtAuthGuard)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiOperation({
    summary:
      'Solicitar orçamento / negociação sob demanda para o plano Enterprise (público ou autenticado)',
  })
  @ApiResponse({
    status: 201,
    description: 'Solicitação comercial registrada com sucesso',
  })
  createEnterpriseInquiry(
    @Body() dto: CreateEnterpriseInquiryDto,
    @CurrentUser() user: User | null,
    @I18nLang() lang: string,
  ) {
    return this.plansService.createEnterpriseInquiry(dto, user ?? null, lang);
  }

  @Get('admin/enterprise-inquiries')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Listar solicitações comerciais Enterprise paginadas (Admin)',
  })
  listEnterpriseInquiries(@Query() filter: FilterEnterpriseInquiriesQueryDto) {
    return this.plansService.findEnterpriseInquiriesAdmin(filter);
  }

  @Patch('admin/enterprise-inquiries/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'Atualizar status e anotações de uma solicitação Enterprise (Admin)',
  })
  updateEnterpriseInquiry(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEnterpriseInquiryDto,
    @CurrentUser() admin: User,
    @I18nLang() lang: string,
  ) {
    return this.plansService.updateEnterpriseInquiryAdmin(
      id,
      dto,
      admin.id,
      lang,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obter detalhes de um plano específico' })
  @ApiResponse({ status: 200, description: 'Detalhes do plano' })
  @ApiResponse({ status: 404, description: 'Plano não encontrado' })
  findOne(@Param('id') id: string, @I18nLang() lang: string): Promise<Plan> {
    return this.plansService.findOne(id, lang);
  }
}
