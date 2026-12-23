import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import {
  closeTestApp,
  createTestApp,
  deleteUsersByEmailPattern,
  promoteUserToAdmin,
} from './helpers/test-app.helper';

describe('Users API & RBAC (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let adminToken: string;
  let userToken: string;
  let userId: string;
  let createdUserId: string;

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp());
    await deleteUsersByEmailPattern(dataSource, 'users-e2e-%@test.example.com');

    const adminReg = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        name: 'Admin User',
        email: 'users-e2e-admin@test.example.com',
        password: 'Password123!',
      })
      .expect(201);

    await promoteUserToAdmin(dataSource, adminReg.body.user.id);
    const cacheManager = app.get('CACHE_MANAGER') as {
      del: (k: string) => Promise<void>;
    };
    await cacheManager.del(`users:${adminReg.body.user.id}`);

    const adminLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'users-e2e-admin@test.example.com',
        password: 'Password123!',
      })
      .expect(200);
    adminToken = adminLogin.body.access_token;

    const userReg = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        name: 'Common User',
        email: 'users-e2e-user@test.example.com',
        password: 'Password123!',
      })
      .expect(201);

    userToken = userReg.body.access_token;
    userId = userReg.body.user.id;
  });

  afterAll(async () => {
    await deleteUsersByEmailPattern(dataSource, 'users-e2e-%@test.example.com');
    await closeTestApp(app, dataSource);
  });

  it('prevents non-admin from listing or creating users (403)', async () => {
    await request(app.getHttpServer())
      .get('/users')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        name: 'Blocked',
        email: 'users-e2e-blocked@test.example.com',
        password: 'Password123!',
        role: 'admin',
      })
      .expect(403);
  });

  it('prevents mass assignment of role/plan on PATCH /users/me (400)', async () => {
    await request(app.getHttpServer())
      .patch('/users/me')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ role: 'admin', plan: 'enterprise' })
      .expect(400);
  });

  it('allows admin to create, list (paginated), upgrade, downgrade, and delete user', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Managed User',
        email: 'users-e2e-managed@test.example.com',
        password: 'Password123!',
      })
      .expect(201);

    createdUserId = createRes.body.id;

    const listRes = await request(app.getHttpServer())
      .get('/users?page=1&limit=10')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(Array.isArray(listRes.body.data)).toBe(true);
    expect(listRes.body.meta).toBeDefined();

    const upgradeRes = await request(app.getHttpServer())
      .patch(`/users/${createdUserId}/plan`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ plan: 'pro' })
      .expect(200);
    expect(upgradeRes.body.plan).toBe('pro');

    const downgradeRes = await request(app.getHttpServer())
      .patch(`/users/${createdUserId}/plan`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ plan: 'free' })
      .expect(200);
    expect(downgradeRes.body.plan).toBe('free');

    await request(app.getHttpServer())
      .delete(`/users/${createdUserId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(204);
  });

  it('returns 400 on invalid UUID parameter', async () => {
    await request(app.getHttpServer())
      .get('/users/not-a-uuid')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);
  });

  it('allows user to read and update own profile', async () => {
    await request(app.getHttpServer())
      .get(`/users/${userId}`)
      .set('Authorization', `Bearer ${userToken}`)
      .expect(200);

    const res = await request(app.getHttpServer())
      .patch('/users/me')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ name: 'Updated Common User' })
      .expect(200);

    expect(res.body.name).toBe('Updated Common User');
  });
});
