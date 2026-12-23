import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import {
  closeTestApp,
  createTestApp,
  deleteUsersByEmailPattern,
} from './helpers/test-app.helper';

describe('Matches API (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let ownerToken: string;
  let otherToken: string;
  let playerIds: string[];

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp());
    await deleteUsersByEmailPattern(dataSource, 'match-e2e-%@test.example.com');

    playerIds = [];
    for (let i = 1; i <= 5; i++) {
      const res = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          name: `Match User ${i}`,
          email: `match-e2e-${i}@test.example.com`,
          password: 'Password123!',
        })
        .expect(201);

      playerIds.push(res.body.user.id);
      if (i === 1) ownerToken = res.body.access_token;
      if (i === 2) otherToken = res.body.access_token;
    }
  });

  afterAll(async () => {
    await deleteUsersByEmailPattern(dataSource, 'match-e2e-%@test.example.com');
    await closeTestApp(app, dataSource);
  });

  it('creates manual teams without leaking password hashes', async () => {
    const matchRes = await request(app.getHttpServer())
      .post('/matches')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        gameId: 'game-manual',
        teamFormationMode: 'manual',
        teamCount: 2,
        players: playerIds.slice(0, 4),
      })
      .expect(201);

    const teamsRes = await request(app.getHttpServer())
      .post(`/matches/${matchRes.body.id}/teams`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        teams: [
          { name: 'Time A', players: playerIds.slice(0, 2) },
          { name: 'Time B', players: playerIds.slice(2, 4) },
        ],
      })
      .expect(201);

    expect(teamsRes.body).toHaveLength(2);
    for (const team of teamsRes.body) {
      for (const player of team.players) {
        expect(player).not.toHaveProperty('password');
      }
    }
  });

  it('blocks non-owner from updating or deleting another user match (403)', async () => {
    const matchRes = await request(app.getHttpServer())
      .post('/matches')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        gameId: 'game-owner-check',
        teamFormationMode: 'manual',
        teamCount: 2,
        players: playerIds.slice(0, 2),
      })
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/matches/${matchRes.body.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ status: 'finished' })
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/matches/${matchRes.body.id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(403);
  });

  it('balances random teams using round-robin (5 players into 3 teams => 2, 2, 1)', async () => {
    const matchRes = await request(app.getHttpServer())
      .post('/matches')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        gameId: 'game-random',
        teamFormationMode: 'random',
        teamCount: 3,
        players: playerIds,
      })
      .expect(201);

    const teamsRes = await request(app.getHttpServer())
      .post(`/matches/${matchRes.body.id}/teams/random`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ seed: 'e2e-seed' })
      .expect(201);

    const sizes = teamsRes.body.map(
      (t: { players: unknown[] }) => t.players.length,
    );
    expect(sizes).toEqual([2, 2, 1]);
  });

  it('returns paginated list on GET /matches', async () => {
    const res = await request(app.getHttpServer())
      .get('/matches?page=1&limit=10')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.meta).toBeDefined();
  });
});
