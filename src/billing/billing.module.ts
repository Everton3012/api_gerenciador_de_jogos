import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { PlansModule } from '../plans/plans.module';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { PaymentWebhookEvent } from './entities/payment-webhook-event.entity';
import { Subscription } from './entities/subscription.entity';
import { MercadoPagoProvider } from './providers/mercado-pago.provider';

@Module({
  imports: [
    TypeOrmModule.forFeature([Subscription, PaymentWebhookEvent]),
    PlansModule,
    AuthModule,
  ],
  controllers: [BillingController],
  providers: [BillingService, MercadoPagoProvider],
  exports: [BillingService, MercadoPagoProvider],
})
export class BillingModule {}
