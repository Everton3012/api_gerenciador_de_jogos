import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import {
  closeTestApp,
  createTestApp,
  deleteUsersByEmailPattern,
} from './helpers/test-app.helper';

describe('Auth API (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  const email = 'auth-e2e@test.example.com';

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp());
    await deleteUsersByEmailPattern(dataSource, 'auth-e2e%@test.example.com');
  });

  afterAll(async () => {
    await deleteUsersByEmailPattern(dataSource, 'auth-e2e%@test.example.com');
    await closeTestApp(app, dataSource);
  });

  describe('POST /auth/register', () => {
    it('registers a new user without leaking password', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/register')
        .send({ name: 'Test User', email, password: 'Password123!' })
        .expect(201);

      expect(res.body).toHaveProperty('access_token');
      expect(res.body).toHaveProperty('refresh_token');
      expect(res.body.user.email).toBe(email);
      expect(res.body.user).not.toHaveProperty('password');
    });

    it('returns 409 when email already exists', async () => {
      await request(app.getHttpServer())
        .post('/auth/register')
        .send({ name: 'Test User', email, password: 'Password123!' })
        .expect(409);
    });
  });

  describe('POST /auth/login', () => {
    it('authenticates with valid credentials', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, password: 'Password123!' })
        .expect(200);

      expect(res.body).toHaveProperty('access_token');
      expect(res.body).toHaveProperty('refresh_token');
    });

    it('returns 401 with invalid credentials', async () => {
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, password: 'WrongPassword123!' })
        .expect(401);
    });
  });

  describe('POST /auth/refresh & /auth/logout', () => {
    it('rotates refresh token and rejects revoked token reuse', async () => {
      const loginRes = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, password: 'Password123!' })
        .expect(200);

      const oldRefresh = loginRes.body.refresh_token as string;

      const refreshRes = await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refresh_token: oldRefresh })
        .expect(200);

      expect(refreshRes.body).toHaveProperty('access_token');
      expect(refreshRes.body).toHaveProperty('refresh_token');

      await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refresh_token: oldRefresh })
        .expect(401);

      await request(app.getHttpServer())
        .post('/auth/logout')
        .send({ refresh_token: refreshRes.body.refresh_token })
        .expect(200);

      await request(app.getHttpServer())
        .post('/auth/refresh')
        .send({ refresh_token: refreshRes.body.refresh_token })
        .expect(401);
    });
  });

  describe('POST /auth/oauth/exchange', () => {
    it('returns 401 for invalid OAuth exchange code', async () => {
      await request(app.getHttpServer())
        .post('/auth/oauth/exchange')
        .send({ code: 'invalid-code' })
        .expect(401);
    });
  });

  describe('GET /auth/me', () => {
    it('returns 401 without token', async () => {
      await request(app.getHttpServer()).get('/auth/me').expect(401);
    });

    it('returns authenticated user profile', async () => {
      const loginRes = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, password: 'Password123!' })
        .expect(200);

      const res = await request(app.getHttpServer())
        .get('/auth/me')
        .set('Authorization', `Bearer ${loginRes.body.access_token}`)
        .expect(200);

      expect(res.body.email).toBe(email);
      expect(res.body).not.toHaveProperty('password');
    });
  });
});
