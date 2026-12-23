import {
  ClassSerializerInterceptor,
  type INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, type TestingModule } from '@nestjs/testing';
import type { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import { UserRole } from '../../src/users/enums';

export async function createTestApp(): Promise<{
  app: INestApplication;
  dataSource: DataSource;
}> {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleFixture.createNestApplication();

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));

  await app.init();

  const dataSource = app.get(DataSource);
  return { app, dataSource };
}

export function assertSafeTestDatabase(dataSource: DataSource): void {
  const isTestEnv = process.env.NODE_ENV === 'test';
  const dbName = String(dataSource.options.database ?? '').toLowerCase();
  const dbUrl = (process.env.DATABASE_URL ?? '').toLowerCase();

  const isTestDb = dbName.includes('test') || dbUrl.includes('test');

  if (!isTestEnv && !isTestDb) {
    throw new Error(
      'Refusing to execute destructive E2E cleanup outside a test database. Configure NODE_ENV=test and api_jogos_test in .env.test.',
    );
  }
}

export async function deleteUsersByEmailPattern(
  dataSource: DataSource,
  pattern: string,
): Promise<void> {
  assertSafeTestDatabase(dataSource);
  await dataSource.query('DELETE FROM users WHERE email LIKE $1', [pattern]);
}

export async function promoteUserToAdmin(
  dataSource: DataSource,
  userId: string,
): Promise<void> {
  assertSafeTestDatabase(dataSource);
  await dataSource.query('UPDATE users SET role = $1 WHERE id = $2', [
    UserRole.ADMIN,
    userId,
  ]);
}

export async function closeTestApp(
  app: INestApplication | undefined,
  dataSource: DataSource | undefined,
): Promise<void> {
  if (dataSource?.isInitialized) {
    await dataSource.destroy();
  }
  if (app) {
    await app.close();
  }
}
