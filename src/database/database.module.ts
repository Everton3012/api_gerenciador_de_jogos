import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => {
        const useSsl = configService.get<string>('DATABASE_SSL') === 'true';
        const rejectUnauthorized =
          configService.get<string>('DATABASE_SSL_REJECT_UNAUTHORIZED') ===
          'true';
        const migrationsRun =
          configService.get<string>('DATABASE_MIGRATIONS_RUN') === 'true';
        const poolMax = Number(
          configService.get<string>('DATABASE_POOL_MAX') ?? '10',
        );

        return {
          type: 'postgres',
          url: configService.get<string>('DATABASE_URL'),
          autoLoadEntities: true,
          synchronize: false,
          migrations: ['dist/migrations/*.js'],
          migrationsRun,
          ssl: useSsl ? { rejectUnauthorized } : false,
          extra: {
            max: Number.isInteger(poolMax) && poolMax > 0 ? poolMax : 10,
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
