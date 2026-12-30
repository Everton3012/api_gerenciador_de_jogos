import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule } from '@nestjs/swagger';
import { I18nService } from 'nestjs-i18n';
import { AppController } from '../app.controller';
import { AppService } from '../app.service';
import { AuthController } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import { UsersController } from '../users/users.controller';
import { UsersService } from '../users/users.service';
import { PlansController } from '../plans/plans.controller';
import { PlansService } from '../plans/plans.service';
import { GamesController } from '../games/games.controller';
import { GamesService } from '../games/games.service';
import { LibraryController } from '../library/library.controller';
import { LibraryService } from '../library/library.service';
import { MatchesController } from '../matches/matches.controller';
import { MatchesService } from '../matches/matches.service';
import { TournamentsController } from '../tournaments/tournaments.controller';
import { TournamentsService } from '../tournaments/tournaments.service';
import { StatisticsController } from '../statistics/statistics.controller';
import { StatisticsService } from '../statistics/statistics.service';
import { AdsController } from '../ads/ads.controller';
import { AdsService } from '../ads/ads.service';
import { BillingController } from '../billing/billing.controller';
import { BillingService } from '../billing/billing.service';
import { TicketsController } from '../tickets/tickets.controller';
import { TicketsService } from '../tickets/tickets.service';
import { CommentsController } from '../comments/comments.controller';
import { CommentsService } from '../comments/comments.service';
import { NotificationsController } from '../notifications/notifications.controller';
import { NotificationsService } from '../notifications/notifications.service';
import { CollectionsController } from '../collections/collections.controller';
import { CollectionsService } from '../collections/collections.service';
import { RankingsController } from '../rankings/rankings.controller';
import { RankingsService } from '../rankings/rankings.service';
import { AuditController } from '../audit/audit.controller';
import { AuditService } from '../audit/audit.service';
import { buildSwaggerConfig } from '../config/swagger.config';

const noop = () => ({});

@Module({
  controllers: [
    AppController,
    AuthController,
    UsersController,
    PlansController,
    GamesController,
    LibraryController,
    MatchesController,
    TournamentsController,
    StatisticsController,
    AdsController,
    BillingController,
    TicketsController,
    CommentsController,
    NotificationsController,
    CollectionsController,
    RankingsController,
    AuditController,
  ],
  providers: [
    { provide: AppService, useValue: noop },
    { provide: AuthService, useValue: noop },
    { provide: UsersService, useValue: noop },
    { provide: PlansService, useValue: noop },
    { provide: GamesService, useValue: noop },
    { provide: LibraryService, useValue: noop },
    { provide: MatchesService, useValue: noop },
    { provide: TournamentsService, useValue: noop },
    { provide: StatisticsService, useValue: noop },
    { provide: AdsService, useValue: noop },
    { provide: BillingService, useValue: noop },
    { provide: TicketsService, useValue: noop },
    { provide: CommentsService, useValue: noop },
    { provide: NotificationsService, useValue: noop },
    { provide: CollectionsService, useValue: noop },
    { provide: RankingsService, useValue: noop },
    { provide: AuditService, useValue: noop },
    { provide: ConfigService, useValue: { get: () => undefined } },
    { provide: I18nService, useValue: { translate: (k: string) => k } },
  ],
})
class OpenApiSpecModule {}

async function exportOpenApi(): Promise<void> {
  const app = await NestFactory.create(OpenApiSpecModule, { logger: false });
  const document = SwaggerModule.createDocument(app, buildSwaggerConfig());

  const outputPath = resolve(process.cwd(), 'docs/openapi.json');
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');

  await app.close();
  process.stdout.write(`OpenAPI specification exported to ${outputPath}\n`);
}

void exportOpenApi();
