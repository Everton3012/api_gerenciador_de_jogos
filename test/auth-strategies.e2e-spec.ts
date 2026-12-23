import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import {
  closeTestApp,
  createTestApp,
  deleteUsersByEmailPattern,
} from './helpers/test-app.helper';

describe('Auth Strategies & i18n (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let jwtService: JwtService;
  let validToken: string;
  let userId: string;

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp());
    jwtService = app.get(JwtService);
    await deleteUsersByEmailPattern(dataSource, 'strategy-%@test.example.com');

    const registerRes = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        name: 'Strategy Test User',
        email: 'strategy-main@test.example.com',
        password: 'Password123!',
      })
      .expect(201);

    validToken = registerRes.body.access_token;
    userId = registerRes.body.user.id;
  });

  afterAll(async () => {
    await deleteUsersByEmailPattern(dataSource, 'strategy-%@test.example.com');
    await closeTestApp(app, dataSource);
  });

  it('accepts valid access token', async () => {
    await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${validToken}`)
      .expect(200);
  });

  it('rejects malformed or missing JWT token', async () => {
    await request(app.getHttpServer()).get('/users/me').expect(401);
    await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', 'Bearer invalid_token')
      .expect(401);
  });

  it('rejects token for disabled user after cache invalidation', async () => {
    const cacheManager = app.get('CACHE_MANAGER') as {
      del: (k: string) => Promise<void>;
    };
    await cacheManager.del(`users:${userId}`);
    await dataSource.query(
      'UPDATE users SET "isActive" = false WHERE id = $1',
      [userId],
    );

    await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${validToken}`)
      .expect(401);

    await dataSource.query('UPDATE users SET "isActive" = true WHERE id = $1', [
      userId,
    ]);
    await cacheManager.del(`users:${userId}`);
  });

  it('rejects token with non-existent userId', async () => {
    const fakeToken = await jwtService.signAsync({
      sub: '00000000-0000-0000-0000-000000000000',
      email: 'fake@test.example.com',
      role: 'user',
      plan: 'free',
      type: 'access',
    });

    await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${fakeToken}`)
      .expect(401);
  });

  it('returns localized error messages in pt-br, en, and es', async () => {
    const ptRes = await request(app.getHttpServer())
      .post('/auth/login')
      .set('Accept-Language', 'pt-br')
      .send({ email: 'missing@test.example.com', password: 'Password123!' })
      .expect(401);

    const enRes = await request(app.getHttpServer())
      .post('/auth/login')
      .set('Accept-Language', 'en')
      .send({ email: 'missing@test.example.com', password: 'Password123!' })
      .expect(401);

    const esRes = await request(app.getHttpServer())
      .post('/auth/login')
      .set('Accept-Language', 'es')
      .send({ email: 'missing@test.example.com', password: 'Password123!' })
      .expect(401);

    expect(ptRes.body.message).toBe('Email ou senha inválidos');
    expect(enRes.body.message).toBe('Invalid email or password');
    expect(esRes.body.message).toBe(
      'Correo electrónico o contraseña inválidos',
    );
  });
});
