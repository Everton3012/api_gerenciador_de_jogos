import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import {
  closeTestApp,
  createTestApp,
  deleteUsersByEmailPattern,
} from './helpers/test-app.helper';

describe('Plans HTTP API (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let authToken: string;

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp());
    await deleteUsersByEmailPattern(
      dataSource,
      'plans-http-%@test.example.com',
    );

    const registerRes = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        name: 'Plans User',
        email: 'plans-http-user@test.example.com',
        password: 'Password123!',
      })
      .expect(201);

    authToken = registerRes.body.access_token;
  });

  afterAll(async () => {
    await deleteUsersByEmailPattern(
      dataSource,
      'plans-http-%@test.example.com',
    );
    await closeTestApp(app, dataSource);
  });

  it('GET /plans lists active plans', async () => {
    const res = await request(app.getHttpServer()).get('/plans').expect(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThanOrEqual(4);
  });

  it('GET /plans/compare returns comparison with recommended plan', async () => {
    const res = await request(app.getHttpServer())
      .get('/plans/compare')
      .expect(200);
    expect(res.body.some((p: { recommended: boolean }) => p.recommended)).toBe(
      true,
    );
  });

  it('GET /plans/:id returns plan details or 404', async () => {
    const res = await request(app.getHttpServer())
      .get('/plans/free')
      .expect(200);
    expect(res.body.id).toBe('free');

    await request(app.getHttpServer()).get('/plans/does-not-exist').expect(404);
  });

  it('GET /plans/my-plan requires auth and returns usage', async () => {
    await request(app.getHttpServer()).get('/plans/my-plan').expect(401);

    const res = await request(app.getHttpServer())
      .get('/plans/my-plan')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    expect(res.body.plan).toBe('Free');
    expect(res.body.usage).toHaveProperty('matchesThisMonth');
  });

  it('GET /plans/upgrade-options returns higher-tier plans', async () => {
    const res = await request(app.getHttpServer())
      .get('/plans/upgrade-options')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.some((p: { id: string }) => p.id === 'pro')).toBe(true);
    expect(res.body.some((p: { id: string }) => p.id === 'free')).toBe(false);
  });
});
