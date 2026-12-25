import { Module } from '@nestjs/common';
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
import { MatchesModule } from './matches/matches.module';
import { TournamentsModule } from './tournaments/tournaments.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { CACHE_TTL_MS } from './common/constants/cache.constants';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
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
    MatchesModule,
    TournamentsModule,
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
export class AppModule {}
