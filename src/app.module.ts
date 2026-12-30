import {
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
} from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { CacheModule } from '@nestjs/cache-manager';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DatabaseModule } from './database/database.module';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { PlansModule } from './plans/plans.module';
import { I18nConfigModule } from './i18n/i18n.module';
import { GamesModule } from './games/games.module';
import { LibraryModule } from './library/library.module';
import { MatchesModule } from './matches/matches.module';
import { TournamentsModule } from './tournaments/tournaments.module';
import { StatisticsModule } from './statistics/statistics.module';
import { AdsModule } from './ads/ads.module';
import { BillingModule } from './billing/billing.module';
import { NotificationsModule } from './notifications/notifications.module';
import { CommentsModule } from './comments/comments.module';
import { TicketsModule } from './tickets/tickets.module';
import { CollectionsModule } from './collections/collections.module';
import { RankingsModule } from './rankings/rankings.module';
import { MailModule } from './common/mail/mail.module';
import { AuditModule } from './audit/audit.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { CACHE_TTL_MS } from './common/constants/cache.constants';
import { validateEnv } from './config/env.validation';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: process.env.NODE_ENV === 'test' ? '.env.test' : '.env',
      validate: validateEnv,
    }),
    I18nConfigModule,
    DatabaseModule,
    CacheModule.register({
      isGlobal: true,
      ttl: CACHE_TTL_MS.DEFAULT,
    }),
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        skipIf: () => configService.get<string>('NODE_ENV') === 'test',
        throttlers: [
          {
            ttl: Number(configService.get<string>('THROTTLE_TTL', '60000')),
            limit: Number(configService.get<string>('THROTTLE_LIMIT', '100')),
          },
        ],
      }),
    }),
    UsersModule,
    AuthModule,
    PlansModule,
    GamesModule,
    LibraryModule,
    MatchesModule,
    TournamentsModule,
    StatisticsModule,
    AdsModule,
    BillingModule,
    NotificationsModule,
    CommentsModule,
    TicketsModule,
    CollectionsModule,
    RankingsModule,
    MailModule,
    AuditModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(RequestIdMiddleware)
      .forRoutes({ path: '*path', method: RequestMethod.ALL });
  }
}
