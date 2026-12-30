import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import {
  closeTestApp,
  createTestApp,
  deleteUsersByEmailPattern,
} from './helpers/test-app.helper';

describe('Tournaments API (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let authToken: string;
  let gameId: string;

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp());
    await deleteUsersByEmailPattern(
      dataSource,
      'tournaments-e2e-%@test.example.com',
    );

    const reg = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        name: 'Tournament Host',
        email: 'tournaments-e2e-host@test.example.com',
        password: 'Password123!',
      })
      .expect(201);
    authToken = reg.body.access_token;

    const gamesRes = await request(app.getHttpServer())
      .get('/games')
      .expect(200);
    gameId = gamesRes.body.data[0].id;
  });

  afterAll(async () => {
    await deleteUsersByEmailPattern(
      dataSource,
      'tournaments-e2e-%@test.example.com',
    );
    await closeTestApp(app, dataSource);
  });

  it('runs a league tournament end-to-end and computes standings', async () => {
    const tRes = await request(app.getHttpServer())
      .post('/tournaments')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        name: 'Liga E2E',
        gameId,
        format: 'league',
      })
      .expect(201);
    const tournamentId = tRes.body.id;

    await request(app.getHttpServer())
      .post(`/tournaments/${tournamentId}/participants`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: 'Alpha' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/tournaments/${tournamentId}/participants`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ name: 'Beta' })
      .expect(201);

    const startRes = await request(app.getHttpServer())
      .post(`/tournaments/${tournamentId}/start`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    expect(startRes.body.status).toBe('in_progress');
    expect(startRes.body.matches).toHaveLength(1);

    const matchId = startRes.body.matches[0].id;
    const resultRes = await request(app.getHttpServer())
      .post(`/tournaments/${tournamentId}/matches/${matchId}/result`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({ scoreA: 3, scoreB: 1 })
      .expect(200);

    expect(resultRes.body.id).toBe(tournamentId);
    const updatedMatch = resultRes.body.matches.find(
      (m: { id: string; status: string }) => m.id === matchId,
    );
    expect(updatedMatch?.status).toBe('finished');

    const standingsRes = await request(app.getHttpServer())
      .get(`/tournaments/${tournamentId}/standings`)
      .expect(200);

    expect(standingsRes.body[0].points).toBe(3);
    expect(standingsRes.body[1].points).toBe(0);
  });
});
