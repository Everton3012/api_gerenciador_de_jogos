import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { I18nLang } from 'nestjs-i18n';
import { StatisticsService } from './statistics.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';

@ApiTags('statistics')
@Controller('statistics')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class StatisticsController {
  constructor(private readonly statisticsService: StatisticsService) {}

  @Get('me')
  @ApiOperation({
    summary:
      'Obter resumo estatístico pessoal (biblioteca, partidas e torneios)',
  })
  @ApiResponse({
    status: 200,
    description: 'Resumo de estatísticas do usuário',
  })
  getMyOverview(@CurrentUser() user: User) {
    return this.statisticsService.getMyOverview(user);
  }

  @Get('me/advanced')
  @ApiOperation({
    summary:
      'Obter estatísticas avançadas por jogo e categoria (requer feature advancedStats)',
  })
  @ApiResponse({
    status: 200,
    description: 'Estatísticas avançadas detalhadas',
  })
  @ApiResponse({
    status: 403,
    description: 'Feature advancedStats não disponível no plano atual',
  })
  getMyAdvancedStats(@CurrentUser() user: User, @I18nLang() lang: string) {
    return this.statisticsService.getMyAdvancedStats(user, lang);
  }
}
