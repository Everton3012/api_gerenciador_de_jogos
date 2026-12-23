import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { PlansService } from '../src/plans/plans.service';
import {
  closeTestApp,
  createTestApp,
  deleteUsersByEmailPattern,
  promoteUserToAdmin,
} from './helpers/test-app.helper';

describe('Plans Validation (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let plansService: PlansService;
  let adminToken: string;
  let userId: string;

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp());
    plansService = app.get(PlansService);
    await deleteUsersByEmailPattern(
      dataSource,
      'plans-validation-%@test.example.com',
    );

    const adminReg = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        name: 'Admin Plans',
        email: 'plans-validation-admin@test.example.com',
        password: 'Password123!',
      })
      .expect(201);

    await promoteUserToAdmin(dataSource, adminReg.body.user.id);
    const cacheManager = app.get('CACHE_MANAGER') as {
      del: (k: string) => Promise<void>;
    };
    await cacheManager.del(`users:${adminReg.body.user.id}`);

    const loginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'plans-validation-admin@test.example.com',
        password: 'Password123!',
      })
      .expect(200);
    adminToken = loginRes.body.access_token;

    const userReg = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        name: 'Plans Validation User',
        email: 'plans-validation-user@test.example.com',
        password: 'Password123!',
      })
      .expect(201);

    userId = userReg.body.user.id;
  });

  afterAll(async () => {
    await deleteUsersByEmailPattern(
      dataSource,
      'plans-validation-%@test.example.com',
    );
    await closeTestApp(app, dataSource);
  });

  it('enforces Free plan limits', async () => {
    expect(await plansService.canCreateMatch(userId, 5)).toBe(true);
    expect(await plansService.canCreateMatch(userId, 10)).toBe(false);
    expect(await plansService.checkFeatureAccess(userId, 'advancedStats')).toBe(
      false,
    );
    await expect(
      plansService.validateMatchCreation(userId, 10),
    ).rejects.toThrow();
  });

  it('invalidates plan cache after admin upgrades user to Pro', async () => {
    await request(app.getHttpServer())
      .patch(`/users/${userId}/plan`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ plan: 'pro' })
      .expect(200);

    expect(await plansService.canCreateMatch(userId, 1000)).toBe(true);
    expect(await plansService.checkFeatureAccess(userId, 'advancedStats')).toBe(
      true,
    );
    expect(await plansService.checkFeatureAccess(userId, 'knockoutMode')).toBe(
      true,
    );
  });
});
