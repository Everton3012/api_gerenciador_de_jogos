import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import {
  AppService,
  type ApiMetadata,
  type HealthCheckResponse,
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
}
