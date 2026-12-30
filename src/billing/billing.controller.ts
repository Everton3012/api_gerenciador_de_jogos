import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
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
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../users/enums';
import {
  BillingService,
  type MercadoPagoWebhookPayload,
} from './billing.service';
import { CancelSubscriptionDto } from './dto/cancel-subscription.dto';
import { CreateCheckoutDto } from './dto/create-checkout.dto';
import { FilterSubscriptionsQueryDto } from './dto/filter-subscriptions-query.dto';

@ApiTags('billing')
@Controller('billing')
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Post('checkout')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({
    summary:
      'Iniciar checkout de assinatura mensal (Mercado Pago / modo sandbox)',
  })
  @ApiResponse({
    status: 201,
    description: 'Sessão de checkout criada com URL de pagamento',
  })
  createCheckout(
    @Body() dto: CreateCheckoutDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.billingService.createCheckout(user, dto, lang);
  }

  @Get('subscription')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Consultar assinatura atual e histórico do usuário autenticado',
  })
  getMySubscription(@CurrentUser() user: User) {
    return this.billingService.getMySubscription(user.id);
  }

  @Post('subscription/cancel')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancelar assinatura ativa (no fim do período ou imediatamente)',
  })
  cancelMySubscription(
    @Body() dto: CancelSubscriptionDto,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.billingService.cancelMySubscription(user, dto, lang);
  }

  @Post('sandbox/confirm/:subscriptionId')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Confirmar pagamento sandbox (desabilitado em produção) para testar upgrade e adFree',
  })
  confirmSandbox(
    @Param('subscriptionId', ParseUUIDPipe) subscriptionId: string,
    @CurrentUser() user: User,
    @I18nLang() lang: string,
  ) {
    return this.billingService.confirmSandboxSubscription(
      subscriptionId,
      user,
      lang,
    );
  }

  @Post('webhooks/mercadopago')
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Webhook idempotente do Mercado Pago (com validação HMAC em produção)',
  })
  handleMercadoPagoWebhook(
    @Body() payload: MercadoPagoWebhookPayload,
    @Headers('x-signature') xSignature?: string,
    @Headers('x-request-id') xRequestId?: string,
  ) {
    return this.billingService.handleMercadoPagoWebhook(payload, {
      xSignature,
      xRequestId,
    });
  }

  @Get('admin/subscriptions')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Listar todas as assinaturas (Admin)' })
  findAllAdmin(@Query() filter: FilterSubscriptionsQueryDto) {
    return this.billingService.findAllAdmin(filter);
  }
}
