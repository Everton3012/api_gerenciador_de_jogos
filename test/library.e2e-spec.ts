import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import {
  closeTestApp,
  createTestApp,
  deleteUsersByEmailPattern,
} from './helpers/test-app.helper';

describe('Library & Statistics API (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let userAToken: string;
  let userBToken: string;
  let gameId: string;
  let entryId: string;

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp());
    await deleteUsersByEmailPattern(dataSource, 'lib-e2e-%@test.example.com');

    const regA = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        name: 'Library User A',
        email: 'lib-e2e-a@test.example.com',
        password: 'Password123!',
      })
      .expect(201);
    userAToken = regA.body.access_token;

    const regB = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        name: 'Library User B',
        email: 'lib-e2e-b@test.example.com',
        password: 'Password123!',
      })
      .expect(201);
    userBToken = regB.body.access_token;

    const gamesRes = await request(app.getHttpServer())
      .get('/games')
      .expect(200);
    gameId = gamesRes.body.data[0].id;
  });

  afterAll(async () => {
    await deleteUsersByEmailPattern(dataSource, 'lib-e2e-%@test.example.com');
    await closeTestApp(app, dataSource);
  });

  it('adds, lists, updates, isolates per user, and returns personal statistics', async () => {
    const addRes = await request(app.getHttpServer())
      .post('/library')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        gameId,
        status: 'playing',
        platform: 'PC',
        personalRating: 5,
        playtimeMinutes: 90,
        isFavorite: true,
      })
      .expect(201);
    entryId = addRes.body.id;

    // Isolamento: User B não enxerga item do User A
    await request(app.getHttpServer())
      .get(`/library/${entryId}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(404);

    // Estatísticas pessoais do User A
    const statsRes = await request(app.getHttpServer())
      .get('/statistics/me')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect(statsRes.body.library.total).toBe(1);
    expect(statsRes.body.library.favorites).toBe(1);

    // Free user recebe 403 em advanced stats
    await request(app.getHttpServer())
      .get('/statistics/me/advanced')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/library/${entryId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ status: 'completed' })
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/library/${entryId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(204);
  });
});
