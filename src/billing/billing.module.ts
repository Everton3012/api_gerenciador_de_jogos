import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PlansModule } from '../plans/plans.module';
import { BillingController } from './billing.controller';
import { BillingService } from './billing.service';
import { PaymentWebhookEvent } from './entities/payment-webhook-event.entity';
import { PromoCoupon } from './entities/promo-coupon.entity';
import { Subscription } from './entities/subscription.entity';
import { MercadoPagoProvider } from './providers/mercado-pago.provider';

@Module({
  imports: [
    TypeOrmModule.forFeature([Subscription, PaymentWebhookEvent, PromoCoupon]),
    PlansModule,
    AuthModule,
    NotificationsModule,
  ],
  controllers: [BillingController],
  providers: [BillingService, MercadoPagoProvider],
  exports: [BillingService, MercadoPagoProvider],
})
export class BillingModule {}
