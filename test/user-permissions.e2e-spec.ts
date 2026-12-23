import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { PlansService } from '../src/plans/plans.service';
import { UsersService } from '../src/users/users.service';
import { UserPlan } from '../src/users/enums';
import {
  closeTestApp,
  createTestApp,
  deleteUsersByEmailPattern,
} from './helpers/test-app.helper';

describe('User Permissions via PlansService (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let usersService: UsersService;
  let plansService: PlansService;
  let userId: string;

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp());
    usersService = app.get(UsersService);
    plansService = app.get(PlansService);
    await deleteUsersByEmailPattern(
      dataSource,
      'permissions-e2e-%@test.example.com',
    );

    const registerRes = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        name: 'Permissions User',
        email: 'permissions-e2e-user@test.example.com',
        password: 'Password123!',
      })
      .expect(201);

    userId = registerRes.body.user.id;
  });

  afterAll(async () => {
    await deleteUsersByEmailPattern(
      dataSource,
      'permissions-e2e-%@test.example.com',
    );
    await closeTestApp(app, dataSource);
  });

  it('denies knockoutMode for Free plan and allows it after upgrade to Pro', async () => {
    expect(await plansService.checkFeatureAccess(userId, 'knockoutMode')).toBe(
      false,
    );

    const freeLimits = await plansService.getPlanLimits(userId);
    expect(freeLimits.features.maxMatchesPerMonth).toBe(10);
    expect(freeLimits.features.maxTournamentsPerMonth).toBe(1);

    await usersService.changePlan(userId, UserPlan.PRO);

    expect(await plansService.checkFeatureAccess(userId, 'knockoutMode')).toBe(
      true,
    );
    expect(await plansService.checkFeatureAccess(userId, 'advancedStats')).toBe(
      true,
    );

    const proLimits = await plansService.getPlanLimits(userId);
    expect(proLimits.features.maxMatchesPerMonth).toBeNull();
    expect(proLimits.features.maxTournamentsPerMonth).toBeNull();
  });
});
