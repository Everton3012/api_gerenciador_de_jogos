import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { I18nLang } from 'nestjs-i18n';
import { PlansService } from './plans.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';
import { Plan } from './entities/plan.entity';

@ApiTags('plans')
@Controller('plans')
export class PlansController {
  constructor(private readonly plansService: PlansService) {}

  @Get()
  @ApiOperation({ summary: 'Listar todos os planos disponíveis' })
  @ApiResponse({ status: 200, description: 'Lista de planos' })
  findAll(): Promise<Plan[]> {
    return this.plansService.findAll();
  }

  @Get('compare')
  @ApiOperation({ summary: 'Comparar todos os planos' })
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

  @Get(':id')
  @ApiOperation({ summary: 'Obter detalhes de um plano específico' })
  @ApiResponse({ status: 200, description: 'Detalhes do plano' })
  @ApiResponse({ status: 404, description: 'Plano não encontrado' })
  findOne(@Param('id') id: string, @I18nLang() lang: string): Promise<Plan> {
    return this.plansService.findOne(id, lang);
  }
}
