import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import * as path from 'node:path';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => {
        const databaseUrl = configService.get<string>('DATABASE_URL') ?? '';
        const explicitSsl = configService.get<string>('DATABASE_SSL');
        const useSsl =
          explicitSsl === 'true' ||
          (explicitSsl !== 'false' &&
            databaseUrl.toLowerCase().includes('sslmode=require'));
        const rejectUnauthorized =
          configService.get<string>('DATABASE_SSL_REJECT_UNAUTHORIZED') ===
          'true';
        const migrationsRun =
          configService.get<string>('DATABASE_MIGRATIONS_RUN') === 'true';
        const defaultPoolMax = process.env.VERCEL ? '3' : '10';
        const poolMax = Number(
          configService.get<string>('DATABASE_POOL_MAX') ?? defaultPoolMax,
        );

        return {
          type: 'postgres',
          url: databaseUrl,
          autoLoadEntities: true,
          synchronize: false,
          migrations: [path.join(__dirname, '..', 'migrations', '*.js')],
          migrationsRun,
          ssl: useSsl ? { rejectUnauthorized } : false,
          extra: {
            max:
              Number.isInteger(poolMax) && poolMax > 0
                ? poolMax
                : Number(defaultPoolMax),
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
