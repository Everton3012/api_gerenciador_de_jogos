import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import * as path from 'node:path';
import { resolveDatabaseConnectionConfig } from './database-ssl.util';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => {
        const resolved = resolveDatabaseConnectionConfig({
          DATABASE_URL: configService.get<string>('DATABASE_URL'),
          DATABASE_SSL: configService.get<string>('DATABASE_SSL'),
          DATABASE_SSL_REJECT_UNAUTHORIZED: configService.get<string>(
            'DATABASE_SSL_REJECT_UNAUTHORIZED',
          ),
          DATABASE_POOL_MAX: configService.get<string>('DATABASE_POOL_MAX'),
          VERCEL: process.env.VERCEL,
        });
        const migrationsRun =
          configService.get<string>('DATABASE_MIGRATIONS_RUN') === 'true';

        return {
          type: 'postgres',
          url: resolved.url,
          autoLoadEntities: true,
          synchronize: false,
          migrations: migrationsRun
            ? [path.join(__dirname, '..', 'migrations', '*.js')]
            : [],
          migrationsRun,
          ssl: resolved.ssl,
          extra: {
            max: resolved.poolMax,
            idleTimeoutMillis: 30_000,
            connectionTimeoutMillis: 10_000,
          },
        };
      },
      inject: [ConfigService],
    }),
  ],
})
export class DatabaseModule {}
