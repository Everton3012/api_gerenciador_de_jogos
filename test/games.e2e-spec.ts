import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import {
  closeTestApp,
  createTestApp,
  deleteUsersByEmailPattern,
} from './helpers/test-app.helper';

describe('Games API (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let authToken: string;
  let createdGameId: string;

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp());
    await deleteUsersByEmailPattern(dataSource, 'games-e2e-%@test.example.com');

    const reg = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        name: 'Games User',
        email: 'games-e2e-user@test.example.com',
        password: 'Password123!',
      })
      .expect(201);
    authToken = reg.body.access_token;
  });

  afterAll(async () => {
    if (createdGameId) {
      await dataSource.query('DELETE FROM games WHERE id = $1', [
        createdGameId,
      ]);
    }
    await deleteUsersByEmailPattern(dataSource, 'games-e2e-%@test.example.com');
    await closeTestApp(app, dataSource);
  });

  it('lists seeded games publicly', async () => {
    const res = await request(app.getHttpServer()).get('/games').expect(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThanOrEqual(5);
  });

  it('creates, updates, filters, and deletes a custom game', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/games')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        name: 'Uno E2E',
        category: 'card',
        scoringType: 'points',
        minPlayers: 2,
        maxPlayers: 10,
        minTeams: 2,
        maxTeams: 2,
        allowDraw: false,
      })
      .expect(201);

    createdGameId = createRes.body.id;
    expect(createRes.body.slug).toBe('uno-e2e');

    const filterRes = await request(app.getHttpServer())
      .get('/games?category=card&search=uno')
      .expect(200);
    expect(
      filterRes.body.data.some((g: { id: string }) => g.id === createdGameId),
    ).toBe(true);

    const updateRes = await request(app.getHttpServer())
      .patch(`/games/${createdGameId}`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ description: 'Cartas atualizado' })
      .expect(200);
    expect(updateRes.body.description).toBe('Cartas atualizado');

    await request(app.getHttpServer())
      .delete(`/games/${createdGameId}`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(204);
  });
});
