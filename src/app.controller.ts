import { Controller, Get, Headers, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import {
  AppService,
  type ApiMetadata,
  type HealthCheckResponse,
  type MobileConfigResponse,
} from './app.service';

@ApiTags('health')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @ApiOperation({ summary: 'Informações básicas da API' })
  @ApiResponse({ status: 200, description: 'API operacional' })
  getInfo(): ApiMetadata {
    return this.appService.getInfo();
  }

  @Get('health')
  @SkipThrottle()
  @ApiOperation({ summary: 'Verificar saúde da API e do banco de dados' })
  @ApiResponse({ status: 200, description: 'API e banco saudáveis' })
  @ApiResponse({ status: 503, description: 'Banco de dados indisponível' })
  checkHealth(): Promise<HealthCheckResponse> {
    return this.appService.checkHealth();
  }

  @Get('mobile/config')
  @SkipThrottle()
  @ApiOperation({
    summary:
      'Configuração do aplicativo mobile (versão mínima, forceUpdate, manutenção e capabilities)',
  })
  @ApiQuery({
    name: 'platform',
    required: false,
    enum: ['android', 'ios'],
    example: 'android',
  })
  @ApiResponse({ status: 200, description: 'Configuração mobile retornada' })
  getMobileConfig(
    @Query('platform') platform?: string,
    @Headers('x-app-platform') headerPlatform?: string,
    @Headers('x-app-version') appVersion?: string,
  ): MobileConfigResponse {
    return this.appService.getMobileConfig(
      platform ?? headerPlatform,
      appVersion,
    );
  }
}
